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
		{"tur yalniz lamb", func(in *AnimalIntakeInput) { in.Species = "beef" }, carcassInput, false},
		{"mod gecersiz", func(in *AnimalIntakeInput) { in.Mode = "frozen" }, carcassInput, false},
		{"tartim zamani zorunlu", func(in *AnimalIntakeInput) { in.WeighedAt = nil }, carcassInput, false},
		{"kesilmiste karkas zorunlu", func(in *AnimalIntakeInput) { in.CarcassWeightKg = nil }, carcassInput, false},
		{"kesilmiste karkas sifir olamaz", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("0") }, carcassInput, false},
		{"kesilmiste karkas en fazla 1000", func(in *AnimalIntakeInput) { in.CarcassWeightKg = qp("1000.001") }, carcassInput, false},
		{"kesilmiste karkas durumu zorunlu", func(in *AnimalIntakeInput) { in.CarcassState = nil }, carcassInput, false},
		{"kesilmiste canli agirlik girilmez", func(in *AnimalIntakeInput) { in.LiveWeightKg = qp("50") }, carcassInput, false},
		{"kesilmiste kesimhane ucreti girilmez", func(in *AnimalIntakeInput) { in.SlaughterCost = mp("10.00") }, carcassInput, false},
		{"canlida canli agirlik zorunlu", func(in *AnimalIntakeInput) { in.LiveWeightKg = nil }, liveInput, false},
		{"canlida en fazla 1500", func(in *AnimalIntakeInput) { in.LiveWeightKg = qp("1500.001") }, liveInput, false},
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

func intakeFrom(in AnimalIntakeInput, status string, lot *string) AnimalIntake {
	price, cost := in.Totals()
	return AnimalIntake{
		ID: "01a19b00-0000-7000-8000-000000000001", Mode: in.Mode, Status: status, Species: in.Species,
		SupplierID: in.SupplierID, WeighedAt: *in.WeighedAt, LiveWeightKg: in.LiveWeightKg, CarcassWeightKg: in.CarcassWeightKg,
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

	// canli ve teslim alinmis: gozlemler ve maliyetler degisebilir, agirlik degisemez
	received := intakeFrom(liveInput(), IntakeReceived, nil)
	in = InputFromIntake(received)
	if err := ApplyIntakePatch(&in, received, patchOf(t, `{"fat_class":"medium","slaughter_cost":"20.00"}`)); err != nil {
		t.Fatal(err)
	}
	if err := ApplyIntakePatch(&in, received, patchOf(t, `{"live_weight_kg":"51.000"}`)); !isConflict(err) {
		t.Fatalf("teslimden sonra agirlik degismemeli: %v", err)
	}

	// lotu olusmus: yalniz gozlemler ve not
	lot := "01a19b00-0000-7000-8000-0000000000bb"
	withLot := intakeFrom(carcassInput(), IntakeReceived, &lot)
	in = InputFromIntake(withLot)
	if err := ApplyIntakePatch(&in, withLot, patchOf(t, `{"note":"sag but ezik"}`)); err != nil {
		t.Fatal(err)
	}
	if err := ApplyIntakePatch(&in, withLot, patchOf(t, `{"transport_cost":"5.00"}`)); !isConflict(err) {
		t.Fatalf("lot olustuktan sonra maliyet degismemeli: %v", err)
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
	want := []string{"300.58", "319.75", "338.95", "13.08", "32.25", "51.45", "10.09", "11.5000", "11.5000", "11.5000"}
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
