package assistant

import (
	"slices"
	"strings"
	"testing"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

func val(f invoiceField) string {
	if f.Value == nil {
		return "-"
	}
	return *f.Value
}

// Modelin yaniti oldugu gibi forma gitmez: gecersiz sayi, tarih ve urun kodu elenir, tutmayan tutar isaretlenir.
func TestParseInvoice(t *testing.T) {
	items := []domain.Item{{Code: "KUZU-BUTUN"}}
	got, err := parseInvoice("Tabii:\n```json\n"+`{
		"supplier_name": " Yayla Hayvancılık ", "document_no": "HY-1", "document_date": "02.03.2026", "currency": null,
		"net_total": "900.00", "doubtful": ["document_no"],
		"lines": [
			{"product_name": "Bütün Kuzu", "product_code": "KUZU-BUTUN", "quantity": 25, "unit": "kg", "unit_price": "11.50", "line_total": "351.00", "source_text": "Bütün Kuzu 25 11,50 351,00"},
			{"product_name": "Baharat", "product_code": "UYDURMA", "quantity": "2.0004", "unit_price": "1.25", "line_total": "2.50", "lot_no": "B-1", "expiry_date": "2026-13-40", "doubtful": ["lot_no"]},
			{"product_name": "Bozuk", "quantity": "-3", "unit_price": "1e99999999", "line_total": "on lira"}
		]}`+"\n```", items)
	if err != nil {
		t.Fatal(err)
	}
	if val(got.SupplierName) != "Yayla Hayvancılık" || val(got.DocumentDate) != "-" || val(got.Currency) != "-" || got.DocumentNo.Confidence != confidenceDoubtful {
		t.Errorf("baslik: %+v", got)
	}
	a, b, c := got.Lines[0], got.Lines[1], got.Lines[2]
	if a.ItemCode != "KUZU-BUTUN" || val(a.Quantity) != "25" || val(a.LineTotal) != "351" || a.LineTotal.Confidence != confidenceMismatch || len(a.Warnings) != 1 {
		t.Errorf("tutmayan tutar duzeltilmeden isaretlenmeli: %+v", a)
	}
	if b.ItemCode != "" || val(b.Quantity) != "2" || val(b.ExpiryDate) != "-" || b.LotNo.Confidence != confidenceDoubtful || len(b.Warnings) != 0 {
		t.Errorf("listede olmayan kod ve olmayan tarih alinmamali: %+v", b)
	}
	if val(c.Quantity) != "-" || val(c.UnitPrice) != "-" || val(c.LineTotal) != "-" {
		t.Errorf("sayi olmayan deger alinmamali: %+v", c)
	}
	if len(got.Warnings) != 0 {
		t.Errorf("tutari okunamayan satir varken toplam karsilastirilmaz: %v", got.Warnings)
	}

	got, err = parseInvoice(`{"net_total":"900","lines":[{"line_total":"351"}]}`, nil)
	if err != nil || !slices.ContainsFunc(got.Warnings, func(w string) bool { return strings.HasPrefix(w, "TOPLAM_UYUSMAZLIGI") }) {
		t.Errorf("belge toplami tutmuyorsa uyarilmali: %v %v", got, err)
	}
	if got, err = parseInvoice(`{"lines":[]}`, nil); err != nil || got.OverallConfidence != 0 || len(got.Warnings) != 2 {
		t.Errorf("bos belge: %+v %v", got, err)
	}
	for _, bad := range []string{"", "okuyamadım", `{"lines":[`} {
		if _, err := parseInvoice(bad, nil); err == nil {
			t.Errorf("%q hata vermeli", bad)
		}
	}
}
