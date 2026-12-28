package assistant

import (
	"context"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

// Fatura/irsaliye okuma (docs/invoice-ocr.md): belge, asistanin modeline gider; yanit denetlenip ML OCR
// servisinin yanitiyla AYNI bicime cevrilir. Yalnizca oneridir, kayit olusturmaz.

//go:embed fatura.md
var invoiceGuide string

// Modelin yuzdesi yoktur: emin olmadigi alanlari adiyla bildirir. Esikler web'de 0.80 (yuksek) ve 0.50 (dusuk).
const (
	confidenceRead     = 0.95
	confidenceMismatch = 0.60 // miktar x fiyat, tutari vermiyor
	confidenceDoubtful = 0.40
)

// InvoiceTimeout belgenin sayfalara cevrilmesi ve okunmasi icindir; ucretsiz modeller 90 sn'yi asabiliyor.
const InvoiceTimeout = 150 * time.Second

// maxInvoiceTokens uzun faturayi ve dusunen modellerin gorunmeyen dusuncesini kapsar.
const maxInvoiceTokens = 16000

// looseText modelin metin yerine sayi yazmasini da kabul eder.
type looseText string

func (t *looseText) UnmarshalJSON(b []byte) error {
	var s string
	if json.Unmarshal(b, &s) != nil {
		s = string(b)
	}
	if s = strings.TrimSpace(s); s == "null" {
		s = ""
	}
	*t = looseText(s)
	return nil
}

type invoiceReading struct {
	SupplierName looseText `json:"supplier_name"`
	DocumentNo   looseText `json:"document_no"`
	DocumentDate looseText `json:"document_date"`
	Currency     looseText `json:"currency"`
	NetTotal     looseText `json:"net_total"`
	Doubtful     []string  `json:"doubtful"`
	Lines        []struct {
		ProductName looseText `json:"product_name"`
		ProductCode looseText `json:"product_code"`
		Quantity    looseText `json:"quantity"`
		Unit        looseText `json:"unit"`
		UnitPrice   looseText `json:"unit_price"`
		LineTotal   looseText `json:"line_total"`
		LotNo       looseText `json:"lot_no"`
		ExpiryDate  looseText `json:"expiry_date"`
		SourceText  looseText `json:"source_text"`
		Doubtful    []string  `json:"doubtful"`
	} `json:"lines"`
}

// invoiceField, invoiceLine ve invoiceResult: ml/app/main.py InvoiceExtractionResponse ile ayni bicim.
type invoiceField struct {
	Value      *string  `json:"value"`
	Confidence float64  `json:"confidence"`
	SourceText string   `json:"source_text"`
	Warnings   []string `json:"warnings"`
}

type invoiceLine struct {
	ProductName invoiceField `json:"product_name"`
	ItemCode    string       `json:"item_code,omitempty"` // modelin eslestirdigi kayitli urun
	Quantity    invoiceField `json:"quantity"`
	Unit        invoiceField `json:"unit"`
	UnitPrice   invoiceField `json:"unit_price"`
	LineTotal   invoiceField `json:"line_total"`
	LotNo       invoiceField `json:"lot_no"`
	ExpiryDate  invoiceField `json:"expiry_date"`
	Warnings    []string     `json:"warnings"`
}

type invoiceResult struct {
	SupplierName      invoiceField  `json:"supplier_name"`
	DocumentNo        invoiceField  `json:"document_no"`
	DocumentDate      invoiceField  `json:"document_date"`
	Currency          invoiceField  `json:"currency"`
	Lines             []invoiceLine `json:"lines"`
	OverallConfidence float64       `json:"overall_confidence"`
	RawText           string        `json:"raw_text"`
	Warnings          []string      `json:"warnings"`
}

// ReadInvoice belgenin sayfa goruntulerini modele okutur; (oneri JSON'u, genel guven) doner. items: modelin
// kalemleri eslestirebilecegi aktif urunler (yalniz kod, ad ve birim gider).
func (c *Client) ReadInvoice(ctx context.Context, apiKey, model string, items []domain.Item, pages [][]byte) (json.RawMessage, float64, error) {
	if apiKey == "" || model == "" {
		return nil, 0, domain.Conflict("Fatura okumak için önce Ayarlar'da asistanın API anahtarı ve modeli seçilmeli")
	}
	document := []any{data{"type": "text", "text": "Bu belgeyi oku."}}
	for _, p := range pages {
		url := "data:" + http.DetectContentType(p) + ";base64," + base64.StdEncoding.EncodeToString(p)
		document = append(document, data{"type": "image_url", "image_url": data{"url": url}})
	}
	guide := strings.Builder{}
	guide.WriteString(invoiceGuide)
	for _, it := range items {
		fmt.Fprintf(&guide, "%s | %s | %s\n", it.Code, it.Name, it.BaseUOM)
	}
	ctx, cancel := context.WithTimeout(ctx, InvoiceTimeout)
	defer cancel()
	_, msg, err := c.complete(ctx, apiKey, data{
		"model": model, "max_completion_tokens": maxInvoiceTokens, "reasoning": data{"effort": "low"},
		"messages": []any{
			data{"role": "system", "content": guide.String()},
			data{"role": "user", "content": document},
		},
	})
	if err != nil {
		return nil, 0, err
	}
	out, err := parseInvoice(msg.Content, items)
	if err != nil {
		slog.Warn("fatura yaniti cozulemedi", "model", model, "uzunluk", len(msg.Content), "err", err)
		return nil, 0, domain.Unavailable("Model belgeyi okuyamadı; tekrar deneyin veya Ayarlar'dan başka bir model seçin")
	}
	raw, err := json.Marshal(out)
	return raw, out.OverallConfidence, err
}

// parseInvoice modelin yanitini denetler: sayi veya tarih olmayan deger ve listede olmayan urun kodu alinmaz.
func parseInvoice(reply string, items []domain.Item) (*invoiceResult, error) {
	start, end := strings.Index(reply, "{"), strings.LastIndex(reply, "}")
	if start < 0 || end < start {
		return nil, errors.New("yanitta JSON yok")
	}
	var in invoiceReading
	if err := json.Unmarshal([]byte(reply[start:end+1]), &in); err != nil {
		return nil, err
	}
	head := func(name string, t looseText) invoiceField {
		return newField(string(t), string(t), slices.Contains(in.Doubtful, name))
	}
	out := &invoiceResult{
		SupplierName: head("supplier_name", in.SupplierName), DocumentNo: head("document_no", in.DocumentNo),
		DocumentDate: head("document_date", dateText(in.DocumentDate)), Currency: head("currency", in.Currency),
		Lines: []invoiceLine{}, Warnings: []string{},
	}
	text := []string{string(in.SupplierName), string(in.DocumentNo), string(in.DocumentDate)}
	scores := []float64{out.SupplierName.Confidence, out.DocumentNo.Confidence, out.DocumentDate.Confidence, out.Currency.Confidence}
	sum, summed := decimal.Zero, true
	for _, l := range in.Lines {
		source := string(l.SourceText)
		field := func(name string, t looseText) invoiceField {
			return newField(string(t), source, slices.Contains(l.Doubtful, name))
		}
		line := invoiceLine{
			ProductName: field("product_name", l.ProductName), Unit: field("unit", l.Unit),
			Quantity:  field("quantity", numberText(l.Quantity, domain.QtyScale)),
			UnitPrice: field("unit_price", numberText(l.UnitPrice, domain.AmountScale)),
			LineTotal: field("line_total", numberText(l.LineTotal, domain.AmountScale)),
			LotNo:     field("lot_no", l.LotNo), ExpiryDate: field("expiry_date", dateText(l.ExpiryDate)),
			Warnings: []string{},
		}
		if slices.ContainsFunc(items, func(it domain.Item) bool { return it.Code == string(l.ProductCode) }) {
			line.ItemCode = string(l.ProductCode)
		}
		if q, p, t := line.Quantity.Value, line.UnitPrice.Value, line.LineTotal.Value; q != nil && p != nil && t != nil {
			computed, total := number(*q).Mul(number(*p)).Round(domain.MoneyScale), number(*t)
			if differs(computed, total) {
				w := fmt.Sprintf("TUTAR_UYUSMAZLIGI: %s x %s = %s, okunan satir tutari %s", *q, *p, computed.StringFixed(domain.MoneyScale), *t)
				line.Warnings, line.LineTotal.Warnings = []string{w}, []string{w}
				for _, f := range []*invoiceField{&line.Quantity, &line.UnitPrice, &line.LineTotal} {
					f.Confidence = min(f.Confidence, confidenceMismatch)
				}
			}
		}
		if line.LineTotal.Value == nil {
			summed = false
		} else {
			sum = sum.Add(number(*line.LineTotal.Value))
		}
		out.Lines = append(out.Lines, line)
		text = append(text, source)
		scores = append(scores, line.ProductName.Confidence, line.Quantity.Confidence, line.UnitPrice.Confidence, line.LineTotal.Confidence)
	}
	if len(out.Lines) == 0 {
		out.Warnings = append(out.Warnings, "SATIR_BULUNAMADI: hicbir urun satiri okunamadi, manuel giris gerekebilir")
	} else if net := numberText(in.NetTotal, domain.AmountScale); summed && net != "" && differs(sum, number(string(net))) {
		out.Warnings = append(out.Warnings, fmt.Sprintf("TOPLAM_UYUSMAZLIGI: satir toplami %s != beyan edilen toplam %s", sum.StringFixed(domain.MoneyScale), net))
	}
	total := 0.0
	for _, s := range scores {
		total += s
	}
	out.OverallConfidence = math.Round(total/float64(len(scores))*1e4) / 1e4
	if out.OverallConfidence < 0.5 {
		out.Warnings = append(out.Warnings, "DUSUK_GUVEN: genel guven dusuk, tum alanlari dikkatlice kontrol edin")
	}
	out.RawText = strings.Join(slices.DeleteFunc(text, func(s string) bool { return s == "" }), "\n")
	return out, nil
}

func newField(value, source string, doubtful bool) invoiceField {
	f := invoiceField{Warnings: []string{}}
	if value == "" {
		return f
	}
	f.Value, f.SourceText, f.Confidence = &value, source, confidenceRead
	if doubtful {
		f.Confidence = confidenceDoubtful
	}
	return f
}

// differs: 0,02 yuvarlama payi birakir (web ve ML OCR ile ayni).
func differs(a, b decimal.Decimal) bool { return a.Sub(b).Abs().GreaterThan(decimal.New(2, -2)) }

// number yalnizca numberText'ten gecmis metin alir.
func number(s string) decimal.Decimal { return decimal.RequireFromString(s) }

func numberText(t looseText, scale int32) looseText {
	d, err := decimal.NewFromString(string(t))
	if err != nil || d.IsNegative() || len(t) > 20 || strings.ContainsAny(string(t), "eE") { // "1e99999999" bellegi doldurur
		return ""
	}
	return looseText(d.Round(scale).String())
}

func dateText(t looseText) looseText {
	if _, err := time.Parse(time.DateOnly, string(t)); err != nil {
		return ""
	}
	return t
}
