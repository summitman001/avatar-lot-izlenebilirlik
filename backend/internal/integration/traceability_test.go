// İzlenebilirlik (ileri/geri/genealogy) ve geri çağırma (Görev 3) entegrasyon testleri.
//
// KRİTİK: hiçbir test ML servisine bağlanmaz (newEnv, prodFixture'daki gibi Store'a ML istemcisi
// BAĞLAMAZ); izleme/recall sonuçlarının kesin kayıt ilişkilerinden (lot_link) geldiğini, ML'e
// dayanmadığını dolaylı olarak kanıtlar (ML kapalıyken de tüm bu testler geçer).
package integration

import (
	"strings"
	"testing"
	"time"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

// recallScenario: yarışma dokümanındaki ET-2026-001 senaryosu BİREBİR (100 kg -> URT-2026-045 ->
// 85 paket SUC-2026-045 -> Market A/B/C 30/25/30) + ondan bağımsız ikinci bir et lotu ET-2026-002
// (bir hammadde lotunun birden fazla mamul lotuna dönüşmesi: SUC-2026-046 ve SUC-2026-047) + iade --
// gerçek HTTP uç noktalarıyla (POST /lots, /production-orders, /sales-orders, /customer-returns) kurulur.
type recallScenario struct {
	f                      prodFixture
	et1, et2               string
	bhrLot, bgrLot         string
	order1, order2, order3 string
	suc045, suc046, suc047 string
	mktA, mktB, mktC       string
}

func (e *env) buildRecallScenario() recallScenario {
	e.t.Helper()
	f := e.prodFixture()
	mktA := e.customer("MKT-A", "Market A")
	mktB := e.customer("MKT-B", "Market B")
	mktC := e.customer("MKT-C", "Market C")
	supBhr := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-BHR", "name": "Doğu Baharat", "supplier_type": "material"}), 201).str("id")
	supBgr := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-BGR", "name": "Anadolu Bağırsak", "supplier_type": "material"}), 201).str("id")

	lotBody := func(lotNo, itemID, supplierID, qty, price string) map[string]any {
		return map[string]any{
			"lot_no": lotNo, "item_id": itemID, "supplier_id": supplierID, "warehouse_id": f.mainWh,
			"received_at": "2026-03-02", "qty": qty, "unit_price": price,
		}
	}
	et1 := e.must(e.do("POST", "/api/v1/lots", lotBody("ET-2026-001", f.meatItem, f.supplier, "100.000", "9.7000")), 201).str("id")
	bhrLot := e.must(e.do("POST", "/api/v1/lots", lotBody("BHR-2026-001", f.spiceItem, supBhr, "2.000", "24.0000")), 201).str("id")
	bgrLot := e.must(e.do("POST", "/api/v1/lots", lotBody("BGR-2026-001", f.casingItem, supBgr, "5.000", "11.6000")), 201).str("id")
	et2 := e.must(e.do("POST", "/api/v1/lots", lotBody("ET-2026-002", f.meatItem, f.supplier, "32.000", "9.7000")), 201).str("id")

	prodOrder := func(orderNo, plannedQty string) string {
		return e.must(e.do("POST", "/api/v1/production-orders", map[string]any{
			"order_no": orderNo, "product_item_id": f.product, "producer_supplier_id": f.producer,
			"external_warehouse_id": f.extWh, "planned_qty": plannedQty, "service_unit_price": "5.5000", "sale_price": "24.9000",
		}), 201).str("id")
	}
	receive := func(orderID, outputLotNo, qty string) string {
		out := e.must(e.do("POST", "/api/v1/production-orders/"+orderID+"/receive", map[string]any{
			"received_qty": qty, "output_lot_no": outputLotNo,
			"service_invoice_no": outputLotNo + "-INV", "service_invoiced_qty": qty,
		}), 200)
		e.must(e.do("POST", "/api/v1/production-orders/"+orderID+"/close", nil), 200)
		return out.str("output_lot_id")
	}

	// URT-2026-045: 100 kg ET + 2 kg BHR + 5 kg BGR -> 85 adet SUC-2026-045.
	order1 := prodOrder("URT-2026-045", "85")
	e.must(e.do("POST", "/api/v1/production-orders/"+order1+"/send-materials", map[string]any{
		"lines": []map[string]any{{"lot_id": et1, "qty": "100.000"}, {"lot_id": bhrLot, "qty": "2.000"}, {"lot_id": bgrLot, "qty": "5.000"}},
	}), 200)
	suc045 := receive(order1, "SUC-2026-045", "85")

	// URT-2026-046: ET-2026-002'nin 12 kg'ı -> 10 adet SUC-2026-046.
	order2 := prodOrder("URT-2026-046", "10")
	e.must(e.do("POST", "/api/v1/production-orders/"+order2+"/send-materials", map[string]any{
		"lines": []map[string]any{{"lot_id": et2, "qty": "12.000"}},
	}), 200)
	suc046 := receive(order2, "SUC-2026-046", "10")

	// URT-2026-047: ET-2026-002'nin kalan 20 kg'ı -> SUC-2026-047. ET-2026-002 böylece İKİ mamul
	// lotuna dönüşür; ikisi de ET-2026-001'den TAMAMEN bağımsızdır (geri çağırma kontrolü).
	order3 := prodOrder("URT-2026-047", "10")
	e.must(e.do("POST", "/api/v1/production-orders/"+order3+"/send-materials", map[string]any{
		"lines": []map[string]any{{"lot_id": et2, "qty": "20.000"}},
	}), 200)
	suc047 := receive(order3, "SUC-2026-047", "10")

	saleLine := func(custID, lotID, qty string) map[string]any {
		return map[string]any{
			"customer_id": custID, "warehouse_id": f.mainWh, "sold_at": "2026-03-10T09:00:00Z",
			"lines": []map[string]any{{"item_id": f.product, "lot_id": lotID, "qty": qty, "unit_price": "24.9000"}},
		}
	}
	// SUC-045 -> MKT-A 30, MKT-B 25, MKT-C 30 (doküman); SUC-046 -> MKT-A 10; SUC-047 -> MKT-C 10.
	for _, v := range []struct{ cust, lot, qty string }{
		{mktA, suc045, "30"}, {mktB, suc045, "25"}, {mktC, suc045, "30"}, {mktA, suc046, "10"}, {mktC, suc047, "10"},
	} {
		e.must(e.do("POST", "/api/v1/sales-orders", saleLine(v.cust, v.lot, v.qty)), 201)
	}
	// MKT-B, SUC-045'ten 2 paket iade eder (MKT-B net sevk edilen 25 kalır, iade AYRI gösterilir).
	e.must(e.do("POST", "/api/v1/customer-returns", map[string]any{
		"customer_id": mktB, "lot_id": suc045, "qty": "2", "reason": "musteri memnun degil",
	}), 201)

	return recallScenario{
		f: f, et1: et1, et2: et2, bhrLot: bhrLot, bgrLot: bgrLot,
		order1: order1, order2: order2, order3: order3,
		suc045: suc045, suc046: suc046, suc047: suc047,
		mktA: mktA, mktB: mktB, mktC: mktC,
	}
}

func insertLotLink(t *testing.T, parent, child, processType string) {
	t.Helper()
	if _, err := testDB.Exec(
		`INSERT INTO lot_link (id, parent_lot_id, child_lot_id, qty_from_parent, uom, process_type, process_id)
		 VALUES (?, ?, ?, 1.000, 'kg', ?, ?)`,
		domain.NewID(), parent, child, processType, domain.NewID()); err != nil {
		t.Fatal(err)
	}
}

// ---------------------------------------------------------------------------
// trace-forward
// ---------------------------------------------------------------------------

// Doküman senaryosu: ET-2026-001 -> yalnızca SUC-2026-045; ET-2026-002'nin mamulleri (SUC-046/047)
// BULUNMAZ. Müşteri dağılımı dokümandaki gibi: MKT-A 30, MKT-B 25 (2 iade AYRI gösterilir), MKT-C 30.
func TestTraceForwardMultiPathAndCustomerSummary(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()

	r := e.must(e.do("GET", "/api/v1/lots/"+sc.et1+"/trace-forward", nil), 200)
	nodes, _ := r.JSON["nodes"].([]any)
	lotNos := map[string]bool{}
	for _, n := range nodes {
		lotNos[n.(map[string]any)["lot_no"].(string)] = true
	}
	for _, want := range []string{"ET-2026-001", "SUC-2026-045"} {
		if !lotNos[want] {
			t.Errorf("%s bulunmali: %s", want, r.Raw)
		}
	}
	for _, other := range []string{"SUC-2026-046", "SUC-2026-047"} {
		if lotNos[other] {
			t.Errorf("%s baska et lotundan (ET-2026-002), BULUNMAMALI: %s", other, r.Raw)
		}
	}

	summary := r.JSON["summary"].(map[string]any)
	if int(summary["affected_lot_count"].(float64)) != 2 {
		t.Errorf("2 etkilenen lot (ET-001, SUC-045) beklenirdi: %v", summary)
	}
	custs, _ := summary["customers"].([]any)
	got := map[string]struct{ shipped, returned string }{}
	for _, c := range custs {
		m := c.(map[string]any)
		got[m["customer_name"].(string)] = struct{ shipped, returned string }{m["qty_shipped"].(string), m["qty_returned"].(string)}
		if m["downstream_known"] != false || m["downstream_note"] == nil {
			t.Errorf("downstream_known=false + not dolu olmali: %v", m)
		}
	}
	if len(custs) != 3 {
		t.Fatalf("3 musteri (MKT-A/B/C) beklenirdi: %v", custs)
	}
	if got["Market A"].shipped != "30.000" {
		t.Errorf("Market A sevk: 30.000 beklenirdi (SUC-046'nin 10'u DAHIL degil), %s geldi", got["Market A"].shipped)
	}
	if got["Market B"].shipped != "25.000" || got["Market B"].returned != "2.000" {
		t.Errorf("Market B: sevk 25.000/iade 2.000 beklenirdi, %v geldi", got["Market B"])
	}
	if got["Market C"].shipped != "30.000" {
		t.Errorf("Market C sevk: 30.000 beklenirdi (SUC-047'nin 10'u DAHIL degil), %s geldi", got["Market C"].shipped)
	}

	// SUC-2026-045 düğümünün kendi satış/sevkiyat satırları da dolu olmalı.
	var suc045Node map[string]any
	for _, n := range nodes {
		m := n.(map[string]any)
		if m["lot_no"] == "SUC-2026-045" {
			suc045Node = m
		}
	}
	if suc045Node == nil {
		t.Fatal("SUC-2026-045 dugumu bulunamadi")
	}
	sales, _ := suc045Node["sales"].([]any)
	if len(sales) != 3 {
		t.Errorf("SUC-2026-045 icin 3 satis satiri beklenirdi: %v", sales)
	}
	if suc045Node["returned_qty"] != "2.000" {
		t.Errorf("SUC-2026-045 returned_qty=2.000 beklenirdi: %v", suc045Node["returned_qty"])
	}

	// Çok yollu: bir hammadde lotu (ET-2026-002) birden fazla mamul lotuna dönüşür.
	r2 := e.must(e.do("GET", "/api/v1/lots/"+sc.et2+"/trace-forward", nil), 200)
	lotNos2 := map[string]bool{}
	for _, n := range r2.JSON["nodes"].([]any) {
		lotNos2[n.(map[string]any)["lot_no"].(string)] = true
	}
	if !lotNos2["SUC-2026-046"] || !lotNos2["SUC-2026-047"] || lotNos2["SUC-2026-045"] {
		t.Errorf("ET-2026-002 -> SUC-2026-046 ve SUC-2026-047 (SUC-045 degil): %s", r2.Raw)
	}
}

// Döngü koruması: yapay A->B->A döngüsü kurulduğunda sorgu sonsuza girmez, hata vermez.
func TestTraceForwardCycleGuard(t *testing.T) {
	e := newEnv(t)
	f := e.fixture()
	lotA := e.must(e.do("POST", "/api/v1/lots", f.lotBody("A-2026-001", "10.000", "5.0000", nil)), 201).str("id")
	lotB := e.must(e.do("POST", "/api/v1/lots", f.lotBody("B-2026-001", "10.000", "5.0000", nil)), 201).str("id")
	insertLotLink(t, lotA, lotB, "reprocess")
	insertLotLink(t, lotB, lotA, "reprocess")

	done := make(chan resp, 1)
	go func() { done <- e.do("GET", "/api/v1/lots/"+lotA+"/trace-forward", nil) }()
	select {
	case r := <-done:
		if r.Status != 200 {
			t.Fatalf("dongu korumali sorgu basarisiz: %d %s", r.Status, r.Raw)
		}
		nodes, _ := r.JSON["nodes"].([]any)
		if len(nodes) != 2 {
			t.Fatalf("tam 2 dugum (A, B) beklenirdi, dongu sonsuz genislememeli: %d dugum", len(nodes))
		}
	case <-time.After(15 * time.Second):
		t.Fatal("sorgu zaman asimina ugradi: dongu korumasi calismiyor")
	}
}

// Çok seviyeli (3 derinlik) izleme: parçalama/yeniden işleme servisi henüz olmadığı için lot_link
// kayıtları doğrudan oluşturulur (bkz. görev talimatı).
func TestTraceForwardThreeLevelsDeep(t *testing.T) {
	e := newEnv(t)
	f := e.fixture()
	var lots [4]string
	for i, lotNo := range []string{"L1-2026-001", "L2-2026-001", "L3-2026-001", "L4-2026-001"} {
		lots[i] = e.must(e.do("POST", "/api/v1/lots", f.lotBody(lotNo, "10.000", "5.0000", nil)), 201).str("id")
	}
	insertLotLink(t, lots[0], lots[1], "cutting")
	insertLotLink(t, lots[1], lots[2], "reprocess")
	insertLotLink(t, lots[2], lots[3], "repack")

	r := e.must(e.do("GET", "/api/v1/lots/"+lots[0]+"/trace-forward", nil), 200)
	nodes, _ := r.JSON["nodes"].([]any)
	if len(nodes) != 4 {
		t.Fatalf("4 dugum (L1..L4) beklenirdi: %s", r.Raw)
	}
	depthByLot := map[string]float64{}
	for _, n := range nodes {
		m := n.(map[string]any)
		depthByLot[m["lot_no"].(string)] = m["depth"].(float64)
	}
	if depthByLot["L4-2026-001"] != 3 {
		t.Fatalf("L4-2026-001 depth=3 (3 seviye derinlik) beklenirdi: %v", depthByLot)
	}
}

// ---------------------------------------------------------------------------
// trace-backward
// ---------------------------------------------------------------------------

// SUC-2026-045 -> 3 hammadde lotu (et, baharat, bağırsak), 3 FARKLI tedarikçi; miktarlar 100/2/5.
func TestTraceBackwardThreeRawLotsThreeSuppliers(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()

	r := e.must(e.do("GET", "/api/v1/lots/"+sc.suc045+"/trace-backward", nil), 200)
	nodes, _ := r.JSON["nodes"].([]any)
	if len(nodes) != 3 {
		t.Fatalf("3 hammadde lotu beklenirdi: %s", r.Raw)
	}
	qtyByLotNo := map[string]string{}
	for _, n := range nodes {
		m := n.(map[string]any)
		qtyByLotNo[m["lot_no"].(string)] = m["qty_used"].(string)
		if m["supplier_name"] == nil {
			t.Errorf("tedarikci adi dolu olmali: %v", m)
		}
	}
	want := map[string]string{"ET-2026-001": "100.000", "BHR-2026-001": "2.000", "BGR-2026-001": "5.000"}
	for lotNo, qty := range want {
		if qtyByLotNo[lotNo] != qty {
			t.Errorf("%s: %s beklenirdi, %s geldi", lotNo, qty, qtyByLotNo[lotNo])
		}
	}
	summary := r.JSON["summary"].(map[string]any)
	if int(summary["raw_lot_count"].(float64)) != 3 {
		t.Errorf("raw_lot_count=3 beklenirdi: %v", summary)
	}
	if int(summary["supplier_count"].(float64)) != 3 {
		t.Errorf("supplier_count=3 beklenirdi: %v", summary)
	}
}

// ---------------------------------------------------------------------------
// genealogy
// ---------------------------------------------------------------------------

func TestGenealogyLevelsAndEdges(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()

	r := e.must(e.do("GET", "/api/v1/lots/"+sc.et2+"/genealogy", nil), 200)
	nodes, _ := r.JSON["nodes"].([]any)
	levelByLot := map[string]float64{}
	for _, n := range nodes {
		m := n.(map[string]any)
		levelByLot[m["lot_no"].(string)] = m["level"].(float64)
	}
	if levelByLot["ET-2026-002"] != 0 {
		t.Errorf("kok lot level=0 olmali: %v", levelByLot)
	}
	if levelByLot["SUC-2026-046"] != 1 || levelByLot["SUC-2026-047"] != 1 {
		t.Errorf("mamul lotlar level=1 olmali: %v", levelByLot)
	}
	edges, _ := r.JSON["edges"].([]any)
	if len(edges) < 2 {
		t.Fatalf("en az 2 kenar (ET-002->SUC-046, ET-002->SUC-047) beklenirdi: %v", edges)
	}
}

// ---------------------------------------------------------------------------
// geri çağırma
// ---------------------------------------------------------------------------

// ET-2026-001 için recall açılınca yalnızca etkilenen lotlar (ET-001, SUC-045) 'recalled' olur;
// ET-2026-002'nin mamulleri (SUC-046/047) etkilenmez.
// Aynı lot için ikinci recall 409.
func TestRecallCreateBlocksOnlyAffectedLots(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()

	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "kalite sikayeti"}), 201)
	if rc.str("status") != "open" || rc.str("root_lot_id") != sc.et1 || rc.str("recall_no") == "" {
		t.Fatalf("recall: %s", rc.Raw)
	}
	affected, _ := rc.JSON["affected_lots"].([]any)
	statusByLot := map[string]string{}
	for _, a := range affected {
		m := a.(map[string]any)
		statusByLot[m["lot_no"].(string)] = m["status"].(string)
	}
	for _, want := range []string{"ET-2026-001", "SUC-2026-045"} {
		if statusByLot[want] != "recalled" {
			t.Errorf("%s recalled olmali: %v", want, statusByLot)
		}
	}
	for _, other := range []string{"SUC-2026-046", "SUC-2026-047"} {
		if _, ok := statusByLot[other]; ok {
			t.Errorf("%s etkilenmemeli: %v", other, statusByLot)
		}
	}
	if n := count(t, `SELECT COUNT(*) FROM lot WHERE id IN (?, ?) AND status = 'active'`, sc.suc046, sc.suc047); n != 2 {
		t.Fatalf("SUC-2026-046/047 DB'de aktif kalmali")
	}
	if n := count(t, `SELECT COUNT(*) FROM lot WHERE id IN (?, ?) AND status = 'recalled'`, sc.et1, sc.suc045); n != 2 {
		t.Fatalf("2 lot DB'de recalled olmali, %d oldu", n)
	}

	custs, _ := rc.JSON["customers"].([]any)
	if len(custs) == 0 {
		t.Fatalf("musteri listesi bos olmamali")
	}

	second := e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "tekrar"})
	if second.Status != 409 {
		t.Fatalf("ayni lot icin ikinci recall 409 beklenirdi: %d %s", second.Status, second.Raw)
	}
}

// Tüm müşteriler confirmed olmadan close 422; hepsi confirmed olunca close/reopen çalışır.
func TestRecallCloseRequiresAllCustomersConfirmed(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)
	recallID := rc.str("id")

	tooEarly := e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil)
	if tooEarly.Status != 422 {
		t.Fatalf("422 beklenirdi: %d %s", tooEarly.Status, tooEarly.Raw)
	}

	custs, _ := rc.JSON["customers"].([]any)
	if len(custs) == 0 {
		t.Fatal("musteri listesi bos")
	}
	for _, c := range custs {
		cid := c.(map[string]any)["id"].(string)
		patched := e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+cid,
			map[string]any{"contact_status": "confirmed", "notes": "telefonla ulasildi"}), 200)
		_ = patched
	}
	closed := e.must(e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil), 200)
	if closed.str("status") != "closed" {
		t.Fatalf("closed beklenirdi: %s", closed.Raw)
	}
	reopened := e.must(e.do("POST", "/api/v1/recalls/"+recallID+"/reopen", nil), 200)
	if reopened.str("status") != "open" {
		t.Fatalf("reopen basarisiz: %s", reopened.Raw)
	}
}

// Bloke etkisi: recall sonrası GET /sync/pull'daki blocked_lot_ids etkilenen lotları içerir;
// REST üzerinden o lottan satış denemesi 422; offline (/sync/push) ise flagged + recall_violation.
func TestRecallBlockReflectedInSyncAndOfflineViolation(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)

	pull := e.must(e.do("GET", "/api/v1/sync/pull?since_seq=0", nil), 200)
	ids, _ := pull.JSON["blocked_lot_ids"].([]any)
	blocked := map[string]bool{}
	for _, id := range ids {
		blocked[id.(string)] = true
	}
	if !blocked[sc.suc045] || !blocked[sc.et1] || blocked[sc.suc046] {
		t.Fatalf("blocked_lot_ids yalniz etkilenen lotlari (ET-001, SUC-045) icermeli: %v", ids)
	}

	rest := e.do("POST", "/api/v1/sales-orders", map[string]any{
		"customer_id": sc.mktA, "warehouse_id": sc.f.mainWh, "sold_at": "2026-03-11T09:00:00Z",
		"lines": []map[string]any{{"item_id": sc.f.product, "lot_id": sc.suc045, "qty": "1.000", "unit_price": "24.9000"}},
	})
	if rest.Status != 422 {
		t.Fatalf("REST satis denemesi 422 beklenirdi: %d %s", rest.Status, rest.Raw)
	}

	device, op := domain.NewID(), domain.NewID()
	push := e.must(e.do("POST", "/api/v1/sync/push", map[string]any{
		"device_id": device,
		"operations": []any{map[string]any{
			"op_id": op, "entity": "sales_order", "action": "create",
			"payload": map[string]any{
				"customer_id": sc.mktA, "warehouse_id": sc.f.mainWh, "sold_at": "2026-03-11T09:00:00Z",
				"lines": []any{map[string]any{"item_id": sc.f.product, "lot_id": sc.suc045, "qty": "1.000", "unit_price": "24.9000"}},
			},
			"client_created_at": "2026-03-11T09:00:00Z",
		}},
	}), 200)
	result := push.JSON["results"].([]any)[0].(map[string]any)
	if result["status"] != "flagged" || !strings.Contains(result["message"].(string), "LOT_BLOCKED_AT_SALE") {
		t.Fatalf("flagged + LOT_BLOCKED_AT_SALE beklenirdi: %s", push.Raw)
	}

	detail := e.must(e.do("GET", "/api/v1/recalls/"+rc.str("id"), nil), 200)
	custs, _ := detail.JSON["customers"].([]any)
	violation := false
	for _, c := range custs {
		m := c.(map[string]any)
		if m["lot_id"] == sc.suc045 && m["has_violation"] == true {
			violation = true
		}
	}
	if !violation {
		t.Fatalf("recall detayinda SUC-2026-045 icin has_violation=true beklenirdi: %s", detail.Raw)
	}
}

// offlineSale: geri çağrılan lota cihazdan geç düşen satış (/sync/push); flagged beklenir.
func (e *env) offlineSale(sc recallScenario, customerID, qty string) {
	e.t.Helper()
	push := e.must(e.do("POST", "/api/v1/sync/push", map[string]any{
		"device_id": domain.NewID(),
		"operations": []any{map[string]any{
			"op_id": domain.NewID(), "entity": "sales_order", "action": "create",
			"payload": map[string]any{
				"customer_id": customerID, "warehouse_id": sc.f.mainWh, "sold_at": "2026-03-11T09:00:00Z",
				"lines": []any{map[string]any{"item_id": sc.f.product, "lot_id": sc.suc045, "qty": qty, "unit_price": "24.9000"}},
			},
			"client_created_at": "2026-03-11T09:00:00Z",
		}},
	}), 200)
	if st := push.JSON["results"].([]any)[0].(map[string]any)["status"]; st != "flagged" {
		e.t.Fatalf("flagged beklenirdi: %s", push.Raw)
	}
}

// recallCustomerRows: SUC-2026-045 satırları, müşteri adına göre.
func (e *env) recallCustomerRows(recallID, lotID string) map[string]map[string]any {
	e.t.Helper()
	detail := e.must(e.do("GET", "/api/v1/recalls/"+recallID, nil), 200)
	out := map[string]map[string]any{}
	custs, _ := detail.JSON["customers"].([]any)
	for _, c := range custs {
		m := c.(map[string]any)
		if m["lot_id"] == lotID {
			out[m["customer_name"].(string)] = m
		}
	}
	return out
}

// Geri çağırmadan sonra düşen offline satış listeyi günceller: mevcut müşterinin riski artar ve
// onayı düşer, yeni müşteri listeye ve CSV'ye girer, ihlal yalnız satışı yapılan müşteride görünür.
func TestRecallLateOfflineSaleUpdatesCustomerList(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)
	recallID := rc.str("id")

	before := e.recallCustomerRows(recallID, sc.suc045)
	e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+before["Market A"]["id"].(string),
		map[string]any{"contact_status": "confirmed"}), 200)
	e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+before["Market C"]["id"].(string),
		map[string]any{"contact_status": "confirmed"}), 200)

	mktD := e.customer("MKT-D", "Market D")
	e.offlineSale(sc, sc.mktA, "1.000")
	e.offlineSale(sc, mktD, "1.000")

	rows := e.recallCustomerRows(recallID, sc.suc045)
	for _, want := range []struct {
		name, shipped, risk, contact string
		violation                    bool
	}{
		{"Market A", "31.000", "31.000", "pending", true},
		{"Market B", "25.000", "23.000", "pending", false},
		{"Market C", "30.000", "30.000", "confirmed", false},
		{"Market D", "1.000", "1.000", "pending", true},
	} {
		r, ok := rows[want.name]
		if !ok {
			t.Fatalf("%s geri cagirma listesinde yok: %v", want.name, rows)
		}
		if r["qty_shipped"] != want.shipped || r["remaining_risk_qty"] != want.risk ||
			r["contact_status"] != want.contact || r["has_violation"] != want.violation {
			t.Errorf("%s: beklenen %+v, gelen %v", want.name, want, r)
		}
	}

	csvResp := e.do("GET", "/api/v1/recalls/"+recallID+"/contact-list?format=csv", nil)
	if csvResp.Status != 200 || !strings.Contains(csvResp.Raw, "Market D") {
		t.Fatalf("Market D iletisim listesinde olmali: %d %s", csvResp.Status, csvResp.Raw)
	}

	// Liste ile ileri izleme aynı rakamı göstermeli.
	trace := e.must(e.do("GET", "/api/v1/lots/"+sc.et1+"/trace-forward", nil), 200)
	shipped := map[string]any{}
	for _, c := range trace.JSON["summary"].(map[string]any)["customers"].([]any) {
		m := c.(map[string]any)
		shipped[m["customer_name"].(string)] = m["qty_shipped"]
	}
	for name, r := range rows {
		if shipped[name] != r["qty_shipped"] {
			t.Errorf("%s: trace-forward %v, geri cagirma %v", name, shipped[name], r["qty_shipped"])
		}
	}
}

// Kapatılmış geri çağırmaya geç düşen satış onu yeniden açar; yeni müşteri onaylanmadan kapatılamaz.
func TestRecallLateOfflineSaleReopensClosedRecall(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)
	recallID := rc.str("id")
	custs, _ := rc.JSON["customers"].([]any)
	for _, c := range custs {
		e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+c.(map[string]any)["id"].(string),
			map[string]any{"contact_status": "confirmed"}), 200)
	}
	e.must(e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil), 200)

	mktD := e.customer("MKT-D", "Market D")
	e.offlineSale(sc, mktD, "1.000")

	detail := e.must(e.do("GET", "/api/v1/recalls/"+recallID, nil), 200)
	if detail.str("status") != "open" || detail.JSON["closed_at"] != nil {
		t.Fatalf("geri cagirma yeniden acilmaliydi: %s", detail.Raw)
	}
	if tooEarly := e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil); tooEarly.Status != 422 {
		t.Fatalf("Market D onaylanmadan kapatma 422 beklenirdi: %d %s", tooEarly.Status, tooEarly.Raw)
	}
	row := e.recallCustomerRows(recallID, sc.suc045)["Market D"]
	e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+row["id"].(string),
		map[string]any{"contact_status": "confirmed"}), 200)
	e.must(e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil), 200)
}

// Geri çağırma sonrası iade riski düşürür, iletişim durumunu değiştirmez; kapalı geri çağırma açılmaz.
func TestRecallReturnAfterRecallUpdatesRisk(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)
	recallID := rc.str("id")
	rowA := e.recallCustomerRows(recallID, sc.suc045)["Market A"]
	e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+rowA["id"].(string),
		map[string]any{"contact_status": "confirmed"}), 200)

	e.must(e.do("POST", "/api/v1/customer-returns", map[string]any{
		"customer_id": sc.mktA, "lot_id": sc.suc045, "qty": "5", "reason": "geri cagirma iadesi",
	}), 201)

	rowA = e.recallCustomerRows(recallID, sc.suc045)["Market A"]
	if rowA["qty_returned"] != "5.000" || rowA["remaining_risk_qty"] != "25.000" || rowA["contact_status"] != "confirmed" {
		t.Fatalf("iade sonrasi Market A: %v", rowA)
	}

	custs, _ := rc.JSON["customers"].([]any)
	for _, c := range custs {
		e.must(e.do("PATCH", "/api/v1/recalls/"+recallID+"/customers/"+c.(map[string]any)["id"].(string),
			map[string]any{"contact_status": "confirmed"}), 200)
	}
	e.must(e.do("POST", "/api/v1/recalls/"+recallID+"/close", nil), 200)
	e.must(e.do("POST", "/api/v1/customer-returns", map[string]any{
		"customer_id": sc.mktC, "lot_id": sc.suc045, "qty": "1", "reason": "kapanistan sonra iade",
	}), 201)
	if st := e.must(e.do("GET", "/api/v1/recalls/"+recallID, nil), 200).str("status"); st != "closed" {
		t.Fatalf("iade kapali geri cagirmayi acmamali, durum: %s", st)
	}
}

// Jüri demosu: CSV iletişim listesi doğru satır sayısı ve kolonları döndürür.
func TestRecallContactListCSV(t *testing.T) {
	e := newEnv(t)
	sc := e.buildRecallScenario()
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": sc.et1, "reason": "test"}), 201)

	csvResp := e.do("GET", "/api/v1/recalls/"+rc.str("id")+"/contact-list?format=csv", nil)
	if csvResp.Status != 200 {
		t.Fatalf("csv status 200 beklenirdi: %d %s", csvResp.Status, csvResp.Raw)
	}
	lines := strings.Split(strings.TrimRight(csvResp.Raw, "\n"), "\n")
	custs, _ := rc.JSON["customers"].([]any)
	if len(lines) != len(custs)+1 {
		t.Fatalf("csv satir sayisi %d (beklenen %d, +1 baslik)", len(lines), len(custs)+1)
	}
	if !strings.HasPrefix(lines[0], "musteri,telefon,mail,lot,sevk_miktari,iade_miktari,kalan_risk,durum") {
		t.Fatalf("csv basligi beklenmedik: %s", lines[0])
	}

	// format verilmezse JSON doner
	asJSON := e.must(e.do("GET", "/api/v1/recalls/"+rc.str("id")+"/contact-list", nil), 200)
	if _, ok := asJSON.JSON["items"]; !ok {
		t.Fatalf("format verilmeden JSON {items:[...]} beklenirdi: %s", asJSON.Raw)
	}
}

// cuttingChain: PDF Bolum 3 zinciri -- LAMM-2026-0001 (alis faturasi INV-LAMM-01) -> Z-1001 parcalama ->
// KUZU-KIYMA + DANA-2026-0007 -> P-2001 dis uretim -> SUC-2026-0001 -> satis/sevkiyat.
type cuttingChain struct {
	cf                                 cuttingFixture
	lammLot, danaLot, kiymaLot, sucLot string
	customerID                         string
}

func (e *env) buildCuttingChain() cuttingChain {
	e.t.Helper()
	cf := e.cuttingFixture()
	body := cf.lotBody("LAMM-2026-0001", "25.000", "11.5000", nil)
	body["doc_no"], body["invoice_no"] = "AF-LAMM-01", "INV-LAMM-01"
	lamm := e.must(e.do("POST", "/api/v1/lots", body), 201).str("id")

	order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
		"order_no": "Z-1001", "recipe_id": cf.recipeID, "input_lot_id": lamm, "input_weight_kg": "25",
		"allocation_method": "value", "cut_at": "2026-03-05T10:00:00Z",
	}), 201).str("id")
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+order+"/outputs", cf.outputsBody("7.5", "4.5", "2.5", "3.0", "2.0", "2.5", "3.0")), 200)
	closed := e.must(e.do("POST", "/api/v1/cutting-orders/"+order+"/close", nil), 200)
	var kiyma string
	for _, raw := range closed.JSON["outputs"].([]any) {
		if o := raw.(map[string]any); o["part_item_code"] == "CUT-Kiyma" {
			kiyma = o["output_lot_id"].(string)
		}
	}
	// Kiyma dis uretime gidebilsin: cut_part + material_category=meat (seed'deki KUZU-KIYMA gibi).
	e.must(e.do("PUT", "/api/v1/items/"+cf.partItemIDs["Kiyma"], map[string]any{
		"code": "KUZU-KIYMA", "name": "Kuzu Kiyma", "item_type": "cut_part", "base_uom": "kg", "material_category": "meat"}), 200)

	danaItem := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "ET-DANA", "name": "Dana eti", "item_type": "raw", "base_uom": "kg", "material_category": "meat"}), 201).str("id")
	danaSup := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-DANA", "name": "Dana Tedarikci", "supplier_type": "material"}), 201).str("id")
	dana := e.must(e.do("POST", "/api/v1/lots", map[string]any{
		"lot_no": "DANA-2026-0007", "item_id": danaItem, "supplier_id": danaSup, "warehouse_id": cf.warehouse,
		"received_at": "2026-03-04", "qty": "2.000", "unit_price": "12.0000", "doc_no": "AF-DANA-07", "invoice_no": "INV-DANA-07",
	}), 201).str("id")

	product := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "SUCUK-NARIN-1KG", "name": "Narin Sucuk 1 kg", "item_type": "finished", "base_uom": "adet"}), 201).str("id")
	producer := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-ZNC-PRD", "name": "Sucuk Ureticisi", "supplier_type": "external_producer"}), 201).str("id")
	extWh := e.must(e.do("POST", "/api/v1/warehouses", map[string]any{
		"code": "WH-ZNC-EXT", "name": "Uretici Deposu", "warehouse_type": "external_producer"}), 201).str("id")
	prod := e.must(e.do("POST", "/api/v1/production-orders", map[string]any{
		"order_no": "P-2001", "product_item_id": product, "producer_supplier_id": producer, "external_warehouse_id": extWh,
		"planned_qty": "4", "service_unit_price": "1.0000"}), 201).str("id")
	e.must(e.do("POST", "/api/v1/production-orders/"+prod+"/send-materials", map[string]any{
		"lines": []map[string]any{{"lot_id": kiyma, "qty": "2.500"}, {"lot_id": dana, "qty": "2.000"}}}), 200)
	suc := e.must(e.do("POST", "/api/v1/production-orders/"+prod+"/receive", map[string]any{
		"received_qty": "4", "output_lot_no": "SUC-2026-0001"}), 200).str("output_lot_id")

	cust := e.customer("MKT-ZNC", "Zincir Market")
	e.must(e.do("POST", "/api/v1/sales-orders", map[string]any{
		"customer_id": cust, "warehouse_id": cf.warehouse, "sold_at": "2026-03-10T09:00:00Z",
		"lines": []map[string]any{{"item_id": product, "lot_id": suc, "qty": "1", "unit_price": "24.9000"}},
	}), 201)
	return cuttingChain{cf: cf, lammLot: lamm, danaLot: dana, kiymaLot: kiyma, sucLot: suc, customerID: cust}
}

func TestFaz3TraceChainInvoiceStockAndShipments(t *testing.T) {
	e := newEnv(t)
	ch := e.buildCuttingChain()

	// Geri izleme: SUC-2026-0001'den iki alis lotuna, fatura/belge no ve emir no ile.
	back := e.must(e.do("GET", "/api/v1/lots/"+ch.sucLot+"/trace-backward", nil), 200)
	found := map[string]map[string]any{}
	for _, raw := range back.JSON["nodes"].([]any) {
		n := raw.(map[string]any)
		found[n["lot_no"].(string)] = n
	}
	for lotNo, w := range map[string][3]string{
		"LAMM-2026-0001": {"INV-LAMM-01", "AF-LAMM-01", "Z-1001"},
		"DANA-2026-0007": {"INV-DANA-07", "AF-DANA-07", "P-2001"},
	} {
		n := found[lotNo]
		if n == nil || n["purchase_invoice_no"] != w[0] || n["purchase_doc_no"] != w[1] || n["order_no"] != w[2] {
			t.Fatalf("geri izleme %s: beklenen %v: %s", lotNo, w, back.Raw)
		}
	}
	var kiymaNo string
	for no, n := range found {
		if n["lot_id"] == ch.kiymaLot {
			kiymaNo = no
			if n["purchase_invoice_no"] != nil || n["order_no"] != "P-2001" {
				t.Fatalf("kiyma (parcalama ciktisi) faturasiz, P-2001'e bagli olmali: %v", n)
			}
		}
	}
	if kiymaNo == "" {
		t.Fatalf("kiyma lotu geri izlemede yok: %s", back.Raw)
	}

	// Ileri izleme: LAMM'dan SUC'a; kalan stok + irsaliye no.
	fwd := e.must(e.do("GET", "/api/v1/lots/"+ch.lammLot+"/trace-forward", nil), 200)
	var shipmentNo string
	for _, raw := range fwd.JSON["nodes"].([]any) {
		n := raw.(map[string]any)
		if n["lot_id"] != ch.sucLot {
			continue
		}
		sh, _ := n["shipments"].([]any)
		if n["qty_on_hand_total"] != "3.000" || len(sh) != 1 {
			t.Fatalf("ileri izleme SUC: 3 adet kalan ve 1 sevkiyat beklenirdi: %v", n)
		}
		s := sh[0].(map[string]any)
		if s["customer_id"] != ch.customerID || s["qty"] != "1.000" {
			t.Fatalf("sevkiyat satiri: %v", s)
		}
		shipmentNo = s["shipment_no"].(string)
	}
	if shipmentNo == "" {
		t.Fatalf("ileri izlemede SUC-2026-0001 yok: %s", fwd.Raw)
	}

	// Geri cagirma ekrani: ayni kalan stok ve ayni irsaliye no.
	rc := e.must(e.do("POST", "/api/v1/recalls", map[string]any{"root_lot_id": ch.lammLot, "reason": "zincir testi"}), 201)
	det := e.must(e.do("GET", "/api/v1/recalls/"+rc.str("id"), nil), 200)
	lots := map[string]map[string]any{}
	for _, raw := range det.JSON["affected_lots"].([]any) {
		l := raw.(map[string]any)
		lots[l["lot_id"].(string)] = l
	}
	if s := lots[ch.sucLot]; s == nil || s["qty_on_hand"] != "3.000" || s["uom"] != "adet" {
		t.Fatalf("recall sucuk lotu kalan stok 3 adet olmali: %s", det.Raw)
	}
	if k := lots[ch.kiymaLot]; k == nil || k["qty_on_hand"] != "0.000" || k["uom"] != "kg" {
		t.Fatalf("recall kiyma lotu tamami sevk edildi, 0 kg: %s", det.Raw)
	}
	if lots[ch.danaLot] != nil {
		t.Fatalf("DANA lotu LAMM geri cagirmasindan etkilenmemeli: %s", det.Raw)
	}
	custs := det.JSON["customers"].([]any)
	if len(custs) != 1 {
		t.Fatalf("1 musteri beklenirdi: %s", det.Raw)
	}
	nos, _ := custs[0].(map[string]any)["shipment_nos"].([]any)
	if len(nos) != 1 || nos[0] != shipmentNo {
		t.Fatalf("recall irsaliye no %q olmali: %v", shipmentNo, custs[0])
	}
}
