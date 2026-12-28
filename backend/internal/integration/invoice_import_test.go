// Fatura/irsaliye okuma akisi (bkz. docs/invoice-ocr.md): upload -> asistan okur -> extracted, confirm ->
// alis fisi/lot/stok hareketi, discard, ve EN ONEMLISI onay olmadan hicbir kayit olusmadigi.
package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/assistant"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/mlclient"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/repo"

	apihttp "github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/http"
)

// mockInvoiceOCRResponse ml/app/main.py InvoiceExtractionResponse ile ayni sekil (bkz.
// docs/invoice-ocr.md). Bu okuma yolu kodda durur ama uygulamada kullanilmaz (TestInvoiceImportOldReaderKept).
const mockInvoiceOCRResponse = `{
  "supplier_name": {"value": "Yayla Hayvancılık", "confidence": 0.95, "source_text": "Yayla Hayvancılık", "warnings": []},
  "document_no": {"value": "HY-F-0001", "confidence": 0.9, "source_text": "Fatura No: HY-F-0001", "warnings": []},
  "document_date": {"value": "2026-03-02", "confidence": 0.9, "source_text": "02.03.2026", "warnings": []},
  "currency": {"value": "EUR", "confidence": 0.8, "source_text": "€", "warnings": []},
  "lines": [
    {
      "product_name": {"value": "Bütün Kuzu", "confidence": 0.92, "source_text": "Bütün Kuzu", "warnings": []},
      "quantity": {"value": "25.000", "confidence": 0.9, "source_text": "25,000 kg", "warnings": []},
      "unit": {"value": "kg", "confidence": 0.9, "source_text": "kg", "warnings": []},
      "unit_price": {"value": "11.50", "confidence": 0.9, "source_text": "11,50", "warnings": []},
      "line_total": {"value": "351.00", "confidence": 0.9, "source_text": "351,00", "warnings": ["TUTAR_UYUSMAZLIGI: 25.000 x 11.50 = 287.50, okunan satir tutari 351.00"]},
      "lot_no": {"value": "KZ-2026-900", "confidence": 0.8, "source_text": "LOT: KZ-2026-900", "warnings": []},
      "expiry_date": {"value": null, "confidence": 0.0, "source_text": "", "warnings": []},
      "warnings": ["TUTAR_UYUSMAZLIGI: 25.000 x 11.50 = 287.50, okunan satir tutari 351.00"]
    }
  ],
  "overall_confidence": 0.87,
  "raw_text": "Yayla Hayvancılık\nFatura No: HY-F-0001 Tarih: 02.03.2026\nBütün Kuzu 25,000 kg 11,50 351,00 €",
  "warnings": []
}`

// mockInvoiceReply modelin yaniti (assistant/fatura.md bicimi).
const mockInvoiceReply = `{
  "supplier_name": "Yayla Hayvancılık", "document_no": "HY-F-0001", "document_date": "2026-03-02", "currency": "EUR",
  "net_total": "351.00", "doubtful": [],
  "lines": [{"product_name": "Butun kuzu karkas", "product_code": "KUZU-BUTUN", "quantity": "25.000", "unit": "kg", "unit_price": "11.50",
    "line_total": "351.00", "lot_no": "KZ-2026-900", "expiry_date": null, "source_text": "Bütün Kuzu 25,000 kg 11,50 351,00 €", "doubtful": []}]
}`

const pngHeader = "\x89PNG\r\n\x1a\n"

// invoiceUpstream model servisini taklit eder; body bossa mockInvoiceReply doner.
type invoiceUpstream struct {
	status int
	body   string
	sent   string // modele giden son istek, ham
}

func newEnvInvoice(t *testing.T) (*env, *invoiceUpstream) {
	t.Helper()
	reply, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]any{"content": mockInvoiceReply}}}})
	up := &invoiceUpstream{status: 200, body: string(reply)}
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		up.sent = string(raw)
		w.WriteHeader(up.status)
		_, _ = w.Write([]byte(up.body))
	}))
	t.Cleanup(mock.Close)

	reset(t)
	store := repo.New(testDB).SetUploadsDir(t.TempDir()) // ML yok: okuma ona dayanmaz
	srv := httptest.NewServer(apihttp.NewRouter(apihttp.Deps{DB: testDB, Store: store, Assistant: assistant.New(mock.URL), CORSOrigins: []string{"*"}}))
	t.Cleanup(srv.Close)
	e := &env{t: t, srv: srv}
	e.chatReady()
	return e, up
}

// uploadInvoice multipart/form-data POST /invoice-imports gonderir (e.do JSON gonderir, dosya
// yuklemesi icin kullanilamaz).
func (e *env) uploadInvoice(filename, content string) resp {
	e.t.Helper()
	body := &bytes.Buffer{}
	w := multipart.NewWriter(body)
	part, err := w.CreateFormFile("file", filename)
	if err != nil {
		e.t.Fatal(err)
	}
	if _, err := part.Write([]byte(pngHeader + content)); err != nil {
		e.t.Fatal(err)
	}
	if err := w.Close(); err != nil {
		e.t.Fatal(err)
	}
	req, err := http.NewRequest("POST", e.srv.URL+"/api/v1/invoice-imports", body)
	if err != nil {
		e.t.Fatal(err)
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := resp{Status: res.StatusCode, Raw: string(raw)}
	_ = json.Unmarshal(raw, &out.JSON)
	return out
}

func TestInvoiceImportUploadCreatesExtractedRecordNoReceiptYet(t *testing.T) {
	e, _ := newEnvInvoice(t)
	up := e.must(e.uploadInvoice("fatura.png", "sahte-goruntu-baytlari"), 201)

	if up.str("status") != "extracted" {
		t.Fatalf("status=extracted beklenirdi: %s", up.Raw)
	}
	if up.JSON["purchase_receipt_id"] != nil {
		t.Fatalf("confirm oncesi purchase_receipt_id NULL olmali: %s", up.Raw)
	}
	ocr, _ := up.JSON["ocr"].(map[string]any)
	if ocr == nil || ocr["supplier_name"].(map[string]any)["value"] != "Yayla Hayvancılık" {
		t.Fatalf("OCR onerisi yaniti eksik: %s", up.Raw)
	}
	if n := count(t, `SELECT COUNT(*) FROM invoice_import WHERE id = ?`, up.str("id")); n != 1 {
		t.Fatalf("invoice_import kaydi olusmali")
	}

	// ONAY OLMADAN hicbir lot/hareket/fis olusmaz.
	if n := count(t, `SELECT COUNT(*) FROM purchase_receipt`); n != 0 {
		t.Fatalf("onay oncesi purchase_receipt olusmamali: %d", n)
	}
	if n := count(t, `SELECT COUNT(*) FROM lot`); n != 0 {
		t.Fatalf("onay oncesi lot olusmamali: %d", n)
	}
	if n := count(t, `SELECT COUNT(*) FROM stock_movement`); n != 0 {
		t.Fatalf("onay oncesi stok hareketi olusmamali: %d", n)
	}

	list := e.must(e.do("GET", "/api/v1/invoice-imports", nil), 200)
	items, _ := list.JSON["items"].([]any)
	if len(items) != 1 {
		t.Fatalf("liste: 1 kayit beklenirdi: %s", list.Raw)
	}
}

func TestInvoiceImportConfirmCreatesReceiptLotAndMovement(t *testing.T) {
	e, _ := newEnvInvoice(t)
	f := e.fixture()
	up := e.must(e.uploadInvoice("fatura.png", "sahte-goruntu"), 201)
	id := up.str("id")

	confirmBody := map[string]any{
		"supplier_id": f.supplier,
		"received_at": "2026-03-02",
		"lines": []map[string]any{
			{
				"lot_no": "KZ-2026-900", "item_id": f.item, "warehouse_id": f.warehouse,
				"qty": "25.000", "unit_price": "11.5000", "declared_line_total": "351.0000",
			},
		},
	}
	confirmed := e.must(e.do("POST", "/api/v1/invoice-imports/"+id+"/confirm", confirmBody), 200)
	if confirmed.str("status") != "confirmed" {
		t.Fatalf("status=confirmed beklenirdi: %s", confirmed.Raw)
	}
	receiptID, _ := confirmed.JSON["purchase_receipt_id"].(string)
	if receiptID == "" {
		t.Fatalf("purchase_receipt_id dolu olmali: %s", confirmed.Raw)
	}

	// Mevcut purchase-receipts yolu AYNEN kullanildi: fis + lot + purchase_in hareketi olustu,
	// tutar uyusmazligi (25x11.50=287.50 != 351.00) da OCR confirm akisinda da yakalandi.
	receipt := e.must(e.do("GET", "/api/v1/purchase-receipts/"+receiptID, nil), 200)
	if receipt.JSON["has_mismatch"] != true {
		t.Fatalf("has_mismatch=true beklenirdi (287.50 != 351.00): %s", receipt.Raw)
	}
	if n := count(t, `SELECT COUNT(*) FROM lot WHERE lot_no = 'KZ-2026-900'`); n != 1 {
		t.Fatalf("lot olusmali")
	}
	if n := count(t, `SELECT COUNT(*) FROM stock_movement WHERE movement_type = 'purchase_in'`); n != 1 {
		t.Fatalf("purchase_in hareketi olusmali")
	}
	if n := count(t, `SELECT COUNT(*) FROM invoice_import WHERE id = ? AND status = 'confirmed' AND confirmed_at IS NOT NULL`, id); n != 1 {
		t.Fatalf("invoice_import confirmed olarak isaretlenmeli")
	}

	// Zaten confirmed ise tekrar confirm 409.
	again := e.do("POST", "/api/v1/invoice-imports/"+id+"/confirm", confirmBody)
	if again.Status != 409 {
		t.Fatalf("409 beklenirdi: %d %s", again.Status, again.Raw)
	}
	// Ikinci confirm denemesi (409) YENI bir lot/fis OLUSTURMADI.
	if n := count(t, `SELECT COUNT(*) FROM purchase_receipt`); n != 1 {
		t.Fatalf("reddedilen confirm yeni fis olusturmamali: %d", n)
	}
}

func TestInvoiceImportDeleteUnconfirmedOnly(t *testing.T) {
	e, _ := newEnvInvoice(t)
	f := e.fixture()

	// Oneri bekleyen belge silinir, dosyasi da erisilemez olur.
	extracted := e.must(e.uploadInvoice("fatura.png", "x"), 201).str("id")
	e.must(e.do("DELETE", "/api/v1/invoice-imports/"+extracted, nil), 204)
	e.must(e.do("GET", "/api/v1/invoice-imports/"+extracted, nil), 404)
	e.must(e.do("GET", "/api/v1/invoice-imports/"+extracted+"/file", nil), 404)
	e.must(e.do("DELETE", "/api/v1/invoice-imports/"+extracted, nil), 404)

	// Iptal edilmis belge silinir.
	discarded := e.must(e.uploadInvoice("iptal.png", "x"), 201).str("id")
	e.must(e.do("POST", "/api/v1/invoice-imports/"+discarded+"/discard", nil), 200)
	e.must(e.do("DELETE", "/api/v1/invoice-imports/"+discarded, nil), 204)

	// Onaylanmis belge alis fisinin kaynagidir: silinmez, fis ve lot yerinde kalir.
	confirmed := e.must(e.uploadInvoice("onayli.png", "x"), 201).str("id")
	e.must(e.do("POST", "/api/v1/invoice-imports/"+confirmed+"/confirm", map[string]any{
		"supplier_id": f.supplier,
		"received_at": "2026-03-02",
		"lines": []map[string]any{
			{"lot_no": "KZ-2026-901", "item_id": f.item, "warehouse_id": f.warehouse, "qty": "25.000", "unit_price": "11.5000"},
		},
	}), 200)
	e.must(e.do("DELETE", "/api/v1/invoice-imports/"+confirmed, nil), 409)
	if n := count(t, `SELECT COUNT(*) FROM invoice_import WHERE id = ?`, confirmed); n != 1 {
		t.Fatalf("onayli kayit silinmemeli")
	}
	if n := count(t, `SELECT COUNT(*) FROM lot WHERE lot_no = 'KZ-2026-901'`); n != 1 {
		t.Fatalf("lot yerinde kalmali")
	}
}

func TestInvoiceImportDiscardThenConfirmFails(t *testing.T) {
	e, _ := newEnvInvoice(t)
	f := e.fixture()
	up := e.must(e.uploadInvoice("fatura.png", "x"), 201)
	id := up.str("id")

	discarded := e.must(e.do("POST", "/api/v1/invoice-imports/"+id+"/discard", nil), 200)
	if discarded.str("status") != "discarded" {
		t.Fatalf("status=discarded beklenirdi: %s", discarded.Raw)
	}

	confirmBody := map[string]any{
		"supplier_id": f.supplier, "received_at": "2026-03-02",
		"lines": []map[string]any{{"lot_no": "X", "item_id": f.item, "warehouse_id": f.warehouse, "qty": "1.000", "unit_price": "1.0000"}},
	}
	after := e.do("POST", "/api/v1/invoice-imports/"+id+"/confirm", confirmBody)
	if after.Status != 409 {
		t.Fatalf("discard sonrasi confirm 409 beklenirdi: %d %s", after.Status, after.Raw)
	}
	if n := count(t, `SELECT COUNT(*) FROM purchase_receipt`); n != 0 {
		t.Fatalf("discard edilmis kayittan fis olusmamali: %d", n)
	}
}

// Okunamayan belge icin hicbir kayit olusmaz; kullanici ne yapacagini anlar.
func TestInvoiceImportUploadFailsWithoutRecord(t *testing.T) {
	e, up := newEnvInvoice(t)
	for _, c := range []struct {
		status     int
		body, want string
	}{
		{404, `{"error":{"code":404,"message":"No endpoints found that support image input"}}`, "görsel okuyabilen"},
		{503, `{"error":{"code":503,"message":"Provider returned error"}}`, "tekrar deneyin"},
		{200, `{"choices":[{"message":{"content":"Belgeyi okuyamadım."}}]}`, "belgeyi okuyamadı"},
	} {
		up.status, up.body = c.status, c.body
		if r := e.uploadInvoice("fatura.png", "x"); r.Status != 503 || !strings.Contains(r.Raw, c.want) {
			t.Errorf("%d: %q beklenirdi, %d %s", c.status, c.want, r.Status, r.Raw)
		}
	}
	e.must(e.do("PUT", "/api/v1/settings", map[string]any{"chatbot_api_key": ""}), 200)
	e.must(e.uploadInvoice("fatura.png", "x"), 409)
	if n := count(t, `SELECT COUNT(*) FROM invoice_import`); n != 0 {
		t.Fatalf("okunamayan belge icin kayit olusmamali: %d", n)
	}
}

// Belge ML'de sayfa goruntusune cevrilir. ML kapaliysa gorsel oldugu gibi gider, PDF icin fotograf istenir.
func TestInvoiceImportPages(t *testing.T) {
	reset(t)
	ml := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if bytes.Contains(raw, []byte("bozuk")) {
			w.WriteHeader(422)
			return
		}
		_, _ = w.Write([]byte(`{"pages":["/9j/", "/9g="]}`))
	}))
	t.Cleanup(ml.Close)
	ctx, pdf, png := context.Background(), []byte("%PDF-1.4 x"), []byte(pngHeader)
	up, down := repo.New(testDB).SetMLClient(mlclient.New(ml.URL)), repo.New(testDB).SetMLClient(mlclient.New("http://127.0.0.1:1"))
	var invalid *domain.ValidationError
	var unavailable *domain.UnavailableError

	if p, err := up.InvoicePages(ctx, "a.pdf", pdf); err != nil || len(p) != 2 || p[0][0] != 0xff {
		t.Errorf("PDF sayfalari: %v %v", p, err)
	}
	if _, err := up.InvoicePages(ctx, "a.pdf", []byte("%PDF-1.4 bozuk")); !errors.As(err, &invalid) {
		t.Errorf("bozuk belge: %v", err)
	}
	if _, err := up.InvoicePages(ctx, "a.png", []byte("metin")); !errors.As(err, &invalid) {
		t.Errorf("goruntu olmayan dosya: %v", err)
	}
	if p, err := down.InvoicePages(ctx, "a.png", png); err != nil || len(p) != 1 || !bytes.Equal(p[0], png) {
		t.Errorf("ML kapaliyken gorsel oldugu gibi gitmeli: %v %v", p, err)
	}
	if _, err := down.InvoicePages(ctx, "a.pdf", pdf); !errors.As(err, &unavailable) {
		t.Errorf("ML kapaliyken PDF: %v", err)
	}
}

// Onceki okuyucu (ML /extract/invoice) kullanilmasa da calisir durumda kalir.
func TestInvoiceImportOldReaderKept(t *testing.T) {
	reset(t)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(mockInvoiceOCRResponse))
	}))
	t.Cleanup(mock.Close)
	store := repo.New(testDB).SetMLClient(mlclient.New(mock.URL)).SetUploadsDir(t.TempDir())
	got, err := store.CreateInvoiceImport(context.Background(), "fatura.png", "image/png", []byte("x"))
	if err != nil || got.Status != "extracted" || got.OverallConfidence != 0.87 || !strings.Contains(string(got.OCR), "HY-F-0001") {
		t.Fatalf("onceki okuyucu: %+v %v", got, err)
	}
}

// Modele belge ve urun listesi gider, kayitli tedarikciler gitmez; kesin eslesme 1 skorla basa gelir.
func TestInvoiceImportMatchCandidates(t *testing.T) {
	e, up := newEnvInvoice(t)
	for code, name := range map[string]string{"SUP-YAYLA": "Yayla Hayvancılık Gıda Ltd. Şti.", "SUP-YAYLA2": "Yayla Süt"} {
		e.must(e.do("POST", "/api/v1/suppliers", map[string]any{"code": code, "name": name, "supplier_type": "livestock"}), 201)
	}
	for code, name := range map[string]string{"KUZU-BUTUN": "Bütün Kuzu", "KUZU-KARKAS": "Kuzu karkas"} {
		e.must(e.do("POST", "/api/v1/items", map[string]any{"code": code, "name": name, "item_type": "raw", "base_uom": "kg"}), 201)
	}
	got := e.must(e.uploadInvoice("fatura.png", "x"), 201)
	if !strings.Contains(up.sent, "KUZU-BUTUN | Bütün Kuzu | kg") || !strings.Contains(up.sent, "data:image/png;base64,") {
		t.Errorf("modele belge ve urun listesi gitmeli: %.300s", up.sent)
	}
	if strings.Contains(up.sent, "Yayla") {
		t.Error("kayitli tedarikciler modele gitmemeli")
	}
	first := func(list any) map[string]any {
		t.Helper()
		c, _ := list.([]any)
		if len(c) == 0 {
			t.Fatalf("aday bulunmaliydi: %s", got.Raw)
		}
		return c[0].(map[string]any)
	}
	if c := first(got.JSON["supplier_candidates"]); c["code"] != "SUP-YAYLA" || c["score"] != 1.0 {
		t.Errorf("unvani ayni adla baslayan tedarikci kesin eslesmeli: %v", c)
	}
	if c := first(got.JSON["line_item_candidates"].([]any)[0]); c["code"] != "KUZU-BUTUN" || c["score"] != 1.0 {
		t.Errorf("modelin esledigi urun basa gelmeli: %v", c)
	}

	// Adi ayni sekilde baslayan ikinci firma varsa hangisi oldugu kesin degildir.
	e.must(e.do("POST", "/api/v1/suppliers", map[string]any{"code": "SUP-YAYLA3", "name": "Yayla Hayvancılık Nakliye", "supplier_type": "livestock"}), 201)
	got = e.must(e.do("GET", "/api/v1/invoice-imports/"+got.str("id"), nil), 200)
	if c := first(got.JSON["supplier_candidates"]); c["score"] == 1.0 {
		t.Errorf("belirsiz tedarikci secili gelmemeli: %v", c)
	}
}
