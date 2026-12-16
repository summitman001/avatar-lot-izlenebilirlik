// Faz III: GET /lots/suggest-no ve urunlerin lot_prefix / lot_tracked alanlari.
package integration

import (
	"fmt"
	"testing"
	"time"
)

func TestLotSuggestNo(t *testing.T) {
	e := newEnv(t)
	f := e.fixture()
	year := time.Now().UTC().Year()
	lamb := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "KUZU-TAM", "name": "Kuzu", "item_type": "raw", "base_uom": "kg", "lot_prefix": "LAMM"}), 201)
	beef := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "DANA-TAM", "name": "Dana", "item_type": "raw", "base_uom": "kg"}), 201)

	suggest := func(itemID, wantNo, wantPrefix string) {
		t.Helper()
		r := e.must(e.do("GET", "/api/v1/lots/suggest-no?item_id="+itemID, nil), 200)
		if r.str("lot_no") != wantNo || r.str("prefix") != wantPrefix {
			t.Fatalf("beklenen %s (%s), gelen %s", wantNo, wantPrefix, r.Raw)
		}
	}
	first := fmt.Sprintf("LAMM-%d-0001", year)
	suggest(lamb.str("id"), first, "LAMM")
	// lot_prefix yoksa urun kodunun ilk tireden onceki bolumu
	suggest(beef.str("id"), fmt.Sprintf("DANA-%d-0001", year), "DANA")

	// Sayac tuketilmez: ayni oneri tekrar gelir, number_sequence'a satir yazilmaz.
	suggest(lamb.str("id"), first, "LAMM")
	if n := count(t, `SELECT COUNT(*) FROM number_sequence WHERE prefix = 'LAMM'`); n != 0 {
		t.Fatalf("oneri sayaci tuketmemeli, %d satir var", n)
	}

	// Numara kullanilinca siradaki bos numara onerilir.
	g := fixture{lamb.str("id"), f.supplier, f.warehouse}
	e.must(e.do("POST", "/api/v1/lots", g.lotBody(first, "22.000", "11.5000", nil)), 201)
	suggest(lamb.str("id"), fmt.Sprintf("LAMM-%d-0002", year), "LAMM")

	// Sayac ilerideyse oneri onun ardindan baslar.
	if _, err := testDB.Exec(`INSERT INTO number_sequence (prefix, year, seq_value) VALUES ('LAMM', ?, 17)`, year); err != nil {
		t.Fatal(err)
	}
	suggest(lamb.str("id"), fmt.Sprintf("LAMM-%d-0018", year), "LAMM")

	if r := e.do("GET", "/api/v1/lots/suggest-no?item_id=bozuk", nil); r.Status != 400 {
		t.Fatalf("gecersiz item_id 400 beklenirdi: %d %s", r.Status, r.Raw)
	}
	if r := e.do("GET", "/api/v1/lots/suggest-no?item_id=018f0000-0000-7000-8000-000000000000", nil); r.Status != 404 {
		t.Fatalf("olmayan urun 404 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestItemLotFields(t *testing.T) {
	e := newEnv(t)
	created := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "KUZU-BUT", "name": "Kuzu But", "item_type": "cut_part", "base_uom": "kg", "material_category": "meat"}), 201)
	if created.JSON["lot_tracked"] != true || created.JSON["lot_prefix"] != nil || created.str("material_category") != "meat" {
		t.Fatalf("varsayilanlar beklenmedik: %s", created.Raw)
	}
	path := "/api/v1/items/" + created.str("id")
	set := e.must(e.do("PUT", path, map[string]any{
		"code": "KUZU-BUT", "name": "Kuzu But", "item_type": "cut_part", "base_uom": "kg", "lot_prefix": "LAMM", "lot_tracked": false}), 200)
	if set.str("lot_prefix") != "LAMM" || set.JSON["lot_tracked"] != false {
		t.Fatalf("alanlar yazilmadi: %s", set.Raw)
	}
	// Alanlari bilmeyen istemcinin guncellemesi onlari silmez.
	old := e.must(e.do("PUT", path, map[string]any{
		"code": "KUZU-BUT", "name": "Kuzu But 2", "item_type": "cut_part", "base_uom": "kg"}), 200)
	if old.str("name") != "Kuzu But 2" || old.str("lot_prefix") != "LAMM" || old.JSON["lot_tracked"] != false {
		t.Fatalf("gonderilmeyen alanlar korunmali: %s", old.Raw)
	}
	cleared := e.must(e.do("PUT", path, map[string]any{
		"code": "KUZU-BUT", "name": "Kuzu But", "item_type": "cut_part", "base_uom": "kg", "lot_prefix": nil}), 200)
	if cleared.JSON["lot_prefix"] != nil {
		t.Fatalf("acikca null gonderilen onek silinmeli: %s", cleared.Raw)
	}
	if r := e.do("POST", "/api/v1/items", map[string]any{
		"code": "SUCUK-X", "name": "x", "item_type": "finished", "base_uom": "adet", "material_category": "meat"}); r.Status != 422 {
		t.Fatalf("mamulde material_category 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
}
