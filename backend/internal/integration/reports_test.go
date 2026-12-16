// Faz III raporlari: parti karliligi, verim karsilastirmasi, uretim/tam maliyet, stok degerleme.
package integration

import (
	"testing"
	"time"

	"github.com/shopspring/decimal"
)

func d(t *testing.T, v any) decimal.Decimal {
	t.Helper()
	s, ok := v.(string)
	if !ok {
		t.Fatalf("decimal string beklenirdi: %v", v)
	}
	return decimal.RequireFromString(s)
}

func TestReportsCuttingProfitabilityAndYield(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	lot2 := e.must(e.do("POST", "/api/v1/lots", cf.lotBody("KZ-TEST-002", "25.000", "11.0000", nil)), 201).str("id")

	closeOrder := func(lotID string, extra map[string]any, kiyma, fire string) string {
		body := map[string]any{"recipe_id": cf.recipeID, "input_lot_id": lotID, "input_weight_kg": "25",
			"allocation_method": "value", "cut_at": "2026-03-05T10:00:00Z"}
		for k, v := range extra {
			body[k] = v
		}
		id := e.must(e.do("POST", "/api/v1/cutting-orders", body), 201).str("id")
		e.must(e.do("PUT", "/api/v1/cutting-orders/"+id+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", kiyma, fire)), 200)
		e.must(e.do("POST", "/api/v1/cutting-orders/"+id+"/close", nil), 200)
		return id
	}
	o1 := closeOrder(cf.lotID, map[string]any{"cost_basis": "computed", "resolution_note": "beyan hatali"}, "2.5", "3.0")
	o2 := closeOrder(lot2, nil, "3.5", "2.0")
	// Taslak emir rapora girmez.
	e.must(e.do("POST", "/api/v1/lots", cf.lotBody("KZ-TEST-003", "25.000", "11.0000", nil)), 201)

	want := map[string]map[string]any{}
	for _, id := range []string{o1, o2} {
		det := e.must(e.do("GET", "/api/v1/cutting-orders/"+id, nil), 200)
		want[id] = det.JSON["allocation"].(map[string]any)["value"].(map[string]any)
	}

	rep := e.must(e.do("GET", "/api/v1/reports/lot-profitability", nil), 200)
	items := rep.JSON["items"].([]any)
	if len(items) != 2 {
		t.Fatalf("2 kapanmis emir beklenirdi: %s", rep.Raw)
	}
	cost, profit, in, sell := decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero
	for _, raw := range items {
		it := raw.(map[string]any)
		w := want[it["cutting_order_id"].(string)]
		for _, k := range []string{"input_weight_kg", "sellable_kg", "fire_kg", "yield_pct", "total_sale_value", "gross_profit", "markup_pct", "margin_pct"} {
			if it[k] != w[k] {
				t.Errorf("%s: rapor %v, emir %v", k, it[k], w[k])
			}
		}
		if !d(t, it["purchase_cost"]).Equal(d(t, w["total_input_cost"]).Round(2)) || it["animal_type"] != "lamb" {
			t.Errorf("purchase_cost/animal_type: %v", it)
		}
		if names := it["supplier_names"].([]any); len(names) != 1 || names[0] != "Yayla Hayvancılık" {
			t.Errorf("supplier_names: %v", names)
		}
		cost, profit = cost.Add(d(t, it["purchase_cost"])), profit.Add(d(t, it["gross_profit"]))
		in, sell = in.Add(d(t, it["input_weight_kg"])), sell.Add(d(t, it["sellable_kg"]))
	}
	sum := rep.JSON["summary"].(map[string]any)
	if sum["order_count"] != float64(2) || !d(t, sum["total_purchase_cost"]).Equal(cost) || !d(t, sum["total_gross_profit"]).Equal(profit) ||
		!d(t, sum["total_input_kg"]).Equal(in) || !d(t, sum["total_sellable_kg"]).Equal(sell) {
		t.Fatalf("ozet toplamlari: %s", rep.Raw)
	}

	for q, n := range map[string]int{
		"?from=2026-03-05&to=2026-03-05": 2, "?from=2026-03-06": 0, "?to=2026-03-04": 0,
		"?animal_type=beef": 0, "?animal_type=lamb": 2, "?q=KZ-TEST-002": 1, "?supplier_id=" + cf.supplier: 2,
	} {
		if got := len(e.must(e.do("GET", "/api/v1/reports/lot-profitability"+q, nil), 200).JSON["items"].([]any)); got != n {
			t.Errorf("filtre %s: %d emir beklenirdi, %d", q, n, got)
		}
	}
	e.must(e.do("GET", "/api/v1/reports/lot-profitability?from=05.03.2026", nil), 422)

	y := e.must(e.do("GET", "/api/v1/reports/yield-comparison?item_id="+cf.item, nil), 200)
	ys := y.JSON["summary"].(map[string]any)
	y1, y2 := d(t, want[o1]["yield_pct"]), d(t, want[o2]["yield_pct"])
	avg := y1.Add(y2).DivRound(decimal.NewFromInt(2), 2)
	if ys["order_count"] != float64(2) || !d(t, ys["avg_yield_pct"]).Equal(avg) ||
		!d(t, ys["min_yield_pct"]).Equal(decimal.Min(y1, y2)) || !d(t, ys["max_yield_pct"]).Equal(decimal.Max(y1, y2)) {
		t.Fatalf("verim ozeti: %s", y.Raw)
	}
	for _, raw := range y.JSON["items"].([]any) {
		it := raw.(map[string]any)
		if !d(t, it["diff_from_avg_pct"]).Equal(d(t, it["yield_pct"]).Sub(avg)) || it["input_item_code"] != "KUZU-BUTUN" {
			t.Errorf("verim satiri: %v", it)
		}
	}
	if y1.Equal(y2) {
		t.Fatal("test verisi farkli verim uretmeli")
	}
}

func TestReportsProductionCostsAndInventoryValuation(t *testing.T) {
	e := newEnv(t)
	c := goldenCase(t, "PDF-PROD-001")
	orderID, mainWh := e.pdfProduction(c)

	rep := e.must(e.do("GET", "/api/v1/reports/production-costs", nil), 200)
	items := rep.JSON["items"].([]any)
	if len(items) != 1 {
		t.Fatalf("1 uretim emri beklenirdi: %s", rep.Raw)
	}
	it := items[0].(map[string]any)
	if it["production_order_id"] != orderID || it["output_lot_no"] != "SUC-PDF-0001" || it["product_code"] != "SUCUK-NARIN-1KG" {
		t.Fatalf("satir: %v", it)
	}
	for _, k := range []string{"material_cost", "producer_expense_total", "herstellkosten_total", "herstellkosten_display",
		"overhead_total", "overhead_display", "selbstkosten_total", "selbstkosten_display", "output_kg", "yield_input_pct"} {
		eqPtrStr(t, k, rawStr(t, c.Expected, k), it[k])
	}
	sum := rep.JSON["summary"].(map[string]any)
	if sum["total_herstellkosten"] != "1866.00" || sum["total_selbstkosten"] != "2346.00" || sum["total_producer_cost"] != "656.00" ||
		sum["total_overhead"] != "480.00" || sum["total_received_qty"] != "95.000" {
		t.Fatalf("uretim ozeti: %s", rep.Raw)
	}
	if n := len(e.must(e.do("GET", "/api/v1/reports/production-costs?status=closed", nil), 200).JSON["items"].([]any)); n != 0 {
		t.Fatalf("kapanmis emir yok, %d geldi", n)
	}
	e.must(e.do("GET", "/api/v1/reports/production-costs?status=draft", nil), 422)

	inv := e.must(e.do("GET", "/api/v1/reports/inventory-valuation?warehouse_id="+mainWh, nil), 200)
	total := decimal.Zero
	var sucValue string
	for _, raw := range inv.JSON["items"].([]any) {
		r := raw.(map[string]any)
		v := d(t, r["qty_on_hand"]).Mul(d(t, r["unit_cost"])).Round(2)
		if !d(t, r["total_value"]).Equal(v) {
			t.Errorf("deger round2(qty x unit_cost) olmali: %v", r)
		}
		if r["lot_no"] == "SUC-PDF-0001" {
			sucValue = r["total_value"].(string)
		}
		total = total.Add(v)
	}
	// 95 adet x 19.6421 = 1865.9995 -> 1866.00 (genel gider stok degerine girmez).
	if sucValue != "1866.00" || !d(t, inv.JSON["summary"].(map[string]any)["total_value"]).Equal(total) || inv.JSON["as_of"] != nil {
		t.Fatalf("stok degerleme: %s", inv.Raw)
	}
	fin := e.must(e.do("GET", "/api/v1/reports/inventory-valuation?item_type=finished", nil), 200)
	if n := len(fin.JSON["items"].([]any)); n != 1 {
		t.Fatalf("yalniz mamul lotu beklenirdi: %s", fin.Raw)
	}
	if by := fin.JSON["summary"].(map[string]any)["by_item_type"].([]any); len(by) != 1 || by[0].(map[string]any)["total_value"] != "1866.00" {
		t.Fatalf("tur kirilimi: %s", fin.Raw)
	}
	if n := len(e.must(e.do("GET", "/api/v1/reports/inventory-valuation?as_of=2000-01-01", nil), 200).JSON["items"].([]any)); n != 0 {
		t.Fatalf("2000 yilinda stok yok, %d geldi", n)
	}
	today := time.Now().UTC().Format("2006-01-02")
	asOf := e.must(e.do("GET", "/api/v1/reports/inventory-valuation?as_of="+today+"&warehouse_id="+mainWh, nil), 200)
	if asOf.JSON["as_of"] != today || len(asOf.JSON["items"].([]any)) != len(inv.JSON["items"].([]any)) {
		t.Fatalf("bugunku as_of guncel bakiyeyle ayni olmali: %s", asOf.Raw)
	}
	e.must(e.do("GET", "/api/v1/reports/inventory-valuation?as_of=yarin", nil), 422)
}

func TestReportsProductionCostsIncludesServiceCost(t *testing.T) {
	e := newEnv(t)
	etItem := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "ET-DANA-SVC", "name": "Dana Eti", "item_type": "raw", "base_uom": "kg", "material_category": "meat",
	}), 201).str("id")
	sucuk := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "SUCUK-SVC", "name": "Narin Sucuk 1 kg", "item_type": "finished", "base_uom": "adet", "unit_weight_kg": "1.000",
	}), 201).str("id")
	matSup := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-ET-SVC", "name": "Et Tedarik", "supplier_type": "material",
	}), 201).str("id")
	prodSup := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-URT-SVC", "name": "Dış Üretici", "supplier_type": "external_producer",
	}), 201).str("id")
	mainWh := e.must(e.do("POST", "/api/v1/warehouses", map[string]any{
		"code": "WH-MAIN-SVC", "name": "Ana Depo", "warehouse_type": "internal",
	}), 201).str("id")
	extWh := e.must(e.do("POST", "/api/v1/warehouses", map[string]any{
		"code": "WH-EXT-SVC", "name": "Dış Depo", "warehouse_type": "external_producer",
	}), 201).str("id")

	lot := e.must(e.do("POST", "/api/v1/lots", map[string]any{
		"lot_no": "ET-SVC-001", "item_id": etItem, "supplier_id": matSup, "warehouse_id": mainWh,
		"received_at": "2026-03-01", "qty": "100.000", "unit_price": "9.7000",
	}), 201).str("id")

	po := e.must(e.do("POST", "/api/v1/production-orders", map[string]any{
		"product_item_id": sucuk, "producer_supplier_id": prodSup, "external_warehouse_id": extWh,
		"planned_qty": "85", "service_unit_price": "5.5000",
	}), 201).str("id")
	e.must(e.do("POST", "/api/v1/production-orders/"+po+"/send-materials", map[string]any{
		"lines": []any{map[string]any{"lot_id": lot, "qty": "100.000"}},
	}), 200)
	e.must(e.do("POST", "/api/v1/production-orders/"+po+"/receive", map[string]any{
		"received_qty": "85", "output_lot_no": "SUC-SVC-001", "service_invoice_no": "SVC-INV-1", "service_invoiced_qty": "85",
	}), 200)

	rep := e.must(e.do("GET", "/api/v1/reports/production-costs", nil), 200)
	sum := rep.JSON["summary"].(map[string]any)
	matCost := d(t, sum["total_material_cost"])
	prodCost := d(t, sum["total_producer_cost"])
	herst := d(t, sum["total_herstellkosten"])
	if !prodCost.Equal(decimal.RequireFromString("467.50")) || !matCost.Add(prodCost).Equal(herst) {
		t.Fatalf("total_producer_cost service_cost icermeli (467.50) ve material+producer==herstellkosten olmali: %s", rep.Raw)
	}
}
