// Faz IV lot detay, kok lot yayilimi ve evrensel hayvan takip entegrasyon testleri.
package integration

import (
	"testing"
)

func TestLotDetailBeefCuttingRootPropagationAndSearch(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()
	bf := e.beefIntakeFixture()

	intake := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"invoice_no": "INV-DANA-01", "manual_lot_no": "FAT-DANA-2026-01",
		"weighed_at": "2026-12-16T09:00:00Z", "carcass_weight_kg": "1200.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "7.1500", "sex": "male", "age_class": "yearling", "fat_class": "medium",
	}), 201)
	rec := e.must(e.do("POST", "/api/v1/animal-intakes/"+intake.str("id")+"/receive", map[string]any{
		"warehouse_id": fx.warehouse,
	}), 200)
	carcassLotID := rec.str("lot_id")
	if rec.str("lot_no") != "FAT-DANA-2026-01" {
		t.Fatalf("manuel lot no korunmali: %s", rec.Raw)
	}

	co := e.must(e.do("POST", "/api/v1/animal-intakes/"+intake.str("id")+"/cutting-order", map[string]any{}), 201)
	coID := co.str("id")
	weights := map[string]string{
		"bonfile": "50.000", "antrikot": "100.000", "roastbeef": "100.000",
		"but": "150.000", "dos": "150.000", "kaburga": "100.000",
		"onkol": "100.000", "boyun": "150.000", "kiymalik": "100.000", "kemik_fire": "200.000",
	}
	outputs := make([]map[string]any, 0, len(weights))
	for k, w := range weights {
		outputs = append(outputs, map[string]any{"part_item_id": bf.partItemIDs[k], "actual_weight_kg": w})
	}
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+coID+"/outputs", map[string]any{"outputs": outputs}), 200)
	closed := e.must(e.do("POST", "/api/v1/cutting-orders/"+coID+"/close", nil), 200)

	var bonfileLotID, bonfileLotNo string
	for _, raw := range closed.JSON["outputs"].([]any) {
		o := raw.(map[string]any)
		if o["is_waste"] == true {
			continue
		}
		lotID := o["output_lot_id"].(string)
		lot := e.must(e.do("GET", "/api/v1/lots/"+lotID, nil), 200)
		if lot.str("root_lot_id") != carcassLotID || lot.str("root_lot_no") != "FAT-DANA-2026-01" {
			t.Fatalf("parca lotu (%s) kok lota bagli olmali: %s", o["part_item_code"], lot.Raw)
		}
		if o["part_item_code"] == "DANA-BONFILE" {
			bonfileLotID = lotID
			bonfileLotNo = lot.str("lot_no")
		}
	}
	if bonfileLotID == "" {
		t.Fatal("DANA-BONFILE cikti lotu bulunamadi")
	}

	// Kok lot no aramasi karkas + 9 parca = 10 lot dondurmeli.
	search := e.must(e.do("GET", "/api/v1/lots?q=FAT-DANA-2026-01", nil), 200)
	if items := search.JSON["items"].([]any); len(items) != 10 {
		t.Fatalf("kok lot aramasinda 10 lot (1 karkas + 9 parca) beklenirdi: %d %s", len(items), search.Raw)
	}

	// Parca lot detayi (ID ve lot_no uzerinden).
	det := e.must(e.do("GET", "/api/v1/lots/"+bonfileLotID+"/detail", nil), 200)
	detByNo := e.must(e.do("GET", "/api/v1/lots/by-no/"+bonfileLotNo+"/detail", nil), 200)
	if det.str("lot", "id") != bonfileLotID || detByNo.str("lot", "id") != bonfileLotID {
		t.Fatalf("lot detayi ID ve by-no ayni lotu donmeli: %s / %s", det.Raw, detByNo.Raw)
	}
	if det.str("root_lot", "lot_no") != "FAT-DANA-2026-01" || det.str("root_lot", "invoice_no") != "INV-DANA-01" {
		t.Fatalf("root_lot ozeti beklenmeyen: %s", det.Raw)
	}
	origins := det.JSON["animal_origins"].([]any)
	if len(origins) != 1 || origins[0].(map[string]any)["intake_id"] != intake.str("id") ||
		origins[0].(map[string]any)["species"] != "beef" || origins[0].(map[string]any)["carcass_kind"] != "bone_in" ||
		origins[0].(map[string]any)["invoice_no"] != "INV-DANA-01" {
		t.Fatalf("animal_origins dana fisi icermeli: %s", det.Raw)
	}
	if siblings := det.JSON["sibling_lots"].([]any); len(siblings) != 8 {
		t.Fatalf("bonfile icin 8 kardes parca beklenirdi: %d", len(siblings))
	}
	cuts := det.JSON["cutting_orders"].([]any)
	if len(cuts) != 1 || cuts[0].(map[string]any)["role"] != "produced_by" || cuts[0].(map[string]any)["id"] != coID {
		t.Fatalf("cutting_orders produced_by olmali: %s", det.Raw)
	}
	if prods := det.JSON["production_orders"].([]any); len(prods) != 0 {
		t.Fatalf("production_orders bos dizi olmali: %v", prods)
	}
	if moves := det.JSON["movements"].([]any); len(moves) != 1 || moves[0].(map[string]any)["movement_type"] != "cutting_in" {
		t.Fatalf("movements cutting_in olmali: %s", det.Raw)
	}

	// Karkas lot detayi: 9 kardes parca + cutting_orders consumed_in.
	rootDet := e.must(e.do("GET", "/api/v1/lots/"+carcassLotID+"/detail", nil), 200)
	if siblings := rootDet.JSON["sibling_lots"].([]any); len(siblings) != 9 {
		t.Fatalf("karkas lotunda 9 parca gorunmeli: %d", len(siblings))
	}
	rcuts := rootDet.JSON["cutting_orders"].([]any)
	if len(rcuts) != 1 || rcuts[0].(map[string]any)["role"] != "consumed_in" {
		t.Fatalf("karkas cutting_orders consumed_in olmali: %s", rootDet.Raw)
	}

	e.must(e.do("GET", "/api/v1/lots/by-no/NON-EXISTENT/detail", nil), 404)
}

func TestLotDetailSucukMultiAnimalOrigins(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()
	bf := e.beefIntakeFixture()

	// Koyun girisi -> parcalama -> KUZU-BUT
	lambIn := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "invoice_no": "INV-KUZU-01",
		"manual_lot_no": "FAT-KUZU-2026-01", "weighed_at": "2026-12-16T08:00:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
	}), 201)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+lambIn.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	lco := e.must(e.do("POST", "/api/v1/animal-intakes/"+lambIn.str("id")+"/cutting-order", map[string]any{}), 201)
	lWeights := map[string]string{
		"but": "7.500", "kol": "4.500", "sirt": "2.500", "kaburga": "3.000",
		"gerdan": "2.000", "kiyma": "2.500", "fire": "3.000",
	}
	lOut := make([]map[string]any, 0, len(lWeights))
	for k, w := range lWeights {
		lOut = append(lOut, map[string]any{"part_item_id": fx.partItemIDs[k], "actual_weight_kg": w})
	}
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+lco.str("id")+"/outputs", map[string]any{"outputs": lOut}), 200)
	lClosed := e.must(e.do("POST", "/api/v1/cutting-orders/"+lco.str("id")+"/close", nil), 200)
	var kuzuButLotID string
	for _, raw := range lClosed.JSON["outputs"].([]any) {
		o := raw.(map[string]any)
		if o["part_item_code"] == "KUZU-BUT" {
			kuzuButLotID = o["output_lot_id"].(string)
		}
	}

	// Dana girisi -> parcalama -> DANA-KIYMALIK
	beefIn := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier, "invoice_no": "INV-DANA-02",
		"manual_lot_no": "FAT-DANA-2026-02", "weighed_at": "2026-12-16T08:30:00Z",
		"carcass_weight_kg": "1200.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "7.1500",
	}), 201)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+beefIn.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	bco := e.must(e.do("POST", "/api/v1/animal-intakes/"+beefIn.str("id")+"/cutting-order", map[string]any{}), 201)
	bWeights := map[string]string{
		"bonfile": "50.000", "antrikot": "100.000", "roastbeef": "100.000",
		"but": "150.000", "dos": "150.000", "kaburga": "100.000",
		"onkol": "100.000", "boyun": "150.000", "kiymalik": "100.000", "kemik_fire": "200.000",
	}
	bOut := make([]map[string]any, 0, len(bWeights))
	for k, w := range bWeights {
		bOut = append(bOut, map[string]any{"part_item_id": bf.partItemIDs[k], "actual_weight_kg": w})
	}
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+bco.str("id")+"/outputs", map[string]any{"outputs": bOut}), 200)
	bClosed := e.must(e.do("POST", "/api/v1/cutting-orders/"+bco.str("id")+"/close", nil), 200)
	var danaKiymalikLotID string
	for _, raw := range bClosed.JSON["outputs"].([]any) {
		o := raw.(map[string]any)
		if o["part_item_code"] == "DANA-KIYMALIK" {
			danaKiymalikLotID = o["output_lot_id"].(string)
		}
	}

	// Dis uretim: hem KUZU-BUT hem DANA-KIYMALIK kullanarak sucuk uret.
	producer := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-PROD", "name": "Narin Atölye", "supplier_type": "external_producer",
	}), 201).str("id")
	extWh := e.must(e.do("POST", "/api/v1/warehouses", map[string]any{
		"code": "WH-EXT", "name": "Dış Depo", "warehouse_type": "external_producer",
	}), 201).str("id")
	sucuk := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "SUCUK-MIX", "name": "Karışık Sucuk 1 kg", "item_type": "finished", "base_uom": "adet", "unit_weight_kg": "1.000",
	}), 201).str("id")

	po := e.must(e.do("POST", "/api/v1/production-orders", map[string]any{
		"product_item_id": sucuk, "producer_supplier_id": producer, "external_warehouse_id": extWh,
		"planned_qty": "20", "service_unit_price": "5.0000",
	}), 201)
	poID := po.str("id")
	e.must(e.do("POST", "/api/v1/production-orders/"+poID+"/send-materials", map[string]any{
		"lines": []any{
			map[string]any{"lot_id": kuzuButLotID, "qty": "5.000"},
			map[string]any{"lot_id": danaKiymalikLotID, "qty": "20.000"},
		},
	}), 200)
	e.must(e.do("POST", "/api/v1/production-orders/"+poID+"/receive", map[string]any{
		"received_qty": "20", "output_lot_no": "SUC-MIX-001", "service_invoice_no": "PO-INV-1", "service_invoiced_qty": "20",
	}), 200)
	e.must(e.do("POST", "/api/v1/production-orders/"+poID+"/close", map[string]any{}), 200)

	// Sucuk lot detayinda hem koyun hem dana kaynak fisi gorunmeli.
	sDet := e.must(e.do("GET", "/api/v1/lots/by-no/SUC-MIX-001/detail", nil), 200)
	if sDet.JSON["root_lot"] != nil {
		t.Fatalf("sucuk lotunun tek kok lotu olmamali: %s", sDet.Raw)
	}
	origins := sDet.JSON["animal_origins"].([]any)
	if len(origins) != 2 {
		t.Fatalf("sucuk detayinda 2 hayvan fisi (koyun + dana) beklenirdi: %d %s", len(origins), sDet.Raw)
	}
	seenSpecies := map[string]bool{}
	for _, raw := range origins {
		o := raw.(map[string]any)
		seenSpecies[o["species"].(string)] = true
	}
	if !seenSpecies["lamb"] || !seenSpecies["beef"] {
		t.Fatalf("animal_origins hem lamb hem beef icermeli: %s", sDet.Raw)
	}
	porders := sDet.JSON["production_orders"].([]any)
	if len(porders) != 1 || porders[0].(map[string]any)["role"] != "produced_by" || porders[0].(map[string]any)["id"] != poID {
		t.Fatalf("sucuk production_orders produced_by olmali: %s", sDet.Raw)
	}

	// Dana kiymalik lot detayinda hem cutting produced_by hem production consumed_in gorunmeli.
	kDet := e.must(e.do("GET", "/api/v1/lots/"+danaKiymalikLotID+"/detail", nil), 200)
	kporders := kDet.JSON["production_orders"].([]any)
	if len(kporders) != 1 || kporders[0].(map[string]any)["role"] != "consumed_in" {
		t.Fatalf("kiymalik production_orders consumed_in olmali: %s", kDet.Raw)
	}
	kcuts := kDet.JSON["cutting_orders"].([]any)
	if len(kcuts) != 1 || kcuts[0].(map[string]any)["role"] != "produced_by" {
		t.Fatalf("kiymalik cutting_orders produced_by olmali: %s", kDet.Raw)
	}
}
