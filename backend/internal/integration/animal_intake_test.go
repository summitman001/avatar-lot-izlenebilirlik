// Hayvan giris fisi (canli/kesilmis alim) ve parcalama tahmini entegrasyon testleri
// (docs/hayvan-girisi-gorev-dosyasi.md, Bolum 7.1 madde 9).
package integration

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
	apihttp "github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/http"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/mlclient"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/repo"
)

// newEnvIntakeML: Bolum 4.5 stub davranisini uygulayan sahte ML sunucusu kurar ve son /predict/intake
// istegini donduren bir fonksiyon verir (ornegin sicak karkasta soguk esdegerinin gittigini dogrulamak icin).
func newEnvIntakeML(t *testing.T) (*env, func() *mlclient.IntakePredictionInput) {
	t.Helper()
	var mu sync.Mutex
	var last *mlclient.IntakePredictionInput

	baseRatio := map[string]decimal.Decimal{
		"but":     decimal.RequireFromString("0.31"),
		"kol":     decimal.RequireFromString("0.17"),
		"sirt":    decimal.RequireFromString("0.105"),
		"kaburga": decimal.RequireFromString("0.12"),
		"gerdan":  decimal.RequireFromString("0.085"),
		"kiyma":   decimal.RequireFromString("0.10"),
		"fire":    decimal.RequireFromString("0.11"),
	}
	f094 := decimal.RequireFromString("0.94")
	f106 := decimal.RequireFromString("1.06")

	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/predict/intake":
			var in mlclient.IntakePredictionInput
			if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			cp := in
			mu.Lock()
			last = &cp
			mu.Unlock()

			unknown := []string{}
			if in.Sex == nil {
				unknown = append(unknown, "sex")
			}
			if in.AgeClass == nil {
				unknown = append(unknown, "age_class")
			}
			if in.FatClass == nil {
				unknown = append(unknown, "fat_class")
			}

			var cLow, cMid, cHigh decimal.Decimal
			var source string
			var dressing *mlclient.IntakeRange

			if in.Mode == domain.IntakeModeCarcass {
				c := domain.Round3(decimal.RequireFromString(*in.CarcassWeightKg))
				cLow, cMid, cHigh = c, c, c
				source = "given"
			} else {
				live := decimal.RequireFromString(*in.LiveWeightKg)
				rLow := decimal.RequireFromString("0.46")
				rMid := decimal.RequireFromString("0.48")
				rHigh := decimal.RequireFromString("0.50")
				cLow = domain.Round3(live.Mul(rLow))
				cMid = domain.Round3(live.Mul(rMid))
				cHigh = domain.Round3(live.Mul(rHigh))
				source = "predicted"
				dressing = &mlclient.IntakeRange{
					Low:  rLow.StringFixed(domain.AmountScale),
					Mid:  rMid.StringFixed(domain.AmountScale),
					High: rHigh.StringFixed(domain.AmountScale),
				}
			}

			partsMid := make([]decimal.Decimal, len(domain.IntakeParts))
			partsLow := make([]decimal.Decimal, len(domain.IntakeParts))
			partsHigh := make([]decimal.Decimal, len(domain.IntakeParts))
			sumMid := decimal.Zero
			for i, key := range domain.IntakeParts {
				ratio := baseRatio[key]
				mid := domain.Round3(ratio.Mul(cMid))
				var low, high decimal.Decimal
				if in.Mode == domain.IntakeModeCarcass {
					low = domain.Round3(mid.Mul(f094))
					high = domain.Round3(mid.Mul(f106))
				} else {
					low = domain.Round3(ratio.Mul(cLow).Mul(f094))
					high = domain.Round3(ratio.Mul(cHigh).Mul(f106))
				}
				partsLow[i], partsMid[i], partsHigh[i] = low, mid, high
				sumMid = sumMid.Add(mid)
			}
			partsMid[0] = partsMid[0].Add(cMid.Sub(sumMid))

			parts := make([]mlclient.IntakePartRange, len(domain.IntakeParts))
			for i, key := range domain.IntakeParts {
				parts[i] = mlclient.IntakePartRange{
					Part: key,
					IntakeRange: mlclient.IntakeRange{
						Low:  partsLow[i].StringFixed(domain.QtyScale),
						Mid:  partsMid[i].StringFixed(domain.QtyScale),
						High: partsHigh[i].StringFixed(domain.QtyScale),
					},
				}
			}

			_ = json.NewEncoder(w).Encode(mlclient.IntakePrediction{
				Model: mlclient.IntakeModelInfo{
					Name: "intake_stub", Version: "0.1.0", Coverage: "0.80", Synthetic: true,
				},
				Carcass: mlclient.IntakeCarcass{
					IntakeRange: mlclient.IntakeRange{
						Low:  cLow.StringFixed(domain.QtyScale),
						Mid:  cMid.StringFixed(domain.QtyScale),
						High: cHigh.StringFixed(domain.QtyScale),
					},
					Source: source,
				},
				DressingRatio: dressing,
				Parts:         parts,
				UnknownFields: unknown,
				SupplierHistoryUsed: map[string]int{
					"cutting":  len(in.SupplierCuttingHistory),
					"dressing": len(in.SupplierDressingHistory),
				},
				Warnings: []string{"Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."},
			})
		case "/detect/anomaly":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			refID, _ := body["reference_id"].(string)
			_ = json.NewEncoder(w).Encode(mlclient.DetectAnomalyOutput{
				ReferenceID: refID,
				Findings:    []mlclient.AnomalyFinding{},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(mock.Close)

	reset(t)
	store := repo.New(testDB).SetMLClient(mlclient.New(mock.URL))
	h := apihttp.NewRouter(apihttp.Deps{DB: testDB, Store: store, CORSOrigins: []string{"*"}})
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	lastReq := func() *mlclient.IntakePredictionInput {
		mu.Lock()
		defer mu.Unlock()
		if last == nil {
			return nil
		}
		cp := *last
		return &cp
	}
	return &env{t: t, srv: srv}, lastReq
}

type intakeFixture struct {
	fixture
	recipeID    string
	partItemIDs map[string]string
}

// intakeFixture: KUZU-BUTUN + KUZU-BUT..KUZU-FIRE urunleri + lamb parcalama recetesi kurar
// (partMLKey "KUZU-" onekini soyarak ML anahtarlarini esler).
func (e *env) intakeFixture() intakeFixture {
	e.t.Helper()
	f := e.fixture()

	defs := []struct {
		code, name, cutType, itemType, ratio, price string
		isWaste                                     bool
	}{
		{"KUZU-BUT", "Kuzu But", "but", "cut_part", "0.3100", "16.0000", false},
		{"KUZU-KOL", "Kuzu Kol", "kol", "cut_part", "0.1700", "15.0000", false},
		{"KUZU-SIRT", "Kuzu Sırt", "sirt", "cut_part", "0.1050", "18.0000", false},
		{"KUZU-KABURGA", "Kuzu Kaburga", "kaburga", "cut_part", "0.1200", "12.0000", false},
		{"KUZU-GERDAN", "Kuzu Gerdan", "gerdan", "cut_part", "0.0850", "10.0000", false},
		{"KUZU-KIYMA", "Kuzu Kıyma", "kiyma", "cut_part", "0.1000", "11.0000", false},
		{"KUZU-FIRE", "Kuzu Fire", "fire", "waste", "0.1100", "0.0000", true},
	}
	lines := make([]map[string]any, len(defs))
	partIDs := make(map[string]string, len(defs))
	for i, d := range defs {
		body := map[string]any{
			"code": d.code, "name": d.name, "item_type": d.itemType, "cut_type": d.cutType, "base_uom": "kg",
		}
		if !d.isWaste {
			body["default_sale_price"] = d.price
		}
		it := e.must(e.do("POST", "/api/v1/items", body), 201)
		partIDs[d.cutType] = it.str("id")
		lines[i] = map[string]any{
			"part_item_id": it.str("id"), "expected_ratio": d.ratio,
			"reference_sale_price": d.price, "is_waste": d.isWaste, "is_by_product": false,
		}
	}
	recipe := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-LAMB-INTAKE", "name": "Kuzu Parçalama", "animal_type": "lamb", "lines": lines,
	}), 201)
	return intakeFixture{fixture: f, recipeID: recipe.str("id"), partItemIDs: partIDs}
}

// 1) Kesilmis fis: olustur -> forecast (7 parca, 287.50, effective 11.5000, ciro 300.58/319.75/338.95)
// -> receive -> alis fisi ve KZ-<yil>- lotu (unit_cost 11.5000, initial_qty 25.000, origin purchase) -> PATCH kurallari.
func TestAnimalIntakeCarcassFlow(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()
	yearPrefix := fmt.Sprintf("-%d-", time.Now().UTC().Year())

	created := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "invoice_no": "HY-F-0105",
		"weighed_at": "2026-12-09T08:30:00Z", "carcass_weight_kg": "25.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "11.5000", "age_class": "young",
	}), 201)
	id := created.str("id")
	if !strings.HasPrefix(created.str("intake_no"), "HG"+yearPrefix) {
		t.Fatalf("intake_no HG%s ile baslamali: %s", yearPrefix, created.Raw)
	}
	if created.str("status") != "draft" || created.str("total_price") != "287.50" || created.str("total_cost") != "287.50" {
		t.Fatalf("olusturma yaniti beklenmeyen: %s", created.Raw)
	}

	fc := e.must(e.do("GET", "/api/v1/animal-intakes/"+id+"/forecast", nil), 200)
	if fc.str("inputs", "weight_basis") != "carcass_given" || fc.str("carcass", "source") != "given" {
		t.Fatalf("forecast inputs/carcass beklenmeyen: %s", fc.Raw)
	}
	unknown, _ := fc.JSON["unknown_fields"].([]any)
	if !reflect.DeepEqual(unknown, []any{"sex", "fat_class"}) {
		t.Fatalf("unknown_fields [sex, fat_class] beklenirdi: %v", unknown)
	}
	parts, _ := fc.JSON["parts"].([]any)
	if len(parts) != 7 {
		t.Fatalf("7 parca beklenirdi: %d", len(parts))
	}
	for i, want := range domain.IntakeParts {
		pm := parts[i].(map[string]any)
		if pm["part"] != want {
			t.Fatalf("parca sirasi [%d] = %v, beklenen %s", i, pm["part"], want)
		}
	}
	if parts[0].(map[string]any)["region"] != "but" || parts[5].(map[string]any)["region"] != nil || parts[6].(map[string]any)["region"] != nil {
		t.Fatalf("region eslemesi hatali: but=%v kiyma=%v fire=%v",
			parts[0].(map[string]any)["region"], parts[5].(map[string]any)["region"], parts[6].(map[string]any)["region"])
	}
	if fc.str("totals", "total_cost") != "287.50" ||
		fc.str("totals", "effective_cost_per_kg", "mid") != "11.5000" ||
		fc.str("totals", "revenue", "low") != "300.58" ||
		fc.str("totals", "revenue", "mid") != "319.75" ||
		fc.str("totals", "revenue", "high") != "338.95" ||
		fc.str("totals", "profit", "low") != "13.08" ||
		fc.str("totals", "profit", "mid") != "32.25" ||
		fc.str("totals", "profit", "high") != "51.45" ||
		fc.str("totals", "margin_pct_mid") != "10.09" {
		t.Fatalf("forecast totals beklenmeyen: %s", fc.Raw)
	}

	received := e.must(e.do("POST", "/api/v1/animal-intakes/"+id+"/receive", map[string]any{
		"warehouse_id": fx.warehouse,
	}), 200)
	if received.str("status") != "received" || !strings.HasPrefix(received.str("lot_no"), "KZ"+yearPrefix) || received.str("purchase_receipt_id") == "" {
		t.Fatalf("receive sonrasi lot/fis beklenirdi: %s", received.Raw)
	}

	lot := e.must(e.do("GET", "/api/v1/lots/"+received.str("lot_id"), nil), 200)
	if lot.str("unit_cost") != "11.5000" || lot.str("initial_qty") != "25.000" || lot.str("origin_type") != "purchase" {
		t.Fatalf("lot alanlari beklenmeyen: %s", lot.Raw)
	}
	e.must(e.do("GET", "/api/v1/purchase-receipts/"+received.str("purchase_receipt_id"), nil), 200)

	// Lot olustuktan sonra yalniz gozlemler ve not PATCH ile degisir; diger alanlar 409, bilinmeyen 400.
	patched := e.must(e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{
		"sex": "female", "note": "saglam karkas",
	}), 200)
	if patched.str("sex") != "female" || patched.str("note") != "saglam karkas" {
		t.Fatalf("PATCH gozlem/not guncellenmedi: %s", patched.Raw)
	}
	if bad := e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{"transport_cost": "10.00"}); bad.Status != 409 {
		t.Fatalf("lotu olusmus fiste transport_cost PATCH 409 olmali: %d %s", bad.Status, bad.Raw)
	}
	if bad := e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{"bogus": "x"}); bad.Status != 400 {
		t.Fatalf("bilinmeyen alan 400 olmali: %d %s", bad.Status, bad.Raw)
	}

	list := e.must(e.do("GET", "/api/v1/animal-intakes?mode=carcass&status=received", nil), 200)
	if items, _ := list.JSON["items"].([]any); len(items) != 1 {
		t.Fatalf("filtreli listede 1 fis beklenirdi: %s", list.Raw)
	}
}

// 2) Canli fis: 50 kg, 5.80, kesimhane 15.00 -> total 305.00 -> forecast (live, dressing_ratio dolu)
// -> receive (lot yok) -> slaughter (24.000, cold) -> lot unit_cost 12.7083, durum slaughtered ->
// kesim sonrasi forecast (carcass_measured, dressing_ratio null).
func TestAnimalIntakeLiveFlow(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()

	created := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "live", "species": "lamb", "supplier_id": fx.supplier, "invoice_no": "HY-F-0106",
		"weighed_at": "2026-12-09T07:10:00Z", "live_weight_kg": "50.000",
		"price_basis": "per_kg", "unit_price": "5.8000", "slaughter_cost": "15.00",
		"sex": "male", "age_class": "young",
	}), 201)
	id := created.str("id")
	if created.str("total_price") != "290.00" || created.str("total_cost") != "305.00" {
		t.Fatalf("canli fis toplamlari 290.00 / 305.00 olmali: %s", created.Raw)
	}

	fc := e.must(e.do("GET", "/api/v1/animal-intakes/"+id+"/forecast", nil), 200)
	if fc.str("inputs", "weight_basis") != "live" ||
		fc.str("carcass", "source") != "predicted" ||
		fc.str("carcass", "mid") != "24.000" ||
		fc.str("dressing_ratio", "low") != "0.4600" ||
		fc.str("dressing_ratio", "mid") != "0.4800" ||
		fc.str("dressing_ratio", "high") != "0.5000" ||
		fc.str("totals", "effective_cost_per_kg", "mid") != "12.7083" {
		t.Fatalf("canli forecast beklenmeyen: %s", fc.Raw)
	}

	received := e.must(e.do("POST", "/api/v1/animal-intakes/"+id+"/receive", map[string]any{}), 200)
	if received.str("status") != "received" || received.JSON["lot_id"] != nil {
		t.Fatalf("canli receive lot olusturmamali: %s", received.Raw)
	}

	// Canli + received: gozlemler/maliyetler degisebilir, canli agirlik degisemez.
	e.must(e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{"fat_class": "medium"}), 200)
	if bad := e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{"live_weight_kg": "51.000"}); bad.Status != 409 {
		t.Fatalf("teslimden sonra live_weight_kg PATCH 409 olmali: %d %s", bad.Status, bad.Raw)
	}

	slaughtered := e.must(e.do("POST", "/api/v1/animal-intakes/"+id+"/slaughter", map[string]any{
		"carcass_weight_kg": "24.000", "carcass_state": "cold",
		"slaughtered_at": "2026-12-09T11:00:00Z", "warehouse_id": fx.warehouse,
	}), 200)
	if slaughtered.str("status") != "slaughtered" || slaughtered.str("lot_id") == "" {
		t.Fatalf("slaughter sonrasi durum/lot hatali: %s", slaughtered.Raw)
	}
	lot := e.must(e.do("GET", "/api/v1/lots/"+slaughtered.str("lot_id"), nil), 200)
	if lot.str("unit_cost") != "12.7083" || lot.str("initial_qty") != "24.000" || lot.str("origin_type") != "purchase" {
		t.Fatalf("canli kesim lotu beklenmeyen: %s", lot.Raw)
	}

	after := e.must(e.do("GET", "/api/v1/animal-intakes/"+id+"/forecast", nil), 200)
	if after.str("inputs", "weight_basis") != "carcass_measured" ||
		after.str("carcass", "source") != "measured" ||
		after.JSON["dressing_ratio"] != nil {
		t.Fatalf("kesim sonrasi forecast measured/dressing=null olmali: %s", after.Raw)
	}
}

// 3) Durum gecis hatalari (409).
func TestAnimalIntakeStatusErrors(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()

	carcass := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T08:30:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
	}), 201)
	cid := carcass.str("id")

	// Taslakta parcalama emri 409; kesilmiste slaughter 409.
	if r := e.do("POST", "/api/v1/animal-intakes/"+cid+"/cutting-order", map[string]any{}); r.Status != 409 {
		t.Errorf("taslakta cutting-order 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
	if r := e.do("POST", "/api/v1/animal-intakes/"+cid+"/slaughter", map[string]any{
		"carcass_weight_kg": "24.000", "carcass_state": "cold", "slaughtered_at": "2026-12-09T10:00:00Z", "warehouse_id": fx.warehouse,
	}); r.Status != 409 {
		t.Errorf("kesilmiste slaughter 409 beklenirdi: %d %s", r.Status, r.Raw)
	}

	e.must(e.do("POST", "/api/v1/animal-intakes/"+cid+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	if r := e.do("POST", "/api/v1/animal-intakes/"+cid+"/receive", map[string]any{"warehouse_id": fx.warehouse}); r.Status != 409 {
		t.Errorf("received fiste tekrar receive 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
	if r := e.do("POST", "/api/v1/animal-intakes/"+cid+"/cancel", map[string]any{}); r.Status != 409 {
		t.Errorf("lotu olusmus fiste cancel 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
	co := e.must(e.do("POST", "/api/v1/animal-intakes/"+cid+"/cutting-order", map[string]any{}), 201)
	dupCO := e.do("POST", "/api/v1/animal-intakes/"+cid+"/cutting-order", map[string]any{})
	if dupCO.Status != 409 || !strings.Contains(dupCO.str("error", "message"), co.str("order_no")) {
		t.Errorf("ikinci cutting-order 409 ve mevcut emir no icermeli: %d %s", dupCO.Status, dupCO.Raw)
	}

	// Canli fis: taslakta slaughter 409; teslim alindiktan sonra (lotsuz) cancel 200; iptalde forecast 409.
	live := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "live", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T07:10:00Z",
		"live_weight_kg": "50.000", "price_basis": "per_kg", "unit_price": "5.8000",
	}), 201)
	lid := live.str("id")
	if r := e.do("POST", "/api/v1/animal-intakes/"+lid+"/slaughter", map[string]any{
		"carcass_weight_kg": "24.000", "carcass_state": "cold", "slaughtered_at": "2026-12-09T10:00:00Z", "warehouse_id": fx.warehouse,
	}); r.Status != 409 {
		t.Errorf("canli taslakta slaughter 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
	e.must(e.do("POST", "/api/v1/animal-intakes/"+lid+"/receive", map[string]any{}), 200)
	cancelled := e.must(e.do("POST", "/api/v1/animal-intakes/"+lid+"/cancel", map[string]any{}), 200)
	if cancelled.str("status") != "cancelled" {
		t.Fatalf("iptal durumu cancelled olmali: %s", cancelled.Raw)
	}
	if r := e.do("GET", "/api/v1/animal-intakes/"+lid+"/forecast", nil); r.Status != 409 {
		t.Errorf("iptal fiste forecast 409 beklenirdi: %d %s", r.Status, r.Raw)
	}
}

// 4) Dogrulama hatalari (422) ve urun cut_type gidis-donus + sync pull.
func TestAnimalIntakeValidationAndCutType(t *testing.T) {
	e, _ := newEnvIntakeML(t)
	fx := e.intakeFixture()

	if r := e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "live", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T07:10:00Z",
		"live_weight_kg": "50.000", "carcass_weight_kg": "24.000",
		"price_basis": "per_kg", "unit_price": "5.8000",
	}); r.Status != 422 {
		t.Errorf("canlida carcass_weight_kg 422 olmali: %d %s", r.Status, r.Raw)
	}

	matSup := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{
		"code": "SUP-MAT", "name": "Baharat A.S.", "supplier_type": "material",
	}), 201)
	if r := e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": matSup.str("id"), "weighed_at": "2026-12-09T08:30:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
	}); r.Status != 422 {
		t.Errorf("livestock olmayan tedarikci 422 olmali: %d %s", r.Status, r.Raw)
	}

	if r := e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T08:30:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
		"slaughter_cost": "15.00",
	}); r.Status != 422 {
		t.Errorf("kesilmiste slaughter_cost 422 olmali: %d %s", r.Status, r.Raw)
	}

	// Urun cut_type dogrulamasi + GET + sync/pull payload.
	if bad := e.do("POST", "/api/v1/items", map[string]any{
		"code": "BAD-CUT", "name": "Gecersiz", "item_type": "cut_part", "cut_type": "pirzola", "base_uom": "kg",
	}); bad.Status != 422 {
		t.Errorf("gecersiz cut_type 422 olmali: %d %s", bad.Status, bad.Raw)
	}

	butItem := e.must(e.do("GET", "/api/v1/items/"+fx.partItemIDs["but"], nil), 200)
	if butItem.str("cut_type") != "but" {
		t.Fatalf("GET item cut_type 'but' olmali: %s", butItem.Raw)
	}
	pull := e.must(e.do("GET", "/api/v1/sync/pull?since_seq=0", nil), 200)
	changes, _ := pull.JSON["changes"].([]any)
	var sawCutType bool
	for _, raw := range changes {
		c := raw.(map[string]any)
		if c["entity"] == "item" && c["entity_id"] == fx.partItemIDs["but"] {
			if c["payload"].(map[string]any)["cut_type"] == "but" {
				sawCutType = true
			}
		}
	}
	if !sawCutType {
		t.Fatalf("sync/pull item payload'unda cut_type='but' bulunamadi: %s", pull.Raw)
	}
}

// 5) Sicak karkas: 25.000 hot -> forecast inputs.carcass_weight_cold_kg = 24.500 ve ML'e 24.500 gider.
func TestAnimalIntakeHotCarcassColdEquivalent(t *testing.T) {
	e, lastReq := newEnvIntakeML(t)
	fx := e.intakeFixture()

	created := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T08:30:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "hot", "price_basis": "per_kg", "unit_price": "11.5000",
	}), 201)

	fc := e.must(e.do("GET", "/api/v1/animal-intakes/"+created.str("id")+"/forecast", nil), 200)
	if fc.str("inputs", "carcass_weight_cold_kg") != "24.500" || fc.str("carcass", "mid") != "24.500" {
		t.Fatalf("sicak karkasta soguk esdegeri 24.500 olmali: %s", fc.Raw)
	}
	req := lastReq()
	if req == nil || req.CarcassWeightKg == nil || *req.CarcassWeightKg != "24.500" {
		t.Fatalf("ML'e giden karkas 24.500 olmali: %+v", req)
	}
}

// 6) Tedarikci gecmisi: kapanan parcalama emri + kesilen canli fis -> sonraki tahmin isteginde
// supplier_history.cutting = 1, supplier_history.dressing = 1 ve ML'e giden gecmisler dogru.
func TestAnimalIntakeSupplierHistory(t *testing.T) {
	e, lastReq := newEnvIntakeML(t)
	fx := e.intakeFixture()

	// Ilk kesilmis fis -> receive -> cutting-order -> fiili agirliklar -> close.
	first := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-08T08:00:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
	}), 201)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+first.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	co := e.must(e.do("POST", "/api/v1/animal-intakes/"+first.str("id")+"/cutting-order", map[string]any{}), 201)
	coID := co.str("id")

	weights := map[string]string{
		"but": "7.600", "kol": "4.300", "sirt": "2.600", "kaburga": "3.000",
		"gerdan": "2.100", "kiyma": "2.500", "fire": "2.900",
	}
	outputs := make([]map[string]any, 0, len(weights))
	for k, w := range weights {
		outputs = append(outputs, map[string]any{"part_item_id": fx.partItemIDs[k], "actual_weight_kg": w})
	}
	e.must(e.do("PUT", "/api/v1/cutting-orders/"+coID+"/outputs", map[string]any{"outputs": outputs}), 200)
	e.must(e.do("POST", "/api/v1/cutting-orders/"+coID+"/close", nil), 200)

	// Bir canli fis -> receive -> slaughter (sicak 24.000 -> soguk esdegeri 23.520).
	live := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "live", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-08T10:00:00Z",
		"live_weight_kg": "50.000", "price_basis": "per_kg", "unit_price": "5.8000",
	}), 201)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+live.str("id")+"/receive", map[string]any{}), 200)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+live.str("id")+"/slaughter", map[string]any{
		"carcass_weight_kg": "24.000", "carcass_state": "hot",
		"slaughtered_at": "2026-12-08T14:00:00Z", "warehouse_id": fx.warehouse,
	}), 200)

	// Ikinci fis: forecast hem cutting=1 hem dressing=1 gecmisini gondermeli.
	second := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T09:00:00Z",
		"carcass_weight_kg": "22.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "12.0000",
	}), 201)
	fc := e.must(e.do("GET", "/api/v1/animal-intakes/"+second.str("id")+"/forecast", nil), 200)
	hist, _ := fc.JSON["supplier_history"].(map[string]any)
	if hist["cutting"] != float64(1) || hist["dressing"] != float64(1) {
		t.Fatalf("supplier_history cutting=1, dressing=1 olmali: %s", fc.Raw)
	}
	req := lastReq()
	if req == nil || len(req.SupplierCuttingHistory) != 1 || len(req.SupplierDressingHistory) != 1 {
		t.Fatalf("ML isteginde gecmisler eksik: %+v", req)
	}
	if req.SupplierCuttingHistory[0].CarcassKg != "25.000" || req.SupplierCuttingHistory[0].Parts["but"] != "7.600" {
		t.Fatalf("cutting gecmis degeri hatali: %+v", req.SupplierCuttingHistory[0])
	}
	if req.SupplierDressingHistory[0].LiveKg != "50.000" || req.SupplierDressingHistory[0].CarcassKg != "23.520" {
		t.Fatalf("dressing gecmis degeri hatali (soguk esdegeri 23.520 olmali): %+v", req.SupplierDressingHistory[0])
	}
}

// 7) ML kapali (istemci nil): forecast 503 unavailable, CRUD ve receive calismaya devam eder.
func TestAnimalIntakeMLDisabled(t *testing.T) {
	e := newEnv(t)
	fx := e.fixture()

	created := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T08:30:00Z",
		"carcass_weight_kg": "25.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "11.5000",
	}), 201)
	id := created.str("id")

	fc := e.do("GET", "/api/v1/animal-intakes/"+id+"/forecast", nil)
	if fc.Status != 503 || fc.str("error", "code") != "unavailable" || fc.str("error", "message") != "Tahmin servisi şu an kullanılamıyor" {
		t.Fatalf("ML kapaliyken 503 unavailable beklenirdi: %d %s", fc.Status, fc.Raw)
	}

	e.must(e.do("PATCH", "/api/v1/animal-intakes/"+id, map[string]any{"note": "ML kapali"}), 200)
	received := e.must(e.do("POST", "/api/v1/animal-intakes/"+id+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	if received.str("status") != "received" || received.str("lot_id") == "" {
		t.Fatalf("ML kapaliyken receive calismali: %s", received.Raw)
	}
}
