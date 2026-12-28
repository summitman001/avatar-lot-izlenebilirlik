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

	lambBaseRatio := map[string]decimal.Decimal{
		"but":     decimal.RequireFromString("0.31"),
		"kol":     decimal.RequireFromString("0.17"),
		"sirt":    decimal.RequireFromString("0.105"),
		"kaburga": decimal.RequireFromString("0.12"),
		"gerdan":  decimal.RequireFromString("0.085"),
		"kiyma":   decimal.RequireFromString("0.10"),
		"fire":    decimal.RequireFromString("0.11"),
	}
	beefBoneInRatio := map[string]decimal.Decimal{
		"bonfile":    decimal.RequireFromString("0.0417"),
		"antrikot":   decimal.RequireFromString("0.0833"),
		"roastbeef":  decimal.RequireFromString("0.0833"),
		"but":        decimal.RequireFromString("0.1250"),
		"dos":        decimal.RequireFromString("0.1250"),
		"kaburga":    decimal.RequireFromString("0.0833"),
		"onkol":      decimal.RequireFromString("0.0833"),
		"boyun":      decimal.RequireFromString("0.1250"),
		"kiymalik":   decimal.RequireFromString("0.0833"),
		"kemik_fire": decimal.RequireFromString("0.1667"),
	}
	beefBonelessRatio := map[string]decimal.Decimal{
		"bonfile":    decimal.RequireFromString("0.0500"),
		"antrikot":   decimal.RequireFromString("0.1000"),
		"roastbeef":  decimal.RequireFromString("0.1000"),
		"but":        decimal.RequireFromString("0.1500"),
		"dos":        decimal.RequireFromString("0.1500"),
		"kaburga":    decimal.RequireFromString("0.1000"),
		"onkol":      decimal.RequireFromString("0.1000"),
		"boyun":      decimal.RequireFromString("0.1500"),
		"kiymalik":   decimal.RequireFromString("0.1000"),
		"kemik_fire": decimal.RequireFromString("0.0000"),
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

			partKeys := domain.IntakePartsFor(in.Species)
			baseRatio := lambBaseRatio
			if in.Species == domain.SpeciesBeef {
				if in.CarcassKind != nil && *in.CarcassKind == domain.CarcassKindBoneless {
					baseRatio = beefBonelessRatio
				} else {
					baseRatio = beefBoneInRatio
				}
			}
			partsMid := make([]decimal.Decimal, len(partKeys))
			partsLow := make([]decimal.Decimal, len(partKeys))
			partsHigh := make([]decimal.Decimal, len(partKeys))
			sumMid := decimal.Zero
			for i, key := range partKeys {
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

			parts := make([]mlclient.IntakePartRange, len(partKeys))
			for i, key := range partKeys {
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
			body["material_category"] = "meat"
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

type beefFixture struct {
	boneInRecipeID   string
	bonelessRecipeID string
	boneInItemID     string
	bonelessItemID   string
	partItemIDs      map[string]string
}

func (e *env) beefIntakeFixture() beefFixture {
	e.t.Helper()
	boneIn := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "TOSUN-KEMIKLI", "name": "Tüm Tosun (Kemikli)", "item_type": "raw", "base_uom": "kg",
	}), 201).str("id")
	boneless := e.must(e.do("POST", "/api/v1/items", map[string]any{
		"code": "TOSUN-KEMIKSIZ", "name": "Tüm Tosun (Kemiksiz)", "item_type": "raw", "base_uom": "kg",
	}), 201).str("id")

	defs := []struct {
		key, code, name, price, boneInRatio, bonelessRatio string
		isWaste                                            bool
	}{
		{"bonfile", "DANA-BONFILE", "Dana Bonfile", "18.0000", "0.0417", "0.0500", false},
		{"antrikot", "DANA-ANTRIKOT", "Dana Antrikot", "11.0000", "0.0833", "0.1000", false},
		{"roastbeef", "DANA-ROASTBEEF", "Dana Roastbeef", "11.0000", "0.0833", "0.1000", false},
		{"but", "DANA-BUT", "Dana But", "9.0000", "0.1250", "0.1500", false},
		{"dos", "DANA-DOS", "Dana Döş", "8.0000", "0.1250", "0.1500", false},
		{"kaburga", "DANA-KABURGA", "Dana Kaburga", "6.0000", "0.0833", "0.1000", false},
		{"onkol", "DANA-ONKOL", "Dana Ön Kol", "7.0000", "0.0833", "0.1000", false},
		{"boyun", "DANA-BOYUN", "Dana Boyun", "7.0000", "0.1250", "0.1500", false},
		{"kiymalik", "DANA-KIYMALIK", "Dana Kıymalık", "5.0000", "0.0833", "0.1000", false},
		{"kemik_fire", "DANA-KEMIK-FIRE", "Dana Kemik / Fire", "0.0000", "0.1667", "0.0000", true},
	}
	partIDs := make(map[string]string, len(defs))
	boneInLines := make([]map[string]any, 0, len(defs))
	bonelessLines := make([]map[string]any, 0, len(defs)-1)
	for _, d := range defs {
		itemType := "cut_part"
		body := map[string]any{"code": d.code, "name": d.name, "base_uom": "kg"}
		if d.isWaste {
			itemType = "waste"
		} else {
			body["material_category"] = "meat"
			body["default_sale_price"] = d.price
		}
		body["item_type"] = itemType
		id := e.must(e.do("POST", "/api/v1/items", body), 201).str("id")
		partIDs[d.key] = id
		boneInLines = append(boneInLines, map[string]any{
			"part_item_id": id, "expected_ratio": d.boneInRatio, "reference_sale_price": d.price,
			"is_waste": d.isWaste, "is_by_product": false,
		})
		if !d.isWaste {
			bonelessLines = append(bonelessLines, map[string]any{
				"part_item_id": id, "expected_ratio": d.bonelessRatio, "reference_sale_price": d.price,
				"is_waste": false, "is_by_product": false,
			})
		}
	}
	rBoneIn := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-TOSUN-KEMIKLI", "name": "Tüm tosun parçalama (kemikli)", "animal_type": "beef_bone_in", "lines": boneInLines,
	}), 201).str("id")
	rBoneless := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-TOSUN-KEMIKSIZ", "name": "Tüm tosun parçalama (kemiksiz)", "animal_type": "beef_boneless", "lines": bonelessLines,
	}), 201).str("id")
	return beefFixture{
		boneInRecipeID: rBoneIn, bonelessRecipeID: rBoneless,
		boneInItemID: boneIn, bonelessItemID: boneless, partItemIDs: partIDs,
	}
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
		fc.str("totals", "revenue", "low") != "314.56" ||
		fc.str("totals", "revenue", "mid") != "319.75" ||
		fc.str("totals", "revenue", "high") != "324.94" ||
		fc.str("totals", "profit", "low") != "27.06" ||
		fc.str("totals", "profit", "mid") != "32.25" ||
		fc.str("totals", "profit", "high") != "37.44" ||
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

	// Tur izolasyonu: ayni tedarikcinin kapanmis kuzu emri ve kesilmis canli kuzusu dana tahminini etkilemez.
	_ = e.beefIntakeFixture()
	beef := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"weighed_at": "2026-12-09T10:00:00Z", "carcass_weight_kg": "360.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "6.4100",
	}), 201)
	beefFC := e.must(e.do("GET", "/api/v1/animal-intakes/"+beef.str("id")+"/forecast", nil), 200)
	beefHist, _ := beefFC.JSON["supplier_history"].(map[string]any)
	if beefHist["cutting"] != float64(0) || beefHist["dressing"] != float64(0) {
		t.Fatalf("kuzu gecmisi dana sayacina sizmamali: %s", beefFC.Raw)
	}

	// Taslak parcalama emri sayaca dahil edilmez.
	e.must(e.do("POST", "/api/v1/animal-intakes/"+second.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+second.str("id")+"/cutting-order", map[string]any{}), 201)
	third := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "supplier_id": fx.supplier, "weighed_at": "2026-12-09T11:00:00Z",
		"carcass_weight_kg": "20.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "8.5000",
	}), 201)
	thirdFC := e.must(e.do("GET", "/api/v1/animal-intakes/"+third.str("id")+"/forecast", nil), 200)
	thirdHist, _ := thirdFC.JSON["supplier_history"].(map[string]any)
	if thirdHist["cutting"] != float64(1) {
		t.Fatalf("taslak parcalama emri sayilmamali (cutting=1 beklenirdi): %s", thirdFC.Raw)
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

// 8) Dana (bone_in 1200 kg + boneless 1000 kg), manuel lot, otomatik DN-<yil>-001, 409 cakisma,
// canli kesim lot_no ezme, species filtresi ve lamb carcass_kind dogrulamasi.
func TestAnimalIntakeBeefBoneInBonelessAndManualLot(t *testing.T) {
	e, lastReq := newEnvIntakeML(t)
	fx := e.intakeFixture()
	bf := e.beefIntakeFixture()
	yearPrefix := fmt.Sprintf("-%d-", time.Now().UTC().Year())

	// lamb icin carcass_kind 422
	if bad := e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "lamb", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"weighed_at": "2026-12-16T08:00:00Z", "carcass_weight_kg": "25.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "11.5000",
	}); bad.Status != 422 {
		t.Fatalf("lamb icin carcass_kind 422 olmali: %d %s", bad.Status, bad.Raw)
	}

	// Dana kemikli: carcass_kind bos -> varsayilan bone_in, manuel lot FAT-DANA-2026-01
	beef1 := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "supplier_id": fx.supplier, "invoice_no": "INV-DANA-01",
		"manual_lot_no": "FAT-DANA-2026-01", "weighed_at": "2026-12-16T09:00:00Z",
		"carcass_weight_kg": "1200.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "7.1500",
	}), 201)
	if beef1.str("carcass_kind") != "bone_in" || beef1.str("manual_lot_no") != "FAT-DANA-2026-01" || beef1.str("total_cost") != "8580.00" {
		t.Fatalf("dana bone_in olusturma beklenmeyen: %s", beef1.Raw)
	}
	fc1 := e.must(e.do("GET", "/api/v1/animal-intakes/"+beef1.str("id")+"/forecast", nil), 200)
	if fc1.str("inputs", "carcass_kind") != "bone_in" {
		t.Fatalf("forecast carcass_kind bone_in olmali: %s", fc1.Raw)
	}
	parts1 := fc1.JSON["parts"].([]any)
	if len(parts1) != 10 {
		t.Fatalf("dana forecast 10 parca olmali: %d", len(parts1))
	}
	for i, want := range domain.BeefIntakeParts {
		pm := parts1[i].(map[string]any)
		if pm["part"] != want {
			t.Fatalf("dana parca sirasi [%d] = %v, beklenen %s", i, pm["part"], want)
		}
		if (want == "kiymalik" || want == "kemik_fire") && pm["region"] != nil {
			t.Fatalf("%s region nil olmali: %v", want, pm["region"])
		}
		if want != "kiymalik" && want != "kemik_fire" && pm["region"] != want {
			t.Fatalf("%s region eslesmedi: %v", want, pm["region"])
		}
	}
	if waste := parts1[9].(map[string]any); waste["allocated_cost"] != "0.00" || waste["cost_per_kg"] != "0.0000" {
		t.Fatalf("kemik_fire maliyet almamali: %v", waste)
	}
	if req := lastReq(); req == nil || req.CarcassKind == nil || *req.CarcassKind != "bone_in" {
		t.Fatalf("ML isteginde carcass_kind=bone_in gitmeli: %+v", req)
	}

	rec1 := e.must(e.do("POST", "/api/v1/animal-intakes/"+beef1.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	if rec1.str("lot_no") != "FAT-DANA-2026-01" {
		t.Fatalf("manuel lot no kullanilmali: %s", rec1.Raw)
	}
	lot1 := e.must(e.do("GET", "/api/v1/lots/"+rec1.str("lot_id"), nil), 200)
	if lot1.str("item_code") != "TOSUN-KEMIKLI" || lot1.str("root_lot_id") != lot1.str("id") || lot1.str("root_lot_no") != "FAT-DANA-2026-01" {
		t.Fatalf("dana bone_in lot alanlari beklenmeyen: %s", lot1.Raw)
	}
	if bad := e.do("PATCH", "/api/v1/animal-intakes/"+beef1.str("id"), map[string]any{"manual_lot_no": "DEGISTIR"}); bad.Status != 409 {
		t.Fatalf("lot olustuktan sonra manual_lot_no PATCH 409 olmali: %d %s", bad.Status, bad.Raw)
	}
	co1 := e.must(e.do("POST", "/api/v1/animal-intakes/"+beef1.str("id")+"/cutting-order", map[string]any{}), 201)
	if co1.str("recipe_id") != bf.boneInRecipeID {
		t.Fatalf("bone_in cutting-order REC-TOSUN-KEMIKLI kullanmali: %s", co1.Raw)
	}

	// Dana kemiksiz: 1000 kg, lot bos -> otomatik DN-<yil>-001
	beef2 := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "boneless", "supplier_id": fx.supplier,
		"weighed_at": "2026-12-16T10:00:00Z", "carcass_weight_kg": "1000.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "8.5000",
	}), 201)
	fc2 := e.must(e.do("GET", "/api/v1/animal-intakes/"+beef2.str("id")+"/forecast", nil), 200)
	if waste := fc2.JSON["parts"].([]any)[9].(map[string]any); waste["kg_mid"] != "0.000" {
		t.Fatalf("boneless kemik_fire 0.000 olmali: %v", waste)
	}
	rec2 := e.must(e.do("POST", "/api/v1/animal-intakes/"+beef2.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}), 200)
	wantAuto := "DN" + yearPrefix + "001"
	if rec2.str("lot_no") != wantAuto {
		t.Fatalf("otomatik dana lot %s olmali: %s", wantAuto, rec2.Raw)
	}
	lot2 := e.must(e.do("GET", "/api/v1/lots/"+rec2.str("lot_id"), nil), 200)
	if lot2.str("item_code") != "TOSUN-KEMIKSIZ" {
		t.Fatalf("boneless urun TOSUN-KEMIKSIZ olmali: %s", lot2.Raw)
	}
	co2 := e.must(e.do("POST", "/api/v1/animal-intakes/"+beef2.str("id")+"/cutting-order", map[string]any{}), 201)
	if co2.str("recipe_id") != bf.bonelessRecipeID {
		t.Fatalf("boneless cutting-order REC-TOSUN-KEMIKSIZ kullanmali: %s", co2.Raw)
	}

	// Cakisan manuel lot 409 (hem manual_lot_no hem receive lot_no override ile)
	dup := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"manual_lot_no": "FAT-DANA-2026-01", "weighed_at": "2026-12-16T11:00:00Z",
		"carcass_weight_kg": "500.000", "carcass_state": "cold", "price_basis": "per_kg", "unit_price": "7.0000",
	}), 201)
	if r := e.do("POST", "/api/v1/animal-intakes/"+dup.str("id")+"/receive", map[string]any{"warehouse_id": fx.warehouse}); r.Status != 409 {
		t.Fatalf("cakisan manual_lot_no 409 olmali: %d %s", r.Status, r.Raw)
	}
	if r := e.do("POST", "/api/v1/animal-intakes/"+dup.str("id")+"/receive", map[string]any{
		"warehouse_id": fx.warehouse, "lot_no": "FAT-DANA-2026-01",
	}); r.Status != 409 {
		t.Fatalf("cakisan receive lot_no 409 olmali: %d %s", r.Status, r.Raw)
	}

	// Canli dana: draft + received asamasinda manual_lot_no duzenlenebilir, slaughter lot_no ile ezilir.
	liveBeef := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "live", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"weighed_at": "2026-12-16T07:00:00Z", "live_weight_kg": "600.000", "price_basis": "per_kg", "unit_price": "4.0000",
	}), 201)
	e.must(e.do("POST", "/api/v1/animal-intakes/"+liveBeef.str("id")+"/receive", map[string]any{}), 200)
	e.must(e.do("PATCH", "/api/v1/animal-intakes/"+liveBeef.str("id"), map[string]any{"manual_lot_no": "TASLAK-LOT"}), 200)
	sl := e.must(e.do("POST", "/api/v1/animal-intakes/"+liveBeef.str("id")+"/slaughter", map[string]any{
		"carcass_weight_kg": "320.000", "carcass_state": "cold", "slaughtered_at": "2026-12-16T12:00:00Z",
		"warehouse_id": fx.warehouse, "lot_no": "KESIM-DANA-01",
	}), 200)
	if sl.str("lot_no") != "KESIM-DANA-01" || sl.str("manual_lot_no") != "KESIM-DANA-01" {
		t.Fatalf("slaughter lot_no ezilmeli: %s", sl.Raw)
	}

	// species filtresi
	beefList := e.must(e.do("GET", "/api/v1/animal-intakes?species=beef", nil), 200)
	if len(beefList.JSON["items"].([]any)) != 4 {
		t.Fatalf("4 dana fisi beklenirdi: %s", beefList.Raw)
	}
	lambList := e.must(e.do("GET", "/api/v1/animal-intakes?species=lamb", nil), 200)
	if len(lambList.JSON["items"].([]any)) != 0 {
		t.Fatalf("0 koyun fisi beklenirdi: %s", lambList.Raw)
	}
}

// Isletmenin gercek kemikli parcalamasi (golden XLS-CUT-004): iki fiyatli iki lot, 22 parca, elle kalkulasyon.
// Emir 34,46 EUR farkla kapanir, maliyet lotlara tam dagilir ve ayrintili parcalar tahmin gruplarinda
// toplanarak ayni tedarikcinin sonraki tahminine gecmis olarak girer.
func TestRealBeefCuttingClosesAndTeachesForecast(t *testing.T) {
	defer reset(t) // geride kalan manual emir, sonraki kosunun 000014 geri alma adimini durdurur
	e, lastReq := newEnvIntakeML(t)
	fx := e.fixture()
	bf := e.beefIntakeFixture()

	var golden cuttingGoldenCase
	for _, c := range loadCuttingGolden(t) {
		if c.CaseID == "XLS-CUT-004" {
			golden = c
		}
	}
	groups := map[string]string{
		"Filet": "bonfile", "Antrikot (Ribeye)": "antrikot", "Roastbeef": "roastbeef", "Falsches Roastbeef": "roastbeef",
		"Oberschale": "but", "Unterschale": "but", "Semerrolle": "but", "Kugel": "but", "Hüfte": "but",
		"Brust": "dos", "Lappen ohne Knochen": "dos", "Lappen mit Bavet": "dos", "Hochrippe": "kaburga", "Hochrippe Fundacja": "kaburga",
		"Schaufelstück": "onkol", "Dickerbug": "onkol", "Falsches Filet": "onkol", "Hals": "boyun",
		"Trimming 90/10": "kiymalik", "Trimming 70/30": "kiymalik", "Trimming 50/50": "kiymalik",
		"Mit Knochen": "kemik_fire", "Kemik / Fire": "kemik_fire",
	}
	ratios := equalRatios(len(golden.Input.Parts))
	var lines, outputs []map[string]any
	for i, p := range golden.Input.Parts {
		body := map[string]any{"code": fmt.Sprintf("DANA-GERCEK-%02d", i), "name": p.Name, "item_type": "cut_part", "base_uom": "kg",
			"cut_type": "dana_" + groups[p.Name]}
		if p.Name == "Trimming 90/10" {
			body["default_sale_price"] = "8.0000"
		}
		item := e.must(e.do("POST", "/api/v1/items", body), 201).str("id")
		lines = append(lines, map[string]any{"part_item_id": item, "expected_ratio": ratios[i],
			"reference_sale_price": p.ReferencePrice, "is_waste": p.IsWaste})
		out := map[string]any{"part_item_id": item, "actual_weight_kg": p.Kg}
		if p.ManualUnitCost != nil {
			out["manual_unit_cost"] = *p.ManualUnitCost
		}
		outputs = append(outputs, out)
	}
	recipe := e.must(e.do("POST", "/api/v1/cutting-recipes", map[string]any{
		"code": "REC-TOSUN-KEMIKLI-DETAY", "name": "Ayrıntılı", "animal_type": "beef_bone_in", "lines": lines}), 201).str("id")

	lot := func(no, kg, price, supplier string) string {
		body := fx.lotBody(no, kg, price, nil)
		body["item_id"], body["supplier_id"] = bf.boneInItemID, supplier
		return e.must(e.do("POST", "/api/v1/lots", body), 201).str("id")
	}
	cut := func(first, second string) resp {
		order := e.must(e.do("POST", "/api/v1/cutting-orders", map[string]any{
			"recipe_id": recipe, "allocation_method": "manual", "cut_at": "2026-11-25T10:00:00Z",
			"inputs": []any{map[string]any{"lot_id": first, "input_weight_kg": "970"}, map[string]any{"lot_id": second, "input_weight_kg": "4263"}},
		}), 201)
		path := "/api/v1/cutting-orders/" + order.str("id")
		e.must(e.do("PUT", path+"/outputs", map[string]any{"outputs": outputs}), 200)
		return e.must(e.do("POST", path+"/close", nil), 200)
	}
	closed := cut(lot("E-SINIFI", "970.000", "8.1000", fx.supplier), lot("U-SINIFI", "4263.000", "7.9000", fx.supplier))
	manual := closed.JSON["allocation"].(map[string]any)["manual"].(map[string]any)
	if manual["total_input_cost"] != "41534.70" || manual["allocation_diff"] != "34.46" {
		t.Fatalf("gercek tablo toplamlari beklenmedik: %v / %v", manual["total_input_cost"], manual["allocation_diff"])
	}
	// Kar satis fiyatiyla: ayrintili parca grup urununun fiyatini (but 9, dos 8...) alir, Trimming 90/10 kendi
	// 8 EUR'sunu; kemik grubundaki "Mit Knochen"in satis fiyati yok, recetedeki 0,30 EUR sayilir.
	if manual["total_sale_value"] != "34285.26" || manual["gross_profit"] != "-7249.44" {
		t.Fatalf("parti sonucu satis fiyatiyla hesaplanmali: %v / %v", manual["total_sale_value"], manual["gross_profit"])
	}
	total := decimal.Zero
	for _, raw := range closed.JSON["outputs"].([]any) {
		total = total.Add(decimal.RequireFromString(raw.(map[string]any)["allocated_cost"].(string)))
	}
	if total.StringFixed(2) != "41534.70" {
		t.Fatalf("lotlara dagilan maliyet alisa esit olmali: %s", total)
	}

	// Lotlari farkli tedarikciden gelen emir kimsenin gecmisi sayilmaz.
	other := e.must(e.do("POST", "/api/v1/suppliers", map[string]any{"code": "SUP-BASKA", "name": "Başka", "supplier_type": "livestock"}), 201).str("id")
	cut(lot("KARISIK-1", "970.000", "8.1000", fx.supplier), lot("KARISIK-2", "4263.000", "7.9000", other))

	intake := e.must(e.do("POST", "/api/v1/animal-intakes", map[string]any{
		"mode": "carcass", "species": "beef", "carcass_kind": "bone_in", "supplier_id": fx.supplier,
		"weighed_at": "2026-12-26T10:00:00Z", "carcass_weight_kg": "360.000", "carcass_state": "cold",
		"price_basis": "per_kg", "unit_price": "7.9000",
	}), 201)
	e.must(e.do("PUT", "/api/v1/items/"+bf.partItemIDs["kaburga"], map[string]any{
		"code": "DANA-KABURGA", "name": "Dana Kaburga", "item_type": "cut_part", "base_uom": "kg", "default_sale_price": nil}), 200)
	fc := e.must(e.do("GET", "/api/v1/animal-intakes/"+intake.str("id")+"/forecast", nil), 200)
	req := lastReq()
	if len(req.SupplierCuttingHistory) != 1 {
		t.Fatalf("yalniz tek tedarikcili emir gecmise girmeli: %+v", req.SupplierCuttingHistory)
	}
	h := req.SupplierCuttingHistory[0]
	want := map[string]string{"bonfile": "78.960", "antrikot": "172.000", "roastbeef": "170.160", "but": "915.080", "dos": "985.540",
		"kaburga": "222.640", "onkol": "353.880", "boyun": "294.860", "kiymalik": "1174.140", "kemik_fire": "865.740"}
	if h.CarcassKg != "5233.000" || !reflect.DeepEqual(h.Parts, want) {
		t.Fatalf("gecmis tahmin gruplarinda toplanmali: %+v", h)
	}
	for _, raw := range fc.JSON["parts"].([]any) {
		p := raw.(map[string]any)
		switch p["part"] {
		case "but": // parcalarin satis fiyati yok: recetedeki 11 EUR kalkulasyon fiyati degil, DANA-BUT'un satis fiyati
			if p["item_code"] != "DANA-BUT" || p["sale_price"] != "9.0000" {
				t.Fatalf("but grubu beklenmedik: %v", p)
			}
		case "kiymalik": // (kendi fiyati 8 + grup 5 + grup 5) / 3, esit oranli recete
			if p["sale_price"] != "6.0000" {
				t.Fatalf("grup fiyati orana gore ortalama olmali: %v", p)
			}
		case "kaburga": // grup urununun de satis fiyati yok: recetedeki referans fiyat
			if p["sale_price"] != "9.5000" {
				t.Fatalf("satis fiyati yoksa recete fiyati kullanilmali: %v", p)
			}
		case "kemik_fire":
			if p["sale_price"] != "0.0000" {
				t.Fatalf("kemik/fire satis degeri tasimamali: %v", p)
			}
		}
	}
}
