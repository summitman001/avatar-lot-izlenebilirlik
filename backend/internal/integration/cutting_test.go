// Gorev 2 (parcalama) entegrasyon testleri. Golden karsilastirmasi gercek HTTP uc noktalariyla
// (recete + alis lotu + POST /cutting-orders + PUT .../outputs) yapilir, beklenen degerler
// docs/golden/cutting_cases.json'dan OKUNUR; donen allocation.quantity/allocation.value aynen
// domain.CuttingResult'tir (ayni alanlar), bu yuzden golden'in "expected" govdesiyle BIREBIR
// yapisal karsilastirilir.
package integration

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"sync/atomic"
	"testing"

	"github.com/shopspring/decimal"

	apihttp "github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/http"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/mlclient"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/repo"
)

// ---------------------------------------------------------------------------
// golden
// ---------------------------------------------------------------------------

type cuttingGoldenPart struct {
	Name           string  `json:"name"`
	Kg             string  `json:"kg"`
	ReferencePrice string  `json:"reference_price"`
	IsWaste        bool    `json:"is_waste"`
	IsByProduct    bool    `json:"is_by_product"`
	ManualUnitCost *string `json:"manual_unit_cost"`
	SalePrice      *string `json:"sale_price"`
}

type cuttingGoldenInput struct {
	InputWeightKg  string              `json:"input_weight_kg"`
	UnitCostPerKg  *string             `json:"unit_cost_per_kg"`
	DeclaredTotal  *string             `json:"declared_total_cost"`
	CostBasis      *string             `json:"cost_basis"`
	ResolutionNote *string             `json:"resolution_note"`
	Method         string              `json:"method"`
	Parts          []cuttingGoldenPart `json:"parts"`
}

type cuttingGoldenCase struct {
	CaseID      string             `json:"case_id"`
	Description string             `json:"description"`
	Input       cuttingGoldenInput `json:"input"`
	Expected    json.RawMessage    `json:"expected"`
}

func loadCuttingGolden(t *testing.T) []cuttingGoldenCase {
	t.Helper()
	dir := os.Getenv("GOLDEN_DIR")
	if dir == "" {
		dir = filepath.Join("..", "..", "..", "docs", "golden")
	}
	raw, err := os.ReadFile(filepath.Join(dir, "cutting_cases.json"))
	if err != nil {
		t.Fatalf("golden dosya okunamadi: %v", err)
	}
	var cases []cuttingGoldenCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) == 0 {
		t.Fatal("cutting_cases.json bos")
	}
	return cases
}

// equalRatios N parca icin toplami TAM 1.0000 olan recete oranlari uretir (parcalama maliyet
// hesabinda expected_ratio kullanilmaz -- yalniz domain.CuttingRecipe.Validate() icin gecerli olmasi
// yeter -- kalan fark son satira eklenir, boylece N ne olursa olsun toplam birebir 1.0000'dir).
func equalRatios(n int) []string {
	out := make([]string, n)
	each := decimal.NewFromInt(1).DivRound(decimal.NewFromInt(int64(n)), 4)
	sum := decimal.Zero
	for i := 0; i < n-1; i++ {
		out[i] = each.StringFixed(4)
		sum = sum.Add(each)
	}
	out[n-1] = decimal.NewFromInt(1).Sub(sum).StringFixed(4)
	return out
}

func assertJSONStructEqual(t *testing.T, label string, gotRaw, wantRaw json.RawMessage) {
	t.Helper()
	var g, w any
	if err := json.Unmarshal(gotRaw, &g); err != nil {
		t.Fatalf("%s: gelen JSON cozumlenemedi: %v (%s)", label, err, string(gotRaw))
	}
	if err := json.Unmarshal(wantRaw, &w); err != nil {
		t.Fatalf("%s: beklenen JSON cozumlenemedi: %v", label, err)
	}
	if !reflect.DeepEqual(g, w) {
		gp, _ := json.MarshalIndent(g, "", "  ")
		wp, _ := json.MarshalIndent(w, "", "  ")
		t.Errorf("%s: golden ile uyusmuyor\n--- beklenen\n%s\n--- API sonucu\n%s", label, wp, gp)
	}
}

// TestCuttingGoldenScenarios docs/golden/cutting_cases.json'daki TUM senaryolari gercek HTTP
// uc noktalariyla (recete -> alis lotu -> POST /cutting-orders -> PUT .../outputs) kosturur ve
// secilen yontemin (quantity/value) onizlemesini golden'in "expected" govdesiyle karsilastirir.
func TestCuttingGoldenScenarios(t *testing.T) {
	e := newEnv(t)
	supplierID := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-CUT-GOLDEN", "name": "Golden Tedarikci", "supplier_type": "livestock"}), 201).str("id")
	warehouseID := e.must(e.do("POST", "/api/v1/warehouses", map[string]any{
		"code": "WH-CUT-GOLDEN", "name": "Golden Depo", "warehouse_type": "internal"}), 201).str("id")
	carcassItemID := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "CARCASS-GOLDEN", "name": "Golden Karkas", "item_type": "raw", "base_uom": "kg"}), 201).str("id")

	for ci, c := range loadCuttingGolden(t) {
		c := c
		if c.Input.UnitCostPerKg == nil {
			continue // iki fiyatli iki lot: TestRealBeefCuttingClosesAndTeachesForecast
		}
		t.Run(c.CaseID, func(t *testing.T) {
			n := len(c.Input.Parts)
			ratios := equalRatios(n)

			lines := make([]map[string]any, n)
			partItemIDs := make([]string, n)
			for i, p := range c.Input.Parts {
				code := fmt.Sprintf("CUTPART-%d-%d", ci, i)
				item := e.must(e.do("POST", "/api/v1/items", map[string]any{
					"code": code, "name": p.Name, "item_type": "cut_part", "base_uom": "kg", "default_sale_price": p.SalePrice}), 201)
				partItemIDs[i] = item.str("id")
				lines[i] = map[string]any{
					"part_item_id": partItemIDs[i], "expected_ratio": ratios[i],
					"reference_sale_price": p.ReferencePrice, "is_waste": p.IsWaste, "is_by_product": p.IsByProduct,
				}
			}
			recipe := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
				"code": fmt.Sprintf("REC-GOLDEN-%d", ci), "name": c.CaseID, "animal_type": "golden", "lines": lines,
			}), 201)

			lotBody := map[string]any{
				"lot_no": fmt.Sprintf("CARCASS-%d", ci), "item_id": carcassItemID, "supplier_id": supplierID,
				"warehouse_id": warehouseID, "received_at": "2026-03-02", "qty": c.Input.InputWeightKg,
				"unit_price": *c.Input.UnitCostPerKg,
			}
			if c.Input.DeclaredTotal != nil {
				lotBody["declared_line_total"] = *c.Input.DeclaredTotal
			}
			lot := e.must(e.do("POST", "/api/v1/lots", lotBody), 201)

			orderBody := map[string]any{
				"recipe_id": recipe.str("id"), "input_lot_id": lot.str("id"), "input_weight_kg": c.Input.InputWeightKg,
				"allocation_method": c.Input.Method, "cut_at": "2026-03-05T10:00:00Z",
			}
			if c.Input.CostBasis != nil {
				orderBody["cost_basis"] = *c.Input.CostBasis
			}
			if c.Input.ResolutionNote != nil {
				orderBody["resolution_note"] = *c.Input.ResolutionNote
			}
			order := e.must(e.do("POST", "/api/v1/cutting-orders", orderBody), 201)

			outputs := make([]map[string]any, n)
			for i, p := range c.Input.Parts {
				outputs[i] = map[string]any{"part_item_id": partItemIDs[i], "actual_weight_kg": p.Kg}
				if p.ManualUnitCost != nil {
					outputs[i]["manual_unit_cost"] = *p.ManualUnitCost
				}
			}
			updated := e.must(e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs", map[string]any{"outputs": outputs}), 200)

			allocation, _ := updated.JSON["allocation"].(map[string]any)
			got, ok := allocation[c.Input.Method]
			if !ok {
				t.Fatalf("allocation.%s eksik: %s", c.Input.Method, updated.Raw)
			}
			gotRaw, err := json.Marshal(got)
			if err != nil {
				t.Fatal(err)
			}
			assertJSONStructEqual(t, c.CaseID, gotRaw, c.Expected)

			// Taze hesap: GET ayni sonucu dondurmeli (DB'de saklanmayan alanlar her istekte yeniden hesaplanir).
			again := e.must(e.do("GET", "/api/v1/cutting-orders/"+order.str("id"), nil), 200)
			allocation2, _ := again.JSON["allocation"].(map[string]any)
			got2Raw, _ := json.Marshal(allocation2[c.Input.Method])
			assertJSONStructEqual(t, c.CaseID+"/GET", got2Raw, c.Expected)
		})
	}
}

// ---------------------------------------------------------------------------
// Yasam dongusu + izlenebilirlik entegrasyonu
// ---------------------------------------------------------------------------

// cuttingFixture: KUZU benzeri 7 parcali bir recete + 25 kg'lik (mismatch'li) bir alis lotu kurar.
type cuttingFixture struct {
	fixture
	recipeID    string
	partItemIDs map[string]string // "But" -> item id
	lotID       string
}

func (e *env) cuttingFixture() cuttingFixture {
	e.t.Helper()
	f := e.fixture() // item KUZU-BUTUN, supplier SUP-HAY, warehouse WH-MAIN

	parts := []struct {
		name, price string
		isWaste     bool
	}{
		{"But", "16.00", false}, {"Kol", "15.00", false}, {"Sirt", "18.00", false},
		{"Kaburga", "12.00", false}, {"Gerdan", "10.00", false}, {"Kiyma", "11.00", false},
		{"Fire", "0.00", true},
	}
	ratios := []string{"0.3000", "0.1800", "0.1000", "0.1200", "0.0800", "0.1000", "0.1200"}
	lines := make([]map[string]any, len(parts))
	ids := map[string]string{}
	for i, p := range parts {
		item := e.must(e.do("POST", "/api/v1/items", map[string]any{
			"code": "CUT-" + p.name, "name": "Kuzu " + p.name, "item_type": "cut_part", "base_uom": "kg"}), 201)
		ids[p.name] = item.str("id")
		lines[i] = map[string]any{
			"part_item_id": item.str("id"), "expected_ratio": ratios[i],
			"reference_sale_price": p.price, "is_waste": p.isWaste, "is_by_product": false,
		}
	}
	recipe := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-TEST-KUZU", "name": "Test kuzu receteesi", "animal_type": "lamb", "lines": lines,
	}), 201)

	lot := e.must(e.do("POST", "/api/v1/lots", f.lotBody("KZ-TEST-001", "25.000", "11.5000", sp("351.0000"))), 201)

	return cuttingFixture{fixture: f, recipeID: recipe.str("id"), partItemIDs: ids, lotID: lot.str("id")}
}

func (cf cuttingFixture) outputsBody(but, kol, sirt, kaburga, gerdan, kiyma, fire string) map[string]any {
	mk := func(name, kg string) map[string]any {
		return map[string]any{"part_item_id": cf.partItemIDs[name], "actual_weight_kg": kg}
	}
	return map[string]any{"outputs": []any{
		mk("But", but), mk("Kol", kol), mk("Sirt", sirt), mk("Kaburga", kaburga), mk("Gerdan", gerdan), mk("Kiyma", kiyma), mk("Fire", fire),
	}}
}

func TestCuttingOrderFullLifecycleAndTraceability(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	cust := e.must(e.do("POST", "/api/v1/customers", map[string]any{"code": "MKT-CUT", "name": "Market Cut", "customer_type": "market"}), 201)

	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "value",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed",
		"resolution_note": "Birim fiyat ve agirlik tutarli; hatali olan beyan edilen toplam.",
	}), 201)
	if order.str("status") != "draft" || order.str("total_input_cost") != "287.5000" {
		t.Fatalf("beklenmeyen siparis: %s", order.Raw)
	}

	updated := e.must(e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs",
		cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)
	if updated.JSON["closable"] != true || updated.str("balance_diff_kg") != "0.000" {
		t.Fatalf("dengeli girdi sonrasi closable=true beklenirdi: %s", updated.Raw)
	}

	closed := e.must(e.do("POST", "/api/v1/cutting-orders/"+order.str("id")+"/close", nil), 200)
	if closed.str("status") != "closed" {
		t.Fatalf("kapanis basarisiz: %s", closed.Raw)
	}
	outputs, _ := closed.JSON["outputs"].([]any)
	if len(outputs) != 7 {
		t.Fatalf("7 parca (6+fire) beklenirdi: %d", len(outputs))
	}

	// Giris lotu bakiyesi 0; her cikti lotu kendi agirliginda.
	var inputOnHand string
	if err := testDB.QueryRow(`SELECT COALESCE(SUM(qty), 0) FROM stock_movement WHERE lot_id = ?`, cf.lotID).Scan(&inputOnHand); err != nil || inputOnHand != "0.000" {
		t.Fatalf("giris lotu bakiyesi 0 olmali: %q %v", inputOnHand, err)
	}
	var butLotID, kolLotID string
	totalOutputValue := decimal.Zero
	for _, raw := range outputs {
		o := raw.(map[string]any)
		code := o["part_item_code"].(string)
		if o["is_waste"] == true {
			if o["output_lot_id"] != nil || o["actual_weight_kg"] != "3.000" || o["allocated_cost"] != "0.0000" || o["unit_cost"] != "0.0000" {
				t.Fatalf("fire satiri lotsuz, maliyetsiz ve 3 kg olmali: %v", o)
			}
			continue
		}
		if o["output_lot_id"] == nil {
			t.Fatalf("parca %s icin cikti lotu olusmali: %v", code, o)
		}
		lotID := o["output_lot_id"].(string)
		if code == "CUT-But" {
			butLotID = lotID
		}
		if code == "CUT-Kol" {
			kolLotID = lotID
		}
		got := e.must(e.do("GET", "/api/v1/lots/"+lotID, nil), 200)
		if got.str("qty_on_hand") != o["actual_weight_kg"] {
			t.Fatalf("parca %s bakiyesi fiili agirliga esit olmali: %s != %v", code, got.str("qty_on_hand"), o["actual_weight_kg"])
		}
		if got.str("root_lot_id") != cf.lotID || got.str("root_lot_no") != "KZ-TEST-001" {
			t.Fatalf("parca %s root_lot_id/root_lot_no beklenmeyen: %s", code, got.Raw)
		}
		alloc := decimal.RequireFromString(o["allocated_cost"].(string))
		totalOutputValue = totalOutputValue.Add(alloc)
	}
	if totalOutputValue.StringFixed(2) != "287.50" {
		t.Fatalf("toplam cikti degeri giris maliyetine (287.50) esit olmali: %s", totalOutputValue.StringFixed(2))
	}
	if butLotID == "" || kolLotID == "" {
		t.Fatal("But/Kol cikti lotlari bulunamadi")
	}

	// lot_link: 6 child; fire stoga girmedigi icin lotu ve baglantisi yok.
	if n := count(t, `SELECT COUNT(*) FROM lot_link WHERE parent_lot_id = ? AND process_type = 'cutting' AND process_id = ?`,
		cf.lotID, order.str("id")); n != 6 {
		t.Fatalf("6 lot_link beklenirdi, %d geldi", n)
	}
	if n := count(t, `SELECT COUNT(*) FROM lot l JOIN item i ON i.id = l.item_id WHERE i.code = 'CUT-Fire'`); n != 0 {
		t.Fatalf("fire lotu olusmamali, %d geldi", n)
	}

	// Parcalama -> satis zinciri: But lotunu MKT-CUT'a sat.
	sale := e.must(e.do("POST", "/api/v1/sales-orders", map[string]any{
		"customer_id": cust.str("id"), "warehouse_id": cf.warehouse, "sold_at": "2026-03-06T09:00:00Z",
		"lines": []any{map[string]any{"item_id": cf.partItemIDs["But"], "lot_id": butLotID, "qty": "5.000", "unit_price": "16.0000"}},
	}), 201)

	// trace-forward (giris lotu): parca lotlari VE But'tan yapilan satis gorunmeli.
	fwd := e.must(e.do("GET", "/api/v1/lots/"+cf.lotID+"/trace-forward", nil), 200)
	nodes, _ := fwd.JSON["nodes"].([]any)
	if len(nodes) != 7 { // kok + 6 parca
		t.Fatalf("7 dugum (kok+6 parca) beklenirdi: %d", len(nodes))
	}
	var sawSaleOnBut bool
	for _, raw := range nodes {
		n := raw.(map[string]any)
		if n["lot_id"] == butLotID {
			sales, _ := n["sales"].([]any)
			for _, sraw := range sales {
				s := sraw.(map[string]any)
				if s["order_no"] == sale.str("order_no") {
					sawSaleOnBut = true
				}
			}
		}
	}
	if !sawSaleOnBut {
		t.Fatalf("But lotundaki satis trace-forward'da gorunmeli: %s", fwd.Raw)
	}

	// trace-backward (Kol parca lotu): giris lotuna ve tedarikcisine ulasmali.
	bwd := e.must(e.do("GET", "/api/v1/lots/"+kolLotID+"/trace-backward", nil), 200)
	bnodes, _ := bwd.JSON["nodes"].([]any)
	var sawInputLot bool
	for _, raw := range bnodes {
		n := raw.(map[string]any)
		if n["lot_id"] == cf.lotID {
			sawInputLot = true
			if n["supplier_name"] != "Yayla Hayvancılık" {
				t.Errorf("tedarikci adi beklenmedik: %v", n["supplier_name"])
			}
		}
	}
	if !sawInputLot {
		t.Fatalf("Kol lotundan geri izlemede giris lotu bulunmali: %s", bwd.Raw)
	}

	// Geri cagirma: giris lotu icin acilinca TUM parca lotlari (6) + giris lotu bloke olmali.
	recall := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": cf.lotID, "reason": "kalite sikayeti"}), 201)
	if recall.JSON["affected_lot_count"].(float64) != 7 {
		t.Fatalf("7 etkilenen lot (kok+6 parca) beklenirdi: %v", recall.JSON["affected_lot_count"])
	}
	for _, lotID := range []string{cf.lotID, butLotID, kolLotID} {
		got := e.must(e.do("GET", "/api/v1/lots/"+lotID, nil), 200)
		if got.str("status") != "recalled" {
			t.Errorf("lot %s recalled olmali: %s", lotID, got.str("status"))
		}
	}
}

// ---------------------------------------------------------------------------
// Hata senaryolari
// ---------------------------------------------------------------------------

func TestCuttingOrderBlockedLotCannotBeCut(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	e.must(e.do("POST", "/api/v1/lots/"+cf.lotID+"/block", map[string]any{"reason": "test"}), 200)

	r := e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "quantity",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not",
	})
	if r.Status != 422 {
		t.Fatalf("bloke lot icin 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestCuttingOrderMismatchRequiresResolutionToClose(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	// cost_basis/resolution_note VERILMEDEN siparis olustur: MISMATCH_RESOLUTION_MISSING, closable=false.
	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "quantity",
		"cut_at": "2026-03-05T10:00:00Z",
	}), 201)
	if order.JSON["closable"] != false {
		t.Fatalf("cozumlenmemis uyusmazlikta closable=false beklenirdi: %s", order.Raw)
	}
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs",
		cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)

	r := e.do("POST", "/api/v1/cutting-orders/"+order.str("id")+"/close", nil)
	if r.Status != 422 {
		t.Fatalf("cozumlenmemis uyusmazlikla kapanis 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestCuttingOrderCloseRequiresWeightBalance(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "quantity",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not",
	}), 201)
	// Fire kaydedilmemis: 22 kg parca + 0 kg fire = 3 kg fark (dokumandaki senaryo).
	updated := e.must(e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs",
		cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "0")), 200)
	if updated.JSON["closable"] != false {
		t.Fatalf("3 kg dengesizlikte closable=false beklenirdi: %s", updated.Raw)
	}
	warnings, _ := updated.JSON["warnings"].([]any)
	if !containsStr(warnings, "WEIGHT_IMBALANCE") {
		t.Fatalf("WEIGHT_IMBALANCE uyarisi beklenirdi: %v", warnings)
	}

	r := e.do("POST", "/api/v1/cutting-orders/"+order.str("id")+"/close", nil)
	if r.Status != 422 {
		t.Fatalf("dengesiz parcalamada kapanis 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestCuttingOrderClosedOrderIsImmutable(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "quantity",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not",
	}), 201)
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs",
		cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)
	e.must(e.do("POST", "/api/v1/cutting-orders/"+order.str("id")+"/close", nil), 200)

	if r := e.do("PUT", "/api/v1/cutting-orders/"+order.str("id")+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")); r.Status != 409 {
		t.Errorf("kapali siparişte outputs guncelleme 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
	if r := e.do("POST", "/api/v1/cutting-orders/"+order.str("id")+"/close", nil); r.Status != 409 {
		t.Errorf("kapali siparişi tekrar kapatmak 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestCuttingRecipeRatioValidation(t *testing.T) {
	e := newEnv(t)
	item := e.must(e.do("POST", "/api/v1/items", map[string]any{"code": "CUT-X", "name": "X", "item_type": "cut_part", "base_uom": "kg"}), 201)
	r := e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-BAD", "name": "Bad", "animal_type": "lamb",
		"lines": []any{map[string]any{"part_item_id": item.str("id"), "expected_ratio": "0.5000", "reference_sale_price": "10.00", "is_waste": false, "is_by_product": false}},
	})
	if r.Status != 422 {
		t.Fatalf("oran toplami 1.0000 degilse 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func containsStr(list []any, want string) bool {
	for _, v := range list {
		if s, ok := v.(string); ok && s == want {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------------------
// Faz III
// ---------------------------------------------------------------------------

// TestCuttingFaz3GoldenEndToEnd PDF kuzu ve Excel tosun senaryolarini kapanisa kadar kosturur: maliyet
// cikti lotlarina birebir yazilir, fire stoga girmez.
func TestCuttingFaz3GoldenEndToEnd(t *testing.T) {
	want := map[string]struct {
		lots                    int
		total, yield, effective string
	}{
		"PDF-CUT-001": {6, "253.00", "96.00", "11.9792"},
		"PDF-CUT-002": {6, "253.00", "96.00", "11.9792"},
		"XLS-CUT-001": {9, "8500.00", "100.00", "8.5000"},
		"XLS-CUT-002": {9, "8580.00", "83.33", "8.5800"},
		"XLS-CUT-003": {23, "31719.39", "99.79", "8.1769"},
	}
	ran := 0
	for _, c := range loadCuttingGolden(t) {
		w, ok := want[c.CaseID]
		if !ok {
			continue
		}
		ran++
		t.Run(c.CaseID, func(t *testing.T) {
			e := newEnv(t)
			f := e.fixture()
			n := len(c.Input.Parts)
			ratios := equalRatios(n)
			lines := make([]map[string]any, n)
			outputs := make([]map[string]any, n)
			for i, p := range c.Input.Parts {
				item := e.must(e.do("POST", "/api/v1/items", map[string]any{
					"code": fmt.Sprintf("P%d-PART", i), "name": p.Name, "item_type": "cut_part", "base_uom": "kg"}), 201)
				lines[i] = map[string]any{"part_item_id": item.str("id"), "expected_ratio": ratios[i],
					"reference_sale_price": p.ReferencePrice, "is_waste": p.IsWaste, "is_by_product": p.IsByProduct}
				outputs[i] = map[string]any{"part_item_id": item.str("id"), "actual_weight_kg": p.Kg}
				if p.ManualUnitCost != nil {
					outputs[i]["manual_unit_cost"] = *p.ManualUnitCost
				}
			}
			recipe := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
				"code": "REC-E2E", "name": c.CaseID, "animal_type": "golden", "lines": lines}), 201)
			lot := e.must(e.do("POST", "/api/v1/lots", f.lotBody("LAMM-2026-0001", c.Input.InputWeightKg, *c.Input.UnitCostPerKg, nil)), 201)
			order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
				"recipe_id": recipe.str("id"), "input_lot_id": lot.str("id"), "input_weight_kg": c.Input.InputWeightKg,
				"allocation_method": c.Input.Method, "cut_at": "2026-03-05T10:00:00Z"}), 201)
			path := "/api/v1/cutting-orders/" + order.str("id")
			e.must(e.do("PUT", path+"/outputs", map[string]any{"outputs": outputs}), 200)
			closed := e.must(e.do("POST", path+"/close", nil), 200)

			res := closed.JSON["allocation"].(map[string]any)[c.Input.Method].(map[string]any)
			if res["yield_pct"] != w.yield || res["effective_sellable_unit_cost"] != w.effective {
				t.Fatalf("verim %v / efektif %v, beklenen %s / %s", res["yield_pct"], res["effective_sellable_unit_cost"], w.yield, w.effective)
			}
			if c.CaseID == "PDF-CUT-001" && (res["total_sale_value"] != "360.76" || res["gross_profit"] != "107.76" || res["markup_pct"] != "42.59") {
				t.Fatalf("PDF parti sonucu beklenmedik: %v", res)
			}
			total := decimal.Zero
			lots := 0
			for _, raw := range closed.JSON["outputs"].([]any) {
				o := raw.(map[string]any)
				total = total.Add(decimal.RequireFromString(o["allocated_cost"].(string)))
				if o["is_waste"] == true {
					if o["output_lot_id"] != nil {
						t.Fatalf("fire icin lot olusmamali: %v", o)
					}
				} else if o["output_lot_id"] != nil {
					lots++
				}
			}
			if lots != w.lots || total.StringFixed(2) != w.total {
				t.Fatalf("%d lot / %s EUR, beklenen %d / %s", lots, total.StringFixed(2), w.lots, w.total)
			}
			if got := count(t, `SELECT COUNT(*) FROM lot WHERE origin_type = 'cutting'`); got != w.lots {
				t.Fatalf("stokta %d parcalama lotu var, beklenen %d", got, w.lots)
			}
		})
	}
	if ran != len(want) {
		t.Fatalf("golden dosyasinda %d Faz III senaryosu bulundu, beklenen %d", ran, len(want))
	}
}

func TestCuttingManualMismatchBlocksCloseAndPatch(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "manual",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not"}), 201)
	path := "/api/v1/cutting-orders/" + order.str("id")
	updated := e.must(e.do("PUT", path+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)
	warnings, _ := updated.JSON["warnings"].([]any)
	if updated.JSON["closable"] != false || !containsStr(warnings, "ALLOCATION_TOTAL_MISMATCH") {
		t.Fatalf("maliyet girilmemis manual emir kapanamaz olmali: %s", updated.Raw)
	}
	if r := e.do("POST", path+"/close", nil); r.Status != 422 {
		t.Fatalf("ALLOCATION_TOTAL_MISMATCH ile kapanis 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
	if n := count(t, `SELECT COUNT(*) FROM stock_movement WHERE ref_type = 'cutting_order'`); n != 0 {
		t.Fatalf("reddedilen kapanis hareket yazmamali: %d", n)
	}

	if r := e.do("PATCH", path, map[string]any{"allocation_method": "weight"}); r.Status != 422 {
		t.Fatalf("gecersiz yontem 422 beklenirdi: %d %s", r.Status, r.Raw)
	}
	patched := e.must(e.do("PATCH", path, map[string]any{"allocation_method": "quantity"}), 200)
	if patched.str("allocation_method") != "quantity" || patched.JSON["closable"] != true {
		t.Fatalf("quantity'ye gecince kapanabilir olmali: %s", patched.Raw)
	}
	if _, ok := patched.JSON["allocation"].(map[string]any)["manual"]; ok {
		t.Fatalf("manual secili degil ve maliyet girilmemisken allocation.manual donmemeli: %s", patched.Raw)
	}
	e.must(e.do("POST", path+"/close", nil), 200)
	if r := e.do("PATCH", path, map[string]any{"allocation_method": "value"}); r.Status != 409 {
		t.Fatalf("kapali emirde PATCH 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

func TestCuttingManualUnitCostIsReturned(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25", "allocation_method": "manual",
		"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not"}), 201)
	path := "/api/v1/cutting-orders/" + order.str("id")

	check := func(step string, outputs any, want map[string]any) {
		t.Helper()
		lines, _ := outputs.([]any)
		if len(lines) != 7 {
			t.Fatalf("%s: 7 cikti satiri beklenirdi, %d", step, len(lines))
		}
		for _, raw := range lines {
			line := raw.(map[string]any)
			code := line["part_item_code"].(string)
			got, ok := line["manual_unit_cost"]
			if !ok || got != want[code] {
				t.Errorf("%s: %s manual_unit_cost = %v (alan var: %v), beklenen %v", step, code, got, ok, want[code])
			}
		}
	}

	check("agirlik girilmeden", order.JSON["outputs"], map[string]any{})

	// 0,333 kg x 7,1234 = 2,37: tutardan geri hesaplanan birim maliyet 7,1171 olurdu. Kol agirliksiz.
	body := cf.outputsBody("0.333", "0", "2.5", "3.0", "2.0", "2.5", "3.0")
	rows := body["outputs"].([]any)
	rows[0].(map[string]any)["manual_unit_cost"] = "7.1234"
	rows[1].(map[string]any)["manual_unit_cost"] = "5.5"
	want := map[string]any{"CUT-But": "7.1234", "CUT-Kol": "5.5000"}
	updated := e.must(e.do("PUT", path+"/outputs", body), 200)
	check("PUT yaniti", updated.JSON["outputs"], want)
	loaded := e.must(e.do("GET", path, nil), 200)
	check("GET", loaded.JSON["outputs"], want)

	// Istemci okudugu degeri geri gonderince agirlik duzeltmesi birim maliyeti silmez.
	body = cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")
	rows = body["outputs"].([]any)
	costs := []string{"16.1000", "11.5000", "11.5000", "11.5000", "11.5000", "11.5000"}
	want = map[string]any{}
	for i, name := range []string{"But", "Kol", "Sirt", "Kaburga", "Gerdan", "Kiyma"} {
		rows[i].(map[string]any)["manual_unit_cost"] = costs[i]
		want["CUT-"+name] = costs[i]
	}
	e.must(e.do("PUT", path+"/outputs", body), 200)
	closed := e.must(e.do("POST", path+"/close", nil), 200)
	check("kapanis yaniti", closed.JSON["outputs"], want)
	check("kapali emir GET", e.must(e.do("GET", path, nil), 200).JSON["outputs"], want)
}

func TestCuttingMultipleInputLots(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	second := e.must(e.do("POST", "/api/v1/lots", cf.lotBody("KZ-TEST-002", "15.000", "10.0000", nil)), 201).str("id")
	body := func(inputs []any) map[string]any {
		return map[string]any{"recipe_id": cf.recipeID, "inputs": inputs, "allocation_method": "quantity",
			"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not"}
	}
	in := func(id, kg string) any { return map[string]any{"lot_id": id, "input_weight_kg": kg} }

	both := body([]any{in(cf.lotID, "15")})
	both["input_lot_id"], both["input_weight_kg"] = cf.lotID, "15"
	for name, b := range map[string]map[string]any{
		"inputs ve eski alanlar": both,
		"bos inputs":             body([]any{}),
		"tekrarli lot":           body([]any{in(cf.lotID, "5"), in(cf.lotID, "5")}),
		"sifir agirlik":          body([]any{in(cf.lotID, "0")}),
	} {
		if r := e.do("POST", "/api/v1/cutting-orders", b); r.Status != 422 {
			t.Errorf("%s: 422 beklenirdi, %d %s", name, r.Status, r.Raw)
		}
	}
	if r := e.do("POST", "/api/v1/cutting-orders", body([]any{in(cf.lotID, "15"), in(second, "16")})); r.Status != 409 {
		t.Fatalf("ikinci lotta stok yetersizken 409 beklenirdi: %d %s", r.Status, r.Raw)
	}

	// 15 kg x 11,50 + 10 kg x 10,00 = 272,50
	order := e.must(e.do("POST", "/api/v1/cutting-orders", body([]any{in(cf.lotID, "15.000"), in(second, "10.000")})), 201)
	if order.str("input_weight_kg") != "25.000" || order.str("input_lot_id") != cf.lotID || order.str("computed_total_cost") != "272.5000" {
		t.Fatalf("emir toplamlari beklenmedik: %s", order.Raw)
	}
	inputs, _ := order.JSON["inputs"].([]any)
	if len(inputs) != 2 || inputs[0].(map[string]any)["lot_no"] != "KZ-TEST-001" || inputs[1].(map[string]any)["computed_cost"] != "100.0000" {
		t.Fatalf("inputs beklenmedik: %s", order.Raw)
	}
	byLot := e.must(e.do("GET", "/api/v1/cutting-orders?input_lot_id="+second, nil), 200)
	if items, _ := byLot.JSON["items"].([]any); len(items) != 1 {
		t.Fatalf("ikinci giris lotuyla filtre emri bulmali: %s", byLot.Raw)
	}

	path := "/api/v1/cutting-orders/" + order.str("id")
	e.must(e.do("PUT", path+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)
	closed := e.must(e.do("POST", path+"/close", nil), 200)

	for lotID, wantLeft := range map[string]string{cf.lotID: "10.000", second: "5.000"} {
		var left string
		if err := testDB.QueryRow(`SELECT SUM(qty) FROM stock_movement WHERE lot_id = ?`, lotID).Scan(&left); err != nil || left != wantLeft {
			t.Fatalf("lot %s bakiyesi %s olmali: %q %v", lotID, wantLeft, left, err)
		}
	}
	if n := count(t, `SELECT COUNT(*) FROM stock_movement WHERE ref_id = ? AND movement_type = 'cutting_consume'`, order.str("id")); n != 2 {
		t.Fatalf("2 cutting_consume beklenirdi, %d", n)
	}
	// 6 cikti x 2 giris
	if n := count(t, `SELECT COUNT(*) FROM lot_link WHERE process_id = ?`, order.str("id")); n != 12 {
		t.Fatalf("12 lot_link beklenirdi, %d", n)
	}
	var but string
	for _, raw := range closed.JSON["outputs"].([]any) {
		o := raw.(map[string]any)
		if o["part_item_code"] == "CUT-But" {
			but = o["output_lot_id"].(string)
		}
	}
	// Iki farkli kok lot birlestiginde cikti lotlarinda root_lot_id nil kalir.
	butLot := e.must(e.do("GET", "/api/v1/lots/"+but, nil), 200)
	if butLot.JSON["root_lot_id"] != nil {
		t.Fatalf("coklu kok birlesiminde root_lot_id nil olmali: %s", butLot.Raw)
	}
	// 7,5 kg but, 15:10 oraninda 4,5 + 3,0
	for parent, wantQty := range map[string]string{cf.lotID: "4.500", second: "3.000"} {
		var qty string
		if err := testDB.QueryRow(`SELECT qty_from_parent FROM lot_link WHERE parent_lot_id = ? AND child_lot_id = ?`, parent, but).Scan(&qty); err != nil || qty != wantQty {
			t.Fatalf("but lotuna %s girisinden %s beklenirdi: %q %v", parent, wantQty, qty, err)
		}
	}
	// Geri cagirma ikinci giris lotundan acilinca da ciktilara ulasir.
	recall := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": second, "reason": "kalite"}), 201)
	if recall.JSON["affected_lot_count"].(float64) != 7 {
		t.Fatalf("kok + 6 cikti beklenirdi: %v", recall.JSON["affected_lot_count"])
	}
}

// Tahmin modeli kuzuya ozgudur: dana recetesinde ve coklu giriste ML hic cagrilmaz.
func TestCuttingPredictionOnlyForSingleInputLamb(t *testing.T) {
	reset(t)
	var calls atomic.Int32
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/predict/cutting" {
			calls.Add(1)
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(mock.Close)
	store := repo.New(testDB).SetMLClient(mlclient.New(mock.URL))
	srv := httptest.NewServer(apihttp.NewRouter(apihttp.Deps{DB: testDB, Store: store, CORSOrigins: []string{"*"}}))
	t.Cleanup(srv.Close)
	e := &env{t: t, srv: srv}

	f := e.fixture()
	part := e.must(e.do("POST", "/api/v1/items", map[string]any{"code": "DANA-BONFILE", "name": "Bonfile", "item_type": "cut_part", "base_uom": "kg"}), 201)
	recipe := func(code, animal string) string {
		return e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{"code": code, "name": code, "animal_type": animal,
			"lines": []any{map[string]any{"part_item_id": part.str("id"), "expected_ratio": "1.0000", "reference_sale_price": "18.00"}}}), 201).str("id")
	}
	lamb, beef := recipe("REC-L", "lamb"), recipe("REC-B", "beef_boneless")
	a := e.must(e.do("POST", "/api/v1/lots", f.lotBody("ML-A", "50.000", "10.0000", nil)), 201).str("id")
	b := e.must(e.do("POST", "/api/v1/lots", f.lotBody("ML-B", "50.000", "10.0000", nil)), 201).str("id")
	in := func(id string) any { return map[string]any{"lot_id": id, "input_weight_kg": "10"} }
	create := func(recipeID string, inputs ...any) {
		e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{"recipe_id": recipeID, "inputs": inputs, "cut_at": "2026-03-05T10:00:00Z"}), 201)
	}
	create(beef, in(a))
	create(lamb, in(a), in(b))
	if got := calls.Load(); got != 0 {
		t.Fatalf("dana ve coklu giriste ML cagrilmamali, %d cagri", got)
	}
	create(lamb, in(a))
	if calls.Load() == 0 {
		t.Fatal("tek girisli kuzu emrinde ML cagrilmali")
	}
}
