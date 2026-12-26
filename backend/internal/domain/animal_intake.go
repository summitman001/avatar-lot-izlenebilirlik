package domain

import (
	"bytes"
	"encoding/json"
	"sort"
	"time"

	"github.com/shopspring/decimal"
)

// Package domain (animal_intake.go): hayvan giris fisi (canli veya kesilmis alim, tartiya dayali) ve
// parcalama tahmininin saf kurallari. Sozlesme: docs/hayvan-girisi-gorev-dosyasi.md, Bolum 4.

const (
	IntakeModeLive    = "live"
	IntakeModeCarcass = "carcass"

	IntakeDraft       = "draft"
	IntakeReceived    = "received"
	IntakeSlaughtered = "slaughtered"
	IntakeCancelled   = "cancelled"

	CarcassHot  = "hot"
	CarcassCold = "cold"

	PriceBasisPerKg   = "per_kg"
	PriceBasisPerHead = "per_head"

	SpeciesLamb = "lamb"
	SpeciesBeef = "beef"

	CarcassKindBoneIn   = "bone_in"
	CarcassKindBoneless = "boneless"

	// Tahminde kullanilan agirligin kaynagi (forecast.inputs.weight_basis).
	WeightBasisCarcassGiven    = "carcass_given"
	WeightBasisLive            = "live"
	WeightBasisCarcassMeasured = "carcass_measured"
)

var (
	intakeModes   = set(IntakeModeLive, IntakeModeCarcass)
	intakeSpecies = set(SpeciesLamb, SpeciesBeef)
	carcassKinds  = set(CarcassKindBoneIn, CarcassKindBoneless)
	priceBases    = set(PriceBasisPerKg, PriceBasisPerHead)
	carcassStates = set(CarcassHot, CarcassCold)
	animalSexes   = set("male", "female")
	ageClasses    = set("young", "yearling", "adult")
	fatClasses    = set("lean", "medium", "fat")

	// CutTypes urun kesim tipi kumesi (item.cut_type); parca anahtarlari ML'inkilerle ayni.
	// dana_* dana parcasinin tahmin grubudur (onek, kuzu stok haritasina karismasini onler).
	CutTypes = set("but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire", "sucuk", "other",
		"dana_bonfile", "dana_antrikot", "dana_roastbeef", "dana_but", "dana_dos", "dana_kaburga",
		"dana_onkol", "dana_boyun", "dana_kiymalik", "dana_kemik_fire")

	// CarcassRegions kasap semasinda bolgesi olan parcalar (kiyma ve fire bolge degildir).
	CarcassRegions = set("gerdan", "kol", "sirt", "kaburga", "but")

	// BeefCarcassRegions dana kasap semasinda bolgesi olan parcalar (kiymalik ve kemik_fire bolge degildir).
	BeefCarcassRegions = set("boyun", "onkol", "antrikot", "roastbeef", "bonfile", "kaburga", "dos", "but")

	// IntakeParts tahminde koyun parcalarinin sabit sirasi (ml/app/datasets.py CUTTING_PARTS ile ayni).
	IntakeParts = []string{"but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"}

	// BeefIntakeParts tahminde dana parcalarinin sabit sirasi (Faz IV sozlesme Bolum 3.1).
	BeefIntakeParts = []string{"bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik", "kemik_fire"}

	// HotToColdShrink sicak karkasin soguma firesi: soguk esdegeri = sicak x (1 - 0.02).
	HotToColdShrink = decimal.RequireFromString("0.02")

	// SpeciesCarcassItemCode turun alis lotunda kullanilan karkas urunu (varsayilan).
	SpeciesCarcassItemCode = map[string]string{"lamb": "KUZU-BUTUN", "beef": "TOSUN-KEMIKLI"}

	maxLiveWeightKg    = decimal.NewFromInt(3000)
	maxCarcassWeightKg = decimal.NewFromInt(2000)
)

// IntakePartsFor ture gore tahmin parca sirasini doner.
func IntakePartsFor(species string) []string {
	if species == SpeciesBeef {
		return BeefIntakeParts
	}
	return IntakeParts
}

// BeefCutPrefix dana tahmin gruplarinin item.cut_type oneki.
const BeefCutPrefix = "dana_"

// CarcassRegionsFor ture gore kasap semasinda bolgesi olan parcalari doner.
func CarcassRegionsFor(species string) map[string]bool {
	if species == SpeciesBeef {
		return BeefCarcassRegions
	}
	return CarcassRegions
}

// IsWastePart fire veya kemik_fire parcasini tanimlar (maliyet almaz, satis degeri 0).
func IsWastePart(part string) bool {
	return part == "fire" || part == "kemik_fire"
}

// CarcassItemCode tur ve karkas tipine gore alis lotunda kullanilan karkas urun kodunu doner.
func CarcassItemCode(species string, carcassKind *string) string {
	if species == SpeciesBeef {
		if carcassKind != nil && *carcassKind == CarcassKindBoneless {
			return "TOSUN-KEMIKSIZ"
		}
		return "TOSUN-KEMIKLI"
	}
	return "KUZU-BUTUN"
}

// RecipeAnimalType tur ve karkas tipine gore cutting_recipe.animal_type degerini doner.
func RecipeAnimalType(species string, carcassKind *string) string {
	if species == SpeciesBeef {
		if carcassKind != nil && *carcassKind == CarcassKindBoneless {
			return "beef_boneless"
		}
		return "beef_bone_in"
	}
	return SpeciesLamb
}

// AutoLotPrefix tur icin otomatik lot numarasi onekini doner (KZ-YYYY-NNN / DN-YYYY-NNN).
func AutoLotPrefix(species string) string {
	if species == SpeciesBeef {
		return "DN"
	}
	return "KZ"
}

// AnimalIntake GET /animal-intakes(/{id}) gorunumu. Toplamlar sunucuda hesaplanir; lot, alis fisi ve
// parcalama emri alanlari ilgili kayitlar olusunca dolar.
type AnimalIntake struct {
	ID                string     `json:"id"`
	IntakeNo          string     `json:"intake_no"`
	Mode              string     `json:"mode"`
	Status            string     `json:"status"`
	Species           string     `json:"species"`
	CarcassKind       *string    `json:"carcass_kind"`
	SupplierID        string     `json:"supplier_id"`
	SupplierName      string     `json:"supplier_name"`
	InvoiceNo         *string    `json:"invoice_no"`
	ManualLotNo       *string    `json:"manual_lot_no"`
	WeighedAt         time.Time  `json:"weighed_at"`
	SlaughteredAt     *time.Time `json:"slaughtered_at"`
	LiveWeightKg      *Qty       `json:"live_weight_kg"`
	CarcassWeightKg   *Qty       `json:"carcass_weight_kg"`
	CarcassState      *string    `json:"carcass_state"`
	PriceBasis        string     `json:"price_basis"`
	UnitPrice         Amount     `json:"unit_price"`
	TotalPrice        Money      `json:"total_price"`
	TransportCost     *Money     `json:"transport_cost"`
	SlaughterCost     *Money     `json:"slaughter_cost"`
	TotalCost         Money      `json:"total_cost"`
	Sex               *string    `json:"sex"`
	AgeClass          *string    `json:"age_class"`
	FatClass          *string    `json:"fat_class"`
	LotID             *string    `json:"lot_id"`
	LotNo             *string    `json:"lot_no"`
	PurchaseReceiptID *string    `json:"purchase_receipt_id"`
	PurchaseDocNo     *string    `json:"purchase_doc_no"`
	CuttingOrderID    *string    `json:"cutting_order_id"`
	CuttingOrderNo    *string    `json:"cutting_order_no"`
	Note              *string    `json:"note"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// AnimalIntakeInput fisin kullanicinin girdigi alanlari: POST govdesi ve PATCH sonrasi birlesik hal.
// Durum, toplamlar ve baglantilar istemciden gelmez.
type AnimalIntakeInput struct {
	ID              *string    `json:"id"`
	Mode            string     `json:"mode"`
	Species         string     `json:"species"`
	CarcassKind     *string    `json:"carcass_kind"`
	SupplierID      string     `json:"supplier_id"`
	InvoiceNo       *string    `json:"invoice_no"`
	ManualLotNo     *string    `json:"manual_lot_no"`
	WeighedAt       *time.Time `json:"weighed_at"`
	LiveWeightKg    *Qty       `json:"live_weight_kg"`
	CarcassWeightKg *Qty       `json:"carcass_weight_kg"`
	CarcassState    *string    `json:"carcass_state"`
	PriceBasis      string     `json:"price_basis"`
	UnitPrice       *Amount    `json:"unit_price"`
	TransportCost   *Money     `json:"transport_cost"`
	SlaughterCost   *Money     `json:"slaughter_cost"`
	Sex             *string    `json:"sex"`
	AgeClass        *string    `json:"age_class"`
	FatClass        *string    `json:"fat_class"`
	Note            *string    `json:"note"`
}

// Validate olusturma (POST) kurallaridir.
func (in *AnimalIntakeInput) Validate() error { return in.ValidateFor(IntakeDraft) }

// ValidateFor alan kurallarini fisin durumuyla birlikte uygular: canli fiste karkas alanlari ancak
// kesimden sonra (slaughtered) doludur.
func (in *AnimalIntakeInput) ValidateFor(status string) error {
	if in.ID != nil {
		id, err := ParseID(*in.ID)
		if err != nil {
			return Invalid("id: %s", err)
		}
		in.ID = &id
	}
	if err := oneOf("mode", in.Mode, intakeModes); err != nil {
		return err
	}
	if err := oneOf("species", in.Species, intakeSpecies); err != nil {
		return err
	}
	trimPtr(&in.CarcassKind)
	if in.Species == SpeciesLamb {
		if in.CarcassKind != nil {
			return Invalid("lamb turunde carcass_kind bos olmalidir")
		}
	} else if in.Species == SpeciesBeef {
		if in.CarcassKind == nil {
			k := CarcassKindBoneIn
			in.CarcassKind = &k
		} else if err := oneOf("carcass_kind", *in.CarcassKind, carcassKinds); err != nil {
			return err
		}
	}
	if _, err := ParseID(in.SupplierID); err != nil {
		return Invalid("supplier_id: %s", err)
	}
	trimPtr(&in.InvoiceNo)
	if in.InvoiceNo != nil && len(*in.InvoiceNo) > 60 {
		return Invalid("invoice_no en fazla 60 karakter olabilir")
	}
	trimPtr(&in.ManualLotNo)
	if in.ManualLotNo != nil && len(*in.ManualLotNo) > 40 {
		return Invalid("manual_lot_no en fazla 40 karakter olabilir")
	}
	if in.WeighedAt == nil || in.WeighedAt.IsZero() {
		return Invalid("weighed_at zorunlu")
	}

	carcassMeasured := in.Mode == IntakeModeCarcass || status == IntakeSlaughtered
	switch in.Mode {
	case IntakeModeLive:
		if err := weightRule("live_weight_kg", in.LiveWeightKg, maxLiveWeightKg); err != nil {
			return err
		}
		if !carcassMeasured && in.CarcassWeightKg != nil {
			return Invalid("canli fiste carcass_weight_kg kesimden once girilmez")
		}
		if !carcassMeasured && in.CarcassState != nil {
			return Invalid("canli fiste carcass_state kesimden once girilmez")
		}
	case IntakeModeCarcass:
		if in.LiveWeightKg != nil {
			return Invalid("kesilmis fiste live_weight_kg girilmez")
		}
		if in.SlaughterCost != nil {
			return Invalid("kesilmis fiste slaughter_cost girilmez")
		}
	}
	if carcassMeasured {
		if err := weightRule("carcass_weight_kg", in.CarcassWeightKg, maxCarcassWeightKg); err != nil {
			return err
		}
		if in.CarcassState == nil {
			return Invalid("carcass_state zorunlu")
		}
		if err := oneOf("carcass_state", *in.CarcassState, carcassStates); err != nil {
			return err
		}
	}

	if err := oneOf("price_basis", in.PriceBasis, priceBases); err != nil {
		return err
	}
	if in.UnitPrice == nil {
		return Invalid("unit_price zorunlu")
	}
	if in.UnitPrice.IsNegative() {
		return Invalid("unit_price negatif olamaz")
	}
	if in.TransportCost != nil && in.TransportCost.IsNegative() {
		return Invalid("transport_cost negatif olamaz")
	}
	if in.SlaughterCost != nil && in.SlaughterCost.IsNegative() {
		return Invalid("slaughter_cost negatif olamaz")
	}
	for field, v := range map[string]struct {
		p       *string
		allowed map[string]bool
	}{"sex": {in.Sex, animalSexes}, "age_class": {in.AgeClass, ageClasses}, "fat_class": {in.FatClass, fatClasses}} {
		if v.p != nil {
			if err := oneOf(field, *v.p, v.allowed); err != nil {
				return err
			}
		}
	}
	trimPtr(&in.Note)
	if in.Note != nil && len(*in.Note) > 500 {
		return Invalid("note en fazla 500 karakter olabilir")
	}
	return nil
}

func weightRule(field string, q *Qty, max decimal.Decimal) error {
	if q == nil {
		return Invalid("%s zorunlu", field)
	}
	if !q.IsPositive() {
		return Invalid("%s sifirdan buyuk olmali", field)
	}
	if q.GreaterThan(max) {
		return Invalid("%s en fazla %s kg olabilir", field, max.String())
	}
	return nil
}

// Totals alis tutarini ve toplam maliyeti hesaplar (Bolum 4.3). Kg basina fiyat canli fiste canli
// agirliga, kesilmis fiste karkas agirligina uygulanir. Validate'ten gecmis girdi bekler.
func (in AnimalIntakeInput) Totals() (totalPrice, totalCost decimal.Decimal) {
	unit := in.UnitPrice.Decimal
	if in.PriceBasis == PriceBasisPerHead {
		totalPrice = Round2(unit)
	} else {
		weight := decimal.Zero
		if in.Mode == IntakeModeLive && in.LiveWeightKg != nil {
			weight = in.LiveWeightKg.Decimal
		} else if in.CarcassWeightKg != nil {
			weight = in.CarcassWeightKg.Decimal
		}
		totalPrice = LineTotal(weight, unit)
	}
	totalCost = totalPrice
	if in.TransportCost != nil {
		totalCost = totalCost.Add(in.TransportCost.Decimal)
	}
	if in.SlaughterCost != nil {
		totalCost = totalCost.Add(in.SlaughterCost.Decimal)
	}
	return totalPrice, Round2(totalCost)
}

// ColdEquivalentKg sicak karkas agirligini soguk esdegerine cevirir; soguk karkas aynen doner.
func ColdEquivalentKg(weight decimal.Decimal, state string) decimal.Decimal {
	if state == CarcassHot {
		return Round3(weight.Mul(decimal.NewFromInt(1).Sub(HotToColdShrink)))
	}
	return weight
}

// InputFromIntake kayitli fisin duzenlenebilir alanlarini girdiye kopyalar (PATCH'in baslangici).
func InputFromIntake(a AnimalIntake) AnimalIntakeInput {
	unit := a.UnitPrice
	weighed := a.WeighedAt
	return AnimalIntakeInput{
		Mode: a.Mode, Species: a.Species, CarcassKind: a.CarcassKind, SupplierID: a.SupplierID,
		InvoiceNo: a.InvoiceNo, ManualLotNo: a.ManualLotNo, WeighedAt: &weighed,
		LiveWeightKg: a.LiveWeightKg, CarcassWeightKg: a.CarcassWeightKg, CarcassState: a.CarcassState,
		PriceBasis: a.PriceBasis, UnitPrice: &unit, TransportCost: a.TransportCost, SlaughterCost: a.SlaughterCost,
		Sex: a.Sex, AgeClass: a.AgeClass, FatClass: a.FatClass, Note: a.Note,
	}
}

var (
	intakeObservationFields  = set("sex", "age_class", "fat_class", "note")
	intakeLiveReceivedFields = set("sex", "age_class", "fat_class", "note", "transport_cost", "slaughter_cost", "manual_lot_no")
	intakeDraftFields        = set("species", "carcass_kind", "supplier_id", "invoice_no", "manual_lot_no", "weighed_at", "live_weight_kg",
		"carcass_weight_kg", "carcass_state", "price_basis", "unit_price", "transport_cost", "slaughter_cost",
		"sex", "age_class", "fat_class", "note")
)

// IsKnownIntakeField PATCH govdesinde taninan alan mi (taninmayan alan 400 doner).
func IsKnownIntakeField(name string) bool {
	return intakeDraftFields[name] || name == "mode" || name == "id"
}

// intakePatchAllowed fisin durumunda PATCH ile degistirilebilecek alanlar (Bolum 4.3).
func intakePatchAllowed(a AnimalIntake) map[string]bool {
	switch {
	case a.Status == IntakeCancelled:
		return nil
	case a.LotID != nil:
		return intakeObservationFields
	case a.Mode == IntakeModeLive && a.Status == IntakeReceived:
		return intakeLiveReceivedFields
	case a.Status == IntakeDraft:
		return intakeDraftFields
	}
	return nil
}

// ApplyIntakePatch PATCH govdesini (alan -> ham JSON) girdiye uygular. Gonderilmeyen alan degismez,
// null gonderilen istege bagli alan bosaltilir. Durumda izinli olmayan alan 409 (Conflict) doner.
func ApplyIntakePatch(in *AnimalIntakeInput, a AnimalIntake, patch map[string]json.RawMessage) error {
	allowed := intakePatchAllowed(a)
	keys := make([]string, 0, len(patch))
	for k := range patch {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if !allowed[k] {
			return Conflict("%s alani %s durumundaki fiste degistirilemez", k, a.Status)
		}
	}
	targets := map[string]any{
		"species": &in.Species, "carcass_kind": &in.CarcassKind, "supplier_id": &in.SupplierID,
		"invoice_no": &in.InvoiceNo, "manual_lot_no": &in.ManualLotNo,
		"weighed_at": &in.WeighedAt, "live_weight_kg": &in.LiveWeightKg, "carcass_weight_kg": &in.CarcassWeightKg,
		"carcass_state": &in.CarcassState, "price_basis": &in.PriceBasis, "unit_price": &in.UnitPrice,
		"transport_cost": &in.TransportCost, "slaughter_cost": &in.SlaughterCost, "sex": &in.Sex,
		"age_class": &in.AgeClass, "fat_class": &in.FatClass, "note": &in.Note,
	}
	for _, k := range keys {
		raw := patch[k]
		if _, isString := targets[k].(*string); isString && string(bytes.TrimSpace(raw)) == "null" {
			return Invalid("%s bos birakilamaz", k)
		}
		if err := json.Unmarshal(raw, targets[k]); err != nil {
			return Invalid("%s: %s", k, err)
		}
	}
	if _, hasKind := patch["carcass_kind"]; !hasKind && a.Species == SpeciesBeef && in.Species == SpeciesLamb {
		in.CarcassKind = nil
	}
	return nil
}

// ReceiveIntakeRequest POST /animal-intakes/{id}/receive: kesilmis fiste depo zorunlu, canli fiste bos.
type ReceiveIntakeRequest struct {
	WarehouseID *string `json:"warehouse_id"`
	LotNo       *string `json:"lot_no"`
}

func (r *ReceiveIntakeRequest) Validate() error {
	trimPtr(&r.LotNo)
	if r.LotNo != nil && len(*r.LotNo) > 40 {
		return Invalid("lot_no en fazla 40 karakter olabilir")
	}
	return nil
}

// SlaughterIntakeRequest POST /animal-intakes/{id}/slaughter: canli fisin kesimi ve karkas tartimi.
type SlaughterIntakeRequest struct {
	CarcassWeightKg *Qty       `json:"carcass_weight_kg"`
	CarcassState    *string    `json:"carcass_state"`
	SlaughteredAt   *time.Time `json:"slaughtered_at"`
	SlaughterCost   *Money     `json:"slaughter_cost"` // verilirse fisteki degerin yerine gecer
	WarehouseID     string     `json:"warehouse_id"`
	LotNo           *string    `json:"lot_no"`
}

func (r *SlaughterIntakeRequest) Validate() error {
	if err := weightRule("carcass_weight_kg", r.CarcassWeightKg, maxCarcassWeightKg); err != nil {
		return err
	}
	if r.CarcassState == nil {
		return Invalid("carcass_state zorunlu")
	}
	if err := oneOf("carcass_state", *r.CarcassState, carcassStates); err != nil {
		return err
	}
	if r.SlaughteredAt == nil || r.SlaughteredAt.IsZero() {
		return Invalid("slaughtered_at zorunlu")
	}
	if r.SlaughterCost != nil && r.SlaughterCost.IsNegative() {
		return Invalid("slaughter_cost negatif olamaz")
	}
	if _, err := ParseID(r.WarehouseID); err != nil {
		return Invalid("warehouse_id: %s", err)
	}
	trimPtr(&r.LotNo)
	if r.LotNo != nil && len(*r.LotNo) > 40 {
		return Invalid("lot_no en fazla 40 karakter olabilir")
	}
	return nil
}

// ---------------------------------------------------------------------------
// Parcalama tahmini (GET /animal-intakes/{id}/forecast)
// ---------------------------------------------------------------------------

type QtyRange struct {
	Low  Qty `json:"low"`
	Mid  Qty `json:"mid"`
	High Qty `json:"high"`
}

type AmountRange struct {
	Low  Amount `json:"low"`
	Mid  Amount `json:"mid"`
	High Amount `json:"high"`
}

type MoneyRange struct {
	Low  Money `json:"low"`
	Mid  Money `json:"mid"`
	High Money `json:"high"`
}

type CarcassForecast struct {
	QtyRange
	Source string `json:"source"` // given | predicted | measured
}

type ForecastInputs struct {
	Mode                string  `json:"mode"`
	Species             string  `json:"species"`
	CarcassKind         *string `json:"carcass_kind"`
	WeightBasis         string  `json:"weight_basis"`
	LiveWeightKg        *Qty    `json:"live_weight_kg"`
	CarcassWeightKg     *Qty    `json:"carcass_weight_kg"`
	CarcassState        *string `json:"carcass_state"`
	CarcassWeightColdKg *Qty    `json:"carcass_weight_cold_kg"`
	Sex                 *string `json:"sex"`
	AgeClass            *string `json:"age_class"`
	FatClass            *string `json:"fat_class"`
	SupplierID          string  `json:"supplier_id"`
	SupplierName        string  `json:"supplier_name"`
}

type ForecastPart struct {
	Part          string  `json:"part"`
	Region        *string `json:"region"`
	ItemID        string  `json:"item_id"`
	ItemCode      string  `json:"item_code"`
	ItemName      string  `json:"item_name"`
	KgLow         Qty     `json:"kg_low"`
	KgMid         Qty     `json:"kg_mid"`
	KgHigh        Qty     `json:"kg_high"`
	SalePrice     Amount  `json:"sale_price"`
	AllocatedCost Money   `json:"allocated_cost"`
	CostPerKg     Amount  `json:"cost_per_kg"`
}

type ForecastTotals struct {
	TotalCost          Money       `json:"total_cost"`
	EffectiveCostPerKg AmountRange `json:"effective_cost_per_kg"`
	Revenue            MoneyRange  `json:"revenue"`
	Profit             MoneyRange  `json:"profit"`
	MarginPctMid       Money       `json:"margin_pct_mid"`
}

type ForecastHistory struct {
	Cutting  int `json:"cutting"`
	Dressing int `json:"dressing"`
}

type ForecastModel struct {
	Name      string `json:"name"`
	Version   string `json:"version"`
	Coverage  string `json:"coverage"`
	Synthetic bool   `json:"synthetic"`
}

type AnimalIntakeForecast struct {
	IntakeID        string          `json:"intake_id"`
	ComputedAt      time.Time       `json:"computed_at"`
	Inputs          ForecastInputs  `json:"inputs"`
	UnknownFields   []string        `json:"unknown_fields"`
	SupplierHistory ForecastHistory `json:"supplier_history"`
	Carcass         CarcassForecast `json:"carcass"`
	DressingRatio   *AmountRange    `json:"dressing_ratio"`
	Parts           []ForecastPart  `json:"parts"`
	Totals          ForecastTotals  `json:"totals"`
	Model           ForecastModel   `json:"model"`
	Warnings        []string        `json:"warnings"`
}

// constrainedRevenue sabit/sinirli karkas agirligi kisiti (sum w_i = targetWeight) ve parca basina
// kg_low <= w_i <= kg_high altinda olasi minimum veya maksimum satisi (fire=0 dahil) hesaplar.
func constrainedRevenue(parts []ForecastPart, targetWeight decimal.Decimal, minimize bool) decimal.Decimal {
	type entry struct {
		span  decimal.Decimal
		price decimal.Decimal
	}
	entries := make([]entry, 0, len(parts))
	rev := decimal.Zero
	sumLow := decimal.Zero
	for _, p := range parts {
		low := p.KgLow.Decimal
		span := p.KgHigh.Decimal.Sub(low)
		if span.IsNegative() {
			span = decimal.Zero
		}
		price := decimal.Zero
		if !IsWastePart(p.Part) {
			price = p.SalePrice.Decimal
		}
		rev = rev.Add(low.Mul(price))
		sumLow = sumLow.Add(low)
		entries = append(entries, entry{span: span, price: price})
	}
	rem := targetWeight.Sub(sumLow)
	if rem.IsPositive() {
		sort.SliceStable(entries, func(i, j int) bool {
			if minimize {
				return entries[i].price.Cmp(entries[j].price) < 0
			}
			return entries[i].price.Cmp(entries[j].price) > 0
		})
		for _, e := range entries {
			if !rem.IsPositive() {
				break
			}
			add := rem
			if e.span.LessThan(add) {
				add = e.span
			}
			rev = rev.Add(add.Mul(e.price))
			rem = rem.Sub(add)
		}
	}
	return Round2(rev)
}

// CompleteForecast maliyet dagitimini ve ciro/kar toplamlarini doldurur (Bolum 4.4). Dagitim orta
// agirliklar uzerinden AllocateCutting (deger yontemi) ile yapilir; girdi birim maliyeti
// round4(toplam maliyet / karkas.mid), beyan edilen toplam yok. Fire sifir deger alir. Ciro alt/ust
// sinirlari toplam karkas agirligi kisitini (sum w_i = W_karkas) koruyarak her parcayi [kg_low, kg_high]
// araliginda tutan en kotu ve en iyi dagilimlarin satis tutaridir.
func CompleteForecast(f *AnimalIntakeForecast, totalCost decimal.Decimal) error {
	totalCost = Round2(totalCost)
	parts := make([]Part, len(f.Parts))
	for i, p := range f.Parts {
		parts[i] = Part{Name: p.Part, Kg: p.KgMid.Decimal, ReferencePrice: p.SalePrice.Decimal, IsWaste: IsWastePart(p.Part)}
	}
	if !f.Carcass.Mid.IsPositive() {
		return Invalid("tahmini karkas sifirdan buyuk olmali")
	}
	unitCost := totalCost.DivRound(f.Carcass.Mid.Decimal, AmountScale)
	res, err := AllocateCutting(CuttingInput{
		InputWeightKg: f.Carcass.Mid.Decimal, Parts: parts, Method: MethodValue, UnitCostPerKg: &unitCost,
	})
	if err != nil {
		return err
	}
	revMid := decimal.Zero
	for i := range f.Parts {
		p := &f.Parts[i]
		alloc, err := decimal.NewFromString(res.Parts[i].AllocatedCost)
		if err != nil {
			return err
		}
		unit, err := decimal.NewFromString(res.Parts[i].UnitCost)
		if err != nil {
			return err
		}
		p.AllocatedCost, p.CostPerKg = NewMoney(alloc), NewAmount(unit)
		if IsWastePart(p.Part) {
			continue
		}
		revMid = revMid.Add(p.KgMid.Decimal.Mul(p.SalePrice.Decimal))
	}
	revMid = Round2(revMid)
	revLow := constrainedRevenue(f.Parts, f.Carcass.Low.Decimal, true)
	revHigh := constrainedRevenue(f.Parts, f.Carcass.High.Decimal, false)
	if revLow.GreaterThan(revMid) {
		revLow = revMid
	}
	if revHigh.LessThan(revMid) {
		revHigh = revMid
	}
	margin := decimal.Zero
	if revMid.IsPositive() {
		margin = revMid.Sub(totalCost).Mul(decimal.NewFromInt(100)).DivRound(revMid, 2)
	}
	perKg := func(carcass Qty) Amount {
		if !carcass.IsPositive() {
			return NewAmount(decimal.Zero)
		}
		return NewAmount(totalCost.DivRound(carcass.Decimal, 4))
	}
	f.Totals = ForecastTotals{
		TotalCost: NewMoney(totalCost),
		// dusuk maliyet yuksek karkastan gelir
		EffectiveCostPerKg: AmountRange{Low: perKg(f.Carcass.High), Mid: perKg(f.Carcass.Mid), High: perKg(f.Carcass.Low)},
		Revenue:            MoneyRange{Low: NewMoney(revLow), Mid: NewMoney(revMid), High: NewMoney(revHigh)},
		Profit: MoneyRange{
			Low: NewMoney(revLow.Sub(totalCost)), Mid: NewMoney(revMid.Sub(totalCost)), High: NewMoney(revHigh.Sub(totalCost)),
		},
		MarginPctMid: NewMoney(margin),
	}
	return nil
}
