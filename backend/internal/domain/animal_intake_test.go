package domain

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/shopspring/decimal"
)

func qp(s string) *Qty       { q := NewQty(decimal.RequireFromString(s)); return &q }
func ap(s string) *Amount    { a := NewAmount(decimal.RequireFromString(s)); return &a }
func mp(s string) *Money     { m := NewMoney(decimal.RequireFromString(s)); return &m }
func strp(s string) *string  { return &s }
func tp(s string) *time.Time { t, _ := time.Parse(time.RFC3339, s); return &t }

const testSupplier = "01a19b00-0000-7000-8000-0000000000aa"

func carcassInput() AnimalIntakeInput {
	return AnimalIntakeInput{
		Mode: IntakeModeCarcass, Species: "lamb", SupplierID: testSupplier, WeighedAt: tp("2026-12-09T08:30:00Z"),
		CarcassWeightKg: qp("25.000"), CarcassState: strp(CarcassCold), PriceBasis: PriceBasisPerKg, UnitPrice: ap("11.5000"),
	}
}

func liveInput() AnimalIntakeInput {
	return AnimalIntakeInput{
		Mode: IntakeModeLive, Species: "lamb", SupplierID: testSupplier, WeighedAt: tp("2026-12-09T07:10:00Z"),
		LiveWeightKg: qp("50.000"), PriceBasis: PriceBasisPerKg, UnitPrice: ap("5.8000"), SlaughterCost: mp("15.00"),
		Sex: strp("male"), AgeClass: strp("young"),
	}
}

func isValidation(err error) bool {
	var ve *ValidationError
	return errors.As(err, &ve)
}

func isConflict(err error) bool {
	var ce *ConflictError
	return errors.As(err, &ce)
}

// Mod bazli alan kurallari (Bolum 4.3): her kural icin bir gecerli ve bir gecersiz ornek.
func TestAnimalIntakeValidate(t *testing.T) {
	cases := []struct {
		name  string
		edit  func(*AnimalIntakeInput)
		base  func() AnimalIntakeInput
		valid bool
	}{
		{"kesilmis gecerli", func(*AnimalIntakeInput) {}, carcassInput, true},
		{"canli gecerli", func(*AnimalIntakeInput) {}, liveInput, true},
		{"dana bone_in gecerli", func(in *AnimalIntakeInput) {
			in.Species, in.CarcassKind, in.CarcassWeightKg = SpeciesBeef, strp(CarcassKindBoneIn), qp("1200.000")
		}, carcassInput, true},
		{"dana boneless gecerli", func(in *AnimalIntakeInput) {
			in.Species, in.CarcassKind, in.CarcassWeightKg = SpeciesBeef, strp(CarcassKindBoneless), qp("1000.000")
		}, carcassInput, true},
		{"dana carcass_kind varsayilan bone_in", func(in *AnimalIntakeInput) {
			in.Species, in.CarcassKind, in.CarcassWeightKg = SpeciesBeef, nil, qp("1000.000")
		}, carcassInput, true},
		{"dana gecersiz carcass_kind", func(in *AnimalIntakeInput) {
			in.Species, in.CarcassKind = SpeciesBeef, strp("half")
		}, carcassInput, false},
		{"kuzuda carcass_kind olamaz", func(in *AnimalIntakeInput) {
			in.CarcassKind = strp(CarcassKindBoneIn)
		}, carcassInput, false},
		{"tur gecersiz", func(in *AnimalIntakeInput) { in.Species = "goat" }, carcassInput, false},
		{"mod gecersiz", func(in *AnimalIntakeInput) { in.Mode = "frozen" }, carcassInput, false},
		{"tartim zamani zorunlu", func(in *AnimalIntakeInput) { in.WeighedAt = nil }, carcassInput, false},
		{"kesilmiste karkas zorunlu", func(in *AnimalIntakeInput) { in.CarcassWeightKg = nil }, carcassInput, false},
		{"kesilmiste karkas sifir olamaz", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("0") }, carcassInput, false},
		{"kesilmiste karkas 2000 gecerli", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("2000.000") }, carcassInput, true},
		{"kesilmiste karkas en fazla 2000", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("2000.001") }, carcassInput, false},
		{"kesilmiste karkas durumu zorunlu", func(in *AnimalIntakeInput) { in.CarcassState = nil }, carcassInput, false},
		{"kesilmiste canli agirlik girilmez", func(in *AnimalIntakeInput) { in.LiveWeightKg = qp("50") }, carcassInput, false},
		{"kesilmiste kesimhane ucreti girilmez", func(in *AnimalIntakeInput) { in.SlaughterCost = mp("10.00") }, carcassInput, false},
		{"canlida canli agirlik zorunlu", func(in *AnimalIntakeInput) { in.LiveWeightKg = nil }, liveInput, false},
		{"canlida 3000 gecerli", func(in *AnimalIntakeInput) { in.LiveWeightKg = qp("3000.000") }, liveInput, true},
		{"canlida en fazla 3000", func(in *AnimalIntakeInput) { in.LiveWeightKg = qp("3000.001") }, liveInput, false},
		{"canlida kesimden once karkas girilmez", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("24") }, liveInput, false},
		{"canlida kesimden once karkas durumu girilmez", func(in *AnimalIntakeInput) { in.CarcassState = strp("cold") }, liveInput, false},
		{"fiyat esasi gecersiz", func(in *AnimalIntakeInput) { in.PriceBasis = "per_box" }, carcassInput, false},
		{"birim fiyat zorunlu", func(in *AnimalIntakeInput) { in.UnitPrice = nil }, carcassInput, false},
		{"birim fiyat negatif olamaz", func(in *AnimalIntakeInput) { in.UnitPrice = ap("-1") }, carcassInput, false},
		{"nakliye negatif olamaz", func(in *AnimalIntakeInput) { in.TransportCost = mp("-0.01") }, carcassInput, false},
		{"cinsiyet kumesi", func(in *AnimalIntakeInput) { in.Sex = strp("unknown") }, carcassInput, false},
		{"yas sinifi kumesi", func(in *AnimalIntakeInput) { in.AgeClass = strp("lamb") }, carcassInput, false},
		{"yaglilik kumesi", func(in *AnimalIntakeInput) { in.FatClass = strp("very_fat") }, carcassInput, false},
		{"gozlemler bos olabilir", func(in *AnimalIntakeInput) { in.Sex, in.AgeClass, in.FatClass = nil, nil, nil }, liveInput, true},
		{"fatura no en fazla 60", func(in *AnimalIntakeInput) { in.InvoiceNo = strp(strings.Repeat("A", 61)) }, carcassInput, false},
		{"manuel lot no 40 gecerli", func(in *AnimalIntakeInput) { in.ManualLotNo = strp(strings.Repeat("L", 40)) }, carcassInput, true},
		{"manuel lot no en fazla 40", func(in *AnimalIntakeInput) { in.ManualLotNo = strp(strings.Repeat("L", 41)) }, carcassInput, false},
	}
	for _, c := range cases {
		in := c.base()
		c.edit(&in)
		err := in.Validate()
		if c.valid && err != nil {
			t.Errorf("%s: gecerli olmali, hata: %v", c.name, err)
		}
		if !c.valid && !isValidation(err) {
			t.Errorf("%s: ValidationError beklenirdi, alinan: %v", c.name, err)
		}
	}
}

// Canli fis kesildikten sonra karkas alanlari dolu ve zorunludur.
func TestAnimalIntakeValidateAfterSlaughter(t *testing.T) {
	in := liveInput()
	in.CarcassWeightKg, in.CarcassState = qp("24.000"), strp(CarcassCold)
	if err := in.ValidateFor(IntakeSlaughtered); err != nil {
		t.Fatalf("kesim sonrasi gecerli olmali: %v", err)
	}
	in.CarcassState = nil
	if err := in.ValidateFor(IntakeSlaughtered); !isValidation(err) {
		t.Fatalf("kesim sonrasi carcass_state zorunlu olmali: %v", err)
	}
}

// Toplamlar (Bolum 4.3): kg basina fiyat canlida canli, kesilmiste karkas agirligina uygulanir.
func TestAnimalIntakeTotals(t *testing.T) {
	check := func(name string, in AnimalIntakeInput, wantPrice, wantCost string) {
		t.Helper()
		if err := in.Validate(); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		price, cost := in.Totals()
		if price.StringFixed(2) != wantPrice || cost.StringFixed(2) != wantCost {
			t.Errorf("%s: toplam %s / %s, beklenen %s / %s", name, price.StringFixed(2), cost.StringFixed(2), wantPrice, wantCost)
		}
	}
	check("kesilmis kg basina", carcassInput(), "287.50", "287.50")
	check("canli kg basina + kesimhane", liveInput(), "290.00", "305.00")

	perHead := liveInput()
	perHead.PriceBasis, perHead.UnitPrice, perHead.SlaughterCost = PriceBasisPerHead, ap("2900.0000"), nil
	check("bas basina", perHead, "2900.00", "2900.00")

	withTransport := carcassInput()
	withTransport.TransportCost = mp("12.50")
	check("nakliye eklenir", withTransport, "287.50", "300.00")
}

func TestColdEquivalentKg(t *testing.T) {
	for _, c := range []struct{ w, state, want string }{
		{"24.000", CarcassHot, "23.520"}, {"25.000", CarcassHot, "24.500"}, {"25.000", CarcassCold, "25.000"},
	} {
		got := ColdEquivalentKg(decimal.RequireFromString(c.w), c.state)
		if got.StringFixed(3) != c.want {
			t.Errorf("%s %s: %s, beklenen %s", c.w, c.state, got.StringFixed(3), c.want)
		}
	}
}

func TestAnimalIntakeBeefDefaultsAndTrim(t *testing.T) {
	in := carcassInput()
	in.Species = SpeciesBeef
	in.CarcassKind = nil
	in.ManualLotNo = strp("   ")
	if err := in.Validate(); err != nil {
		t.Fatalf("beef gecerli olmali: %v", err)
	}
	if in.CarcassKind == nil || *in.CarcassKind != CarcassKindBoneIn {
		t.Fatalf("beef carcass_kind varsayilan bone_in olmali: %v", in.CarcassKind)
	}
	if in.ManualLotNo != nil {
		t.Fatalf("bosluklu manual_lot_no nil olmali: %v", *in.ManualLotNo)
	}
}

func intakeFrom(in AnimalIntakeInput, status string, lot *string) AnimalIntake {
	price, cost := in.Totals()
	return AnimalIntake{
		ID: "01a19b00-0000-7000-8000-000000000001", Mode: in.Mode, Status: status, Species: in.Species,
		CarcassKind: in.CarcassKind, SupplierID: in.SupplierID, InvoiceNo: in.InvoiceNo, ManualLotNo: in.ManualLotNo,
		WeighedAt: *in.WeighedAt, LiveWeightKg: in.LiveWeightKg, CarcassWeightKg: in.CarcassWeightKg,
		CarcassState: in.CarcassState, PriceBasis: in.PriceBasis, UnitPrice: *in.UnitPrice, TotalPrice: NewMoney(price),
		TransportCost: in.TransportCost, SlaughterCost: in.SlaughterCost, TotalCost: NewMoney(cost),
		Sex: in.Sex, AgeClass: in.AgeClass, FatClass: in.FatClass, LotID: lot,
	}
}

func patchOf(t *testing.T, body string) map[string]json.RawMessage {
	t.Helper()
	var m map[string]json.RawMessage
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

// PATCH izinleri durumla degisir (Bolum 4.3).
func TestApplyIntakePatch(t *testing.T) {
	// taslak: fiyat ve agirlik degisebilir; null gonderilen istege bagli alan bosalir
	draft := intakeFrom(liveInput(), IntakeDraft, nil)
	in := InputFromIntake(draft)
	if err := ApplyIntakePatch(&in, draft, patchOf(t, `{"unit_price":"6.0000","sex":null}`)); err != nil {
		t.Fatal(err)
	}
	if in.UnitPrice.StringFixed(4) != "6.0000" || in.Sex != nil || in.AgeClass == nil {
		t.Fatalf("taslak patch yanlis uygulandi: %+v", in)
	}
	if err := ApplyIntakePatch(&in, draft, patchOf(t, `{"species":null}`)); !isValidation(err) {
		t.Fatalf("zorunlu alan null olamaz: %v", err)
	}
	if err := ApplyIntakePatch(&in, draft, patchOf(t, `{"mode":"carcass"}`)); !isConflict(err) {
		t.Fatalf("mode hicbir durumda degismez: %v", err)
	}

	// canli ve teslim alinmis: gozlemler, maliyetler ve manual_lot_no degisebilir, agirlik degisemez
	received := intakeFrom(liveInput(), IntakeReceived, nil)
	in = InputFromIntake(received)
	if err := ApplyIntakePatch(&in, received, patchOf(t, `{"fat_class":"medium","slaughter_cost":"20.00","manual_lot_no":"FAT-CANLI-01"}`)); err != nil {
		t.Fatal(err)
	}
	if in.ManualLotNo == nil || *in.ManualLotNo != "FAT-CANLI-01" {
		t.Fatalf("live+received manual_lot_no guncellenmeli: %+v", in.ManualLotNo)
	}
	if err := ApplyIntakePatch(&in, received, patchOf(t, `{"live_weight_kg":"51.000"}`)); !isConflict(err) {
		t.Fatalf("teslimden sonra agirlik degismemeli: %v", err)
	}

	// lotu olusmus: yalniz gozlemler ve not (manual_lot_no kilitli)
	lot := "01a19b00-0000-7000-8000-0000000000bb"
	withLot := intakeFrom(carcassInput(), IntakeReceived, &lot)
	in = InputFromIntake(withLot)
	if err := ApplyIntakePatch(&in, withLot, patchOf(t, `{"note":"sag but ezik"}`)); err != nil {
		t.Fatal(err)
	}
	if err := ApplyIntakePatch(&in, withLot, patchOf(t, `{"transport_cost":"5.00"}`)); !isConflict(err) {
		t.Fatalf("lot olustuktan sonra maliyet degismemeli: %v", err)
	}
	if err := ApplyIntakePatch(&in, withLot, patchOf(t, `{"manual_lot_no":"YENI-LOT"}`)); !isConflict(err) {
		t.Fatalf("lot olustuktan sonra manual_lot_no degismemeli: %v", err)
	}

	// taslak danadan koyuna donunce carcass_kind otomatik temizlenir
	beefIn := carcassInput()
	beefIn.Species, beefIn.CarcassKind = SpeciesBeef, strp(CarcassKindBoneless)
	beefDraft := intakeFrom(beefIn, IntakeDraft, nil)
	in = InputFromIntake(beefDraft)
	if err := ApplyIntakePatch(&in, beefDraft, patchOf(t, `{"species":"lamb"}`)); err != nil {
		t.Fatal(err)
	}
	if in.CarcassKind != nil {
		t.Fatalf("lamb'a donunce carcass_kind nil olmali: %v", *in.CarcassKind)
	}

	cancelled := intakeFrom(carcassInput(), IntakeCancelled, nil)
	in = InputFromIntake(cancelled)
	if err := ApplyIntakePatch(&in, cancelled, patchOf(t, `{"note":"x"}`)); !isConflict(err) {
		t.Fatalf("iptal fiste hicbir alan degismez: %v", err)
	}
}

// Gorev dosyasindaki stub ornegi: 25 kg kesilmis karkas, BASE_RATIO, aralik orta x 0.94 / 1.06.
func TestCompleteForecastStubExample(t *testing.T) {
	type row struct{ part, low, mid, high, price string }
	rows := []row{
		{"but", "7.285", "7.750", "8.215", "16"}, {"kol", "3.995", "4.250", "4.505", "15"},
		{"sirt", "2.468", "2.625", "2.783", "18"}, {"kaburga", "2.820", "3.000", "3.180", "12"},
		{"gerdan", "1.998", "2.125", "2.253", "10"}, {"kiyma", "2.350", "2.500", "2.650", "11"},
		{"fire", "2.585", "2.750", "2.915", "0"},
	}
	f := AnimalIntakeForecast{Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("25"), Mid: *qp("25"), High: *qp("25")}, Source: "given"}}
	for _, r := range rows {
		f.Parts = append(f.Parts, ForecastPart{Part: r.part, KgLow: *qp(r.low), KgMid: *qp(r.mid), KgHigh: *qp(r.high), SalePrice: *ap(r.price)})
	}
	if err := CompleteForecast(&f, decimal.RequireFromString("287.50")); err != nil {
		t.Fatal(err)
	}
	tt := f.Totals
	got := []string{tt.Revenue.Low.StringFixed(2), tt.Revenue.Mid.StringFixed(2), tt.Revenue.High.StringFixed(2),
		tt.Profit.Low.StringFixed(2), tt.Profit.Mid.StringFixed(2), tt.Profit.High.StringFixed(2), tt.MarginPctMid.StringFixed(2),
		tt.EffectiveCostPerKg.Low.StringFixed(4), tt.EffectiveCostPerKg.Mid.StringFixed(4), tt.EffectiveCostPerKg.High.StringFixed(4)}
	want := []string{"314.56", "319.75", "324.94", "27.06", "32.25", "37.44", "10.09", "11.5000", "11.5000", "11.5000"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("toplamlar %v, beklenen %v", got, want)
		}
	}
	allocated := decimal.Zero
	for _, p := range f.Parts {
		allocated = allocated.Add(p.AllocatedCost.Decimal)
	}
	if allocated.StringFixed(2) != "287.50" {
		t.Fatalf("dagitim toplami toplam maliyete esit olmali: %s", allocated.StringFixed(2))
	}
	if fire := f.Parts[6]; !fire.AllocatedCost.IsZero() || !fire.CostPerKg.IsZero() {
		t.Fatalf("fire maliyet almamali: %+v", fire)
	}
}

// Canli fiste karkas araligi: dusuk karkas kg maliyeti yuksek karkastan gelir.
func TestCompleteForecastLiveCostRange(t *testing.T) {
	f := AnimalIntakeForecast{Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("23"), Mid: *qp("24"), High: *qp("25")}, Source: "predicted"}}
	for _, p := range IntakeParts {
		f.Parts = append(f.Parts, ForecastPart{Part: p, KgLow: *qp("3"), KgMid: *qp("3.428"), KgHigh: *qp("4"), SalePrice: *ap("10")})
	}
	f.Parts[0].KgMid = *qp("3.432") // ortalar toplami 24.000
	if err := CompleteForecast(&f, decimal.RequireFromString("305.00")); err != nil {
		t.Fatal(err)
	}
	c := f.Totals.EffectiveCostPerKg
	if c.Low.StringFixed(4) != "12.2000" || c.Mid.StringFixed(4) != "12.7083" || c.High.StringFixed(4) != "13.2609" {
		t.Fatalf("karkas kg maliyeti %s / %s / %s", c.Low.StringFixed(4), c.Mid.StringFixed(4), c.High.StringFixed(4))
	}
}

func TestCompleteForecastBeef(t *testing.T) {
	// Kemikli: 1200 kg, 1000 kg et + 200 kg kemik_fire (maliyet almaz).
	boneInRows := []struct{ part, kg, price string }{
		{"bonfile", "50.000", "18"}, {"antrikot", "100.000", "11"}, {"roastbeef", "100.000", "11"},
		{"but", "150.000", "9"}, {"dos", "150.000", "8"}, {"kaburga", "100.000", "6"},
		{"onkol", "100.000", "7"}, {"boyun", "150.000", "7"}, {"kiymalik", "100.000", "5"},
		{"kemik_fire", "200.000", "0"},
	}
	fb := AnimalIntakeForecast{
		Inputs:  ForecastInputs{Species: SpeciesBeef, CarcassKind: strp(CarcassKindBoneIn)},
		Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("1200"), Mid: *qp("1200"), High: *qp("1200")}, Source: "given"},
	}
	for _, r := range boneInRows {
		fb.Parts = append(fb.Parts, ForecastPart{Part: r.part, KgLow: *qp(r.kg), KgMid: *qp(r.kg), KgHigh: *qp(r.kg), SalePrice: *ap(r.price)})
	}
	if err := CompleteForecast(&fb, decimal.RequireFromString("8580.00")); err != nil {
		t.Fatal(err)
	}
	if waste := fb.Parts[9]; !waste.AllocatedCost.IsZero() || !waste.CostPerKg.IsZero() {
		t.Fatalf("kemik_fire maliyet almamali: %+v", waste)
	}
	allocated := decimal.Zero
	for _, p := range fb.Parts {
		allocated = allocated.Add(p.AllocatedCost.Decimal)
	}
	if allocated.StringFixed(2) != "8580.00" {
		t.Fatalf("dana dagitim toplami 8580.00 olmali: %s", allocated.StringFixed(2))
	}
	// Satis degeri: 50*18 + 100*11 + 100*11 + 150*9 + 150*8 + 100*6 + 100*7 + 150*7 + 100*5 = 8500.00
	if fb.Totals.Revenue.Mid.StringFixed(2) != "8500.00" || fb.Totals.Profit.Mid.StringFixed(2) != "-80.00" {
		t.Fatalf("kemikli dana ciro/kar beklenmeyen: %+v", fb.Totals)
	}

	// Kemiksiz: 1000 kg, kemik_fire = 0.000.
	fl := AnimalIntakeForecast{
		Inputs:  ForecastInputs{Species: SpeciesBeef, CarcassKind: strp(CarcassKindBoneless)},
		Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("1000"), Mid: *qp("1000"), High: *qp("1000")}, Source: "given"},
	}
	for _, r := range boneInRows {
		kg := r.kg
		if r.part == "kemik_fire" {
			kg = "0.000"
		}
		fl.Parts = append(fl.Parts, ForecastPart{Part: r.part, KgLow: *qp(kg), KgMid: *qp(kg), KgHigh: *qp(kg), SalePrice: *ap(r.price)})
	}
	if err := CompleteForecast(&fl, decimal.RequireFromString("8500.00")); err != nil {
		t.Fatal(err)
	}
	if fl.Totals.Revenue.Mid.StringFixed(2) != "8500.00" || fl.Totals.Profit.Mid.StringFixed(2) != "0.00" {
		t.Fatalf("kemiksiz dana ciro/kar beklenmeyen: %+v", fl.Totals)
	}
}

func TestCompleteForecastConstrainedRevenueBounds(t *testing.T) {
	// Sabit 360 kg dana karkas: bagimsiz alt/ust toplamindan belirgin bicimde daha dar olmali
	// (fire dahil tum parcalar [kg_low, kg_high] icinde ve toplam tam 360 kg).
	rows := []struct{ part, low, mid, high, price string }{
		{"bonfile", "5.417", "5.838", "6.259", "32.00"},
		{"antrikot", "13.149", "13.948", "14.747", "18.50"},
		{"roastbeef", "11.732", "12.438", "13.144", "17.50"},
		{"but", "75.031", "78.397", "81.763", "11.50"},
		{"dos", "21.013", "22.043", "23.073", "9.00"},
		{"kaburga", "26.365", "27.474", "28.583", "8.50"},
		{"onkol", "50.902", "52.342", "53.782", "10.00"},
		{"boyun", "25.480", "26.492", "27.504", "9.00"},
		{"kiymalik", "45.249", "47.542", "49.835", "8.00"},
		{"kemik_fire", "68.870", "73.486", "78.102", "0.00"},
	}
	f := AnimalIntakeForecast{
		Inputs:  ForecastInputs{Species: SpeciesBeef, CarcassKind: strp(CarcassKindBoneIn)},
		Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("360.000"), Mid: *qp("360.000"), High: *qp("360.000")}, Source: "given"},
	}
	naiveLow, naiveHigh := decimal.Zero, decimal.Zero
	for _, r := range rows {
		p := ForecastPart{Part: r.part, KgLow: *qp(r.low), KgMid: *qp(r.mid), KgHigh: *qp(r.high), SalePrice: *ap(r.price)}
		f.Parts = append(f.Parts, p)
		if !IsWastePart(r.part) {
			naiveLow = naiveLow.Add(p.KgLow.Decimal.Mul(p.SalePrice.Decimal))
			naiveHigh = naiveHigh.Add(p.KgHigh.Decimal.Mul(p.SalePrice.Decimal))
		}
	}
	if err := CompleteForecast(&f, decimal.RequireFromString("2347.60")); err != nil {
		t.Fatal(err)
	}
	rev := f.Totals.Revenue
	if !rev.Low.LessThan(rev.Mid.Decimal) || !rev.Mid.LessThan(rev.High.Decimal) {
		t.Fatalf("ciro araligi low < mid < high olmali: %+v", rev)
	}
	if !rev.Low.GreaterThan(Round2(naiveLow)) || !rev.High.LessThan(Round2(naiveHigh)) {
		t.Fatalf("kisitli ciro bagimsiz sinirlardan daha dar olmali: got=[%s, %s] naive=[%s, %s]",
			rev.Low.StringFixed(2), rev.High.StringFixed(2), Round2(naiveLow).StringFixed(2), Round2(naiveHigh).StringFixed(2))
	}

	// Canli mod (karkas low < mid < high): ciro sirasi korunmali.
	live := AnimalIntakeForecast{
		Carcass: CarcassForecast{QtyRange: QtyRange{Low: *qp("23.000"), Mid: *qp("24.000"), High: *qp("25.000")}, Source: "predicted"},
	}
	for _, p := range IntakeParts {
		live.Parts = append(live.Parts, ForecastPart{Part: p, KgLow: *qp("3.000"), KgMid: *qp("3.428"), KgHigh: *qp("4.000"), SalePrice: *ap("10.00")})
	}
	live.Parts[0].KgMid = *qp("3.432")
	if err := CompleteForecast(&live, decimal.RequireFromString("305.00")); err != nil {
		t.Fatal(err)
	}
	if live.Totals.Revenue.Low.GreaterThan(live.Totals.Revenue.Mid.Decimal) || live.Totals.Revenue.Mid.GreaterThan(live.Totals.Revenue.High.Decimal) {
		t.Fatalf("canli modda ciro sirasi bozuk: %+v", live.Totals.Revenue)
	}
}
