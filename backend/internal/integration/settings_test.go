// Faz III: GET/PUT /settings ve ayarlarin parcalama emirlerine etkisi.
package integration

import "testing"

func TestSettingsDefaultsAndUpdate(t *testing.T) {
	e := newEnv(t)
	// Tablo bos (testler truncate eder): kod varsayilanlari doner.
	got := e.must(e.do("GET", "/api/v1/settings", nil), 200)
	if got.str("cutting_default_allocation_method") != "value" || got.str("cutting_weight_tolerance_kg") != "0.050" {
		t.Fatalf("varsayilan ayarlar beklenmedik: %s", got.Raw)
	}
	upd := e.must(e.do("PUT", "/api/v1/settings", map[string]any{
		"cutting_default_allocation_method": "manual", "cutting_weight_tolerance_kg": "0.200"}), 200)
	if upd.str("cutting_default_allocation_method") != "manual" || upd.str("cutting_weight_tolerance_kg") != "0.200" {
		t.Fatalf("guncelleme donmedi: %s", upd.Raw)
	}
	partial := e.must(e.do("PUT", "/api/v1/settings", map[string]any{"cutting_weight_tolerance_kg": "0.100"}), 200)
	if partial.str("cutting_default_allocation_method") != "manual" || partial.str("cutting_weight_tolerance_kg") != "0.100" {
		t.Fatalf("gonderilmeyen ayar degismemeli: %s", partial.Raw)
	}
	for name, body := range map[string]map[string]any{
		"gecersiz yontem":  {"cutting_default_allocation_method": "weight"},
		"negatif tolerans": {"cutting_weight_tolerance_kg": "-0.001"},
		"fazla tolerans":   {"cutting_weight_tolerance_kg": "5.001"},
		"bos govde":        {},
	} {
		if r := e.do("PUT", "/api/v1/settings", body); r.Status != 422 {
			t.Errorf("%s: 422 beklenirdi, %d %s", name, r.Status, r.Raw)
		}
	}
}

func TestSettingsAffectCuttingOrders(t *testing.T) {
	e := newEnv(t)
	cf := e.cuttingFixture()
	create := func() resp {
		return e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
			"recipe_id": cf.recipeID, "input_lot_id": cf.lotID, "input_weight_kg": "25",
			"cut_at": "2026-03-05T10:00:00Z", "cost_basis": "computed", "resolution_note": "not",
		}), 201)
	}
	if o := create(); o.str("allocation_method") != "value" {
		t.Fatalf("yontem gonderilmezse varsayilan value olmali: %s", o.Raw)
	}
	e.must(e.do("PUT", "/api/v1/settings", map[string]any{"cutting_default_allocation_method": "quantity"}), 200)
	order := create()
	if order.str("allocation_method") != "quantity" {
		t.Fatalf("ayardaki varsayilan kullanilmali: %s", order.Raw)
	}

	// 0,1 kg eksik: varsayilan toleransla kapanmaz, tolerans 0,2 olunca kapanir.
	path := "/api/v1/cutting-orders/" + order.str("id")
	short := e.must(e.do("PUT", path+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "2.9")), 200)
	if short.JSON["closable"] != false {
		t.Fatalf("0.050 toleransla 0.100 fark kapanamamali: %s", short.Raw)
	}
	e.must(e.do("PUT", "/api/v1/settings", map[string]any{"cutting_weight_tolerance_kg": "0.200"}), 200)
	closed := e.must(e.do("POST", path+"/close", nil), 200)
	if closed.str("status") != "closed" {
		t.Fatalf("0.200 toleransla kapanmali: %s", closed.Raw)
	}

	// Tolerans sonradan daralsa da kapanmis emir dengesiz gorunmez.
	e.must(e.do("PUT", "/api/v1/settings", map[string]any{"cutting_weight_tolerance_kg": "0.000"}), 200)
	after := e.must(e.do("GET", path, nil), 200)
	warnings, _ := after.JSON["warnings"].([]any)
	if containsStr(warnings, "WEIGHT_IMBALANCE") {
		t.Fatalf("kapanmis emirde WEIGHT_IMBALANCE cikmamali: %s", after.Raw)
	}
}
