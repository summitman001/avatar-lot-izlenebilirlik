package domain

import (
	"strings"

	"github.com/shopspring/decimal"
)

// Gorev 2: kuzu parcalama ve maliyet dagitimi. ml/oracle/cutting_allocation.py'nin Go karsiligi;
// dogruluk referansi docs/golden/cutting_cases.json (cutting_test.go okur). Kurallar docs/assumptions.md'de.
//
// Ozet:
//   - agirlik dengesi: balance_diff = giris - toplam(tum parcalar, fire ve yan urun dahil);
//     |fark| > 0.05 kg => WEIGHT_IMBALANCE ve closable=false
//   - hesaplanan toplam != beyan edilen toplam => PURCHASE_TOTAL_MISMATCH; cost_basis + resolution_note zorunlu,
//     yoksa MISMATCH_RESOLUTION_MISSING ve closable=false (gecici olarak hesaplanan uzerinden gosterilir)
//   - fire maliyet tasimaz; yan urun kendi satis degeri kadar tasir, kalan havuz ana parcalara dagitilir
//   - quantity: kg oraninda, value: kg x referans fiyat oraninda; toplam her zaman kaynaga esit (Distribute)
//   - manual: kg x manual_unit_cost; kalkulasyon farki alisin binde 2'sini asmiyorsa ana parcalara dagitilir,
//     asiyorsa ALLOCATION_TOTAL_MISMATCH ve closable=false

const (
	WarnWeightImbalance           = "WEIGHT_IMBALANCE"
	WarnPurchaseTotalMismatch     = "PURCHASE_TOTAL_MISMATCH"
	WarnMismatchResolutionMissing = "MISMATCH_RESOLUTION_MISSING"
	WarnAllocationTotalMismatch   = "ALLOCATION_TOTAL_MISMATCH"

	MethodQuantity = "quantity"
	MethodValue    = "value"
	MethodManual   = "manual"
	BasisComputed  = "computed"
	BasisDeclared  = "declared"
)

// WeightToleranceKg: bu degere kadar (dahil) agirlik farki kabul edilir. CuttingInput.ToleranceKg
// verilmezse kullanilir (calisan sistemde deger app_setting'den gelir).
var WeightToleranceKg = decimal.RequireFromString("0.05")

func ValidAllocationMethod(m string) bool {
	return m == MethodQuantity || m == MethodValue || m == MethodManual
}

type Part struct {
	Name           string
	Kg             decimal.Decimal
	ReferencePrice decimal.Decimal  // EUR/kg, maliyet dagitimi icin
	SalePrice      *decimal.Decimal // EUR/kg, yalniz satis degeri ve karda; nil => ReferencePrice
	IsWaste        bool
	IsByProduct    bool
	ManualUnitCost *decimal.Decimal // EUR/kg, yalniz manual yonteminde; nil => 0
}

func (p Part) role() string {
	switch {
	case p.IsWaste:
		return "waste"
	case p.IsByProduct:
		return "by_product"
	}
	return "main"
}

type CuttingInput struct {
	InputWeightKg  decimal.Decimal
	Parts          []Part
	Method         string           // quantity|value|manual
	ToleranceKg    *decimal.Decimal // nil => WeightToleranceKg
	UnitCostPerKg  *decimal.Decimal // hesaplanan toplam icin
	ComputedTotal  *decimal.Decimal // verilirse UnitCostPerKg yerine gecer (coklu girisli emir: lot toplamlari)
	DeclaredTotal  *decimal.Decimal // belgede beyan edilen toplam
	CostBasis      *string          // computed|declared; uyusmazlikta zorunlu
	ResolutionNote *string          // uyusmazlikta zorunlu
}

type CuttingPartResult struct {
	Name          string `json:"name"`
	Role          string `json:"role"`
	Kg            string `json:"kg"`
	YieldPct      string `json:"yield_pct"`
	AllocatedCost string `json:"allocated_cost"`
	UnitCost      string `json:"unit_cost"`
}

type AltPartResult struct {
	Name          string `json:"name"`
	AllocatedCost string `json:"allocated_cost"`
}

type AlternativeBasis struct {
	CostBasis      string          `json:"cost_basis"`
	TotalInputCost string          `json:"total_input_cost"`
	Parts          []AltPartResult `json:"parts"`
	TotalAllocated string          `json:"total_allocated"`
}

type CuttingResult struct {
	Method            string              `json:"method"`
	CostBasis         *string             `json:"cost_basis"`
	CostBasisUsed     string              `json:"cost_basis_used"`
	ResolutionNote    *string             `json:"resolution_note"`
	InputWeightKg     string              `json:"input_weight_kg"`
	ComputedTotalCost *string             `json:"computed_total_cost"`
	DeclaredTotalCost *string             `json:"declared_total_cost"`
	TotalInputCost    string              `json:"total_input_cost"`
	PartsWeightKg     string              `json:"parts_weight_kg"`
	BalanceDiffKg     string              `json:"balance_diff_kg"`
	Closable          bool                `json:"closable"`
	SellableKg        string              `json:"sellable_kg"`
	ByProductValue    string              `json:"by_product_value"`
	AllocationPool    string              `json:"allocation_pool"`
	Parts             []CuttingPartResult `json:"parts"`
	TotalAllocated    string              `json:"total_allocated"`
	AlternativeBasis  *AlternativeBasis   `json:"alternative_basis"`
	Warnings          []string            `json:"warnings"`

	// Parti karliligi ve verim
	TotalSaleValue            string  `json:"total_sale_value"`
	GrossProfit               string  `json:"gross_profit"`
	MarkupPct                 *string `json:"markup_pct"`
	MarginPct                 *string `json:"margin_pct"`
	YieldPct                  string  `json:"yield_pct"`
	FireKg                    string  `json:"fire_kg"`
	FirePct                   string  `json:"fire_pct"`
	EffectiveSellableUnitCost *string `json:"effective_sellable_unit_cost"`
	AllocationDiff            *string `json:"allocation_diff"` // yalniz manual: alis - girilen kalkulasyon toplami
}

// distributeCosts: (parca maliyetleri, ana parca havuzu, yan urun degeri toplami)
func distributeCosts(total decimal.Decimal, parts []Part, method string) ([]decimal.Decimal, decimal.Decimal, decimal.Decimal, error) {
	if method == MethodManual {
		return manualCosts(total, parts)
	}
	byProduct := map[int]decimal.Decimal{}
	byProductTotal := decimal.Zero
	var mainIdx []int
	for i, p := range parts {
		switch p.role() {
		case "by_product":
			v := LineTotal(p.Kg, p.ReferencePrice)
			byProduct[i] = v
			byProductTotal = byProductTotal.Add(v)
		case "main":
			mainIdx = append(mainIdx, i)
		}
	}
	pool := total.Sub(byProductTotal)
	if pool.IsNegative() {
		return nil, decimal.Zero, decimal.Zero, Invalid("yan urun degeri toplam maliyeti asiyor")
	}
	if len(mainIdx) == 0 {
		return nil, decimal.Zero, decimal.Zero, Invalid("en az bir ana parca gerekli")
	}
	weights := make([]decimal.Decimal, len(mainIdx))
	for k, i := range mainIdx {
		if method == MethodQuantity {
			weights[k] = parts[i].Kg
		} else {
			weights[k] = parts[i].Kg.Mul(parts[i].ReferencePrice)
		}
	}
	alloc, err := Distribute(pool, weights, 2)
	if err != nil {
		return nil, decimal.Zero, decimal.Zero, err
	}
	costs := make([]decimal.Decimal, len(parts))
	for i := range costs {
		costs[i] = decimal.Zero.Round(2) // fire: 0.00
	}
	for k, i := range mainIdx {
		costs[i] = alloc[k]
	}
	for i, v := range byProduct {
		costs[i] = v
	}
	return costs, pool, byProductTotal, nil
}

// manualDiffTolerance elle kalkulasyonda otomatik dagitilan farkin alis maliyetine orani. Gercek kalkulasyon
// tablolari kucuk bir farkla biter (31.719,39 EUR alista 1,40; 41.534,70 EUR alista 34,46).
// shortcut: sabit sinir, isletme baska bir sinir isterse agirlik toleransi gibi ayara tasinir.
var manualDiffTolerance = decimal.RequireFromString("0.002")

// manualLines girilen kalkulasyon tutarlari (kg x manual_unit_cost), fark dagitilmadan once.
func manualLines(parts []Part) []decimal.Decimal {
	lines := make([]decimal.Decimal, len(parts))
	for i, p := range parts {
		lines[i] = decimal.Zero.Round(2)
		if !p.IsWaste && p.ManualUnitCost != nil {
			lines[i] = LineTotal(p.Kg, *p.ManualUnitCost)
		}
	}
	return lines
}

// manualCosts: her ana ve yan urun parcasi kg x manual_unit_cost kadar tasir. Kucuk fark ana parcalara
// tutarlariyla orantili dagitilir; sinirin ustundeki farki cagiran ALLOCATION_TOTAL_MISMATCH ile bildirir.
func manualCosts(total decimal.Decimal, parts []Part) ([]decimal.Decimal, decimal.Decimal, decimal.Decimal, error) {
	costs := manualLines(parts)
	byProductTotal, mainTotal := decimal.Zero, decimal.Zero
	var mainIdx []int
	var mainCosts []decimal.Decimal
	for i, p := range parts {
		switch p.role() {
		case "by_product":
			byProductTotal = byProductTotal.Add(costs[i])
		case "main":
			mainIdx, mainCosts, mainTotal = append(mainIdx, i), append(mainCosts, costs[i]), mainTotal.Add(costs[i])
		}
	}
	if len(mainIdx) == 0 {
		return nil, decimal.Zero, decimal.Zero, Invalid("en az bir ana parca gerekli")
	}
	pool := total.Sub(byProductTotal)
	diff := pool.Sub(mainTotal)
	if !diff.IsZero() && diff.Abs().LessThanOrEqual(total.Mul(manualDiffTolerance)) && pool.IsPositive() && mainTotal.IsPositive() {
		alloc, err := Distribute(pool, mainCosts, 2)
		if err != nil {
			return nil, decimal.Zero, decimal.Zero, err
		}
		for k, i := range mainIdx {
			costs[i] = alloc[k]
		}
	}
	return costs, pool, byProductTotal, nil
}

// setMetrics parti karliligi ve verim alanlarini doldurur; dagitim yonteminden bagimsizdir.
func (r *CuttingResult) setMetrics(inputKg, totalCost decimal.Decimal, parts []Part, sellable decimal.Decimal) {
	hundred := decimal.NewFromInt(100)
	saleValue, fire := decimal.Zero, decimal.Zero
	for _, p := range parts {
		if p.IsWaste {
			fire = fire.Add(p.Kg)
			continue
		}
		price := p.ReferencePrice
		if p.SalePrice != nil {
			price = *p.SalePrice
		}
		saleValue = saleValue.Add(LineTotal(p.Kg, price))
	}
	profit := Round2(saleValue.Sub(totalCost))
	fire = Round3(fire)
	r.TotalSaleValue = fix(saleValue, 2)
	r.GrossProfit = fix(profit, 2)
	if totalCost.IsPositive() {
		s := fix(profit.Mul(hundred).DivRound(totalCost, 2), 2)
		r.MarkupPct = &s
	}
	if saleValue.IsPositive() {
		s := fix(profit.Mul(hundred).DivRound(saleValue, 2), 2)
		r.MarginPct = &s
	}
	r.YieldPct = fix(sellable.Mul(hundred).DivRound(inputKg, 2), 2)
	r.FireKg = fix(fire, 3)
	r.FirePct = fix(fire.Mul(hundred).DivRound(inputKg, 2), 2)
	if sellable.IsPositive() {
		s := fix(totalCost.DivRound(sellable, 4), 4)
		r.EffectiveSellableUnitCost = &s
	}
}

func sum(ds []decimal.Decimal) decimal.Decimal {
	s := decimal.Zero
	for _, d := range ds {
		s = s.Add(d)
	}
	return s
}

// CostBasisResolution: hesaplanan ve beyan edilen toplamdan PARCALAR BILINMEDEN de turetilebilen
// karar (hangi esas kullanilacak, uyusmazlik var mi, cozumlenmis mi). AllocateCutting bunu dagitim
// icin kullanir; repo/cutting.go da parcalama siparisi OLUSTURULURKEN (henuz fiili agirlik girilmeden)
// toplam maliyeti ve PURCHASE_TOTAL_MISMATCH/MISMATCH_RESOLUTION_MISSING uyarisini belirlemek icin
// AYNI fonksiyonu dogrudan cagirir.
type CostBasisResolution struct {
	Computed, Declared *decimal.Decimal
	TotalCost          decimal.Decimal
	BasisUsed          string
	Mismatch           bool
	Unresolved         bool
	Note               *string
	Warnings           []string
}

func ResolveCostBasis(unitCostPerKg, declaredTotal *decimal.Decimal, inputWeightKg decimal.Decimal, costBasis, resolutionNote *string) (CostBasisResolution, error) {
	var computed *decimal.Decimal
	if unitCostPerKg != nil {
		c := LineTotal(inputWeightKg, *unitCostPerKg)
		computed = &c
	}
	return ResolveCostBasisTotals(computed, declaredTotal, costBasis, resolutionNote)
}

// ResolveCostBasisTotals ResolveCostBasis'in hesaplanan toplami hazir alan halidir (birden fazla
// giris lotunda toplam, lot basina yuvarlanmis tutarlarin toplamidir).
func ResolveCostBasisTotals(computedTotal, declaredTotal *decimal.Decimal, costBasis, resolutionNote *string) (CostBasisResolution, error) {
	var zero CostBasisResolution
	if costBasis != nil && *costBasis != BasisComputed && *costBasis != BasisDeclared {
		return zero, Invalid("gecersiz maliyet esasi: %s", *costBasis)
	}
	var computed, declared *decimal.Decimal
	if computedTotal != nil {
		c := Round2(*computedTotal)
		computed = &c
	}
	if declaredTotal != nil {
		d := Round2(*declaredTotal)
		declared = &d
	}
	if computed == nil && declared == nil {
		return zero, Invalid("unit_cost_per_kg veya declared_total_cost gerekli")
	}
	totals := map[string]*decimal.Decimal{BasisComputed: computed, BasisDeclared: declared}

	mismatch := computed != nil && declared != nil && !computed.Equal(*declared)
	// Esas verilmemisse gecici olarak hesaplanan tutar (yoksa beyan) kullanilir.
	basisUsed := BasisDeclared
	if costBasis != nil {
		basisUsed = *costBasis
	} else if computed != nil {
		basisUsed = BasisComputed
	}
	if totals[basisUsed] == nil {
		return zero, Invalid("%s esasi icin gerekli girdi eksik", basisUsed)
	}

	var note *string
	if resolutionNote != nil {
		if n := strings.TrimSpace(*resolutionNote); n != "" {
			note = &n
		}
	}
	unresolved := mismatch && (costBasis == nil || note == nil)

	warnings := []string{}
	if mismatch {
		warnings = append(warnings, WarnPurchaseTotalMismatch)
	}
	if unresolved {
		warnings = append(warnings, WarnMismatchResolutionMissing)
	}

	return CostBasisResolution{
		Computed: computed, Declared: declared, TotalCost: *totals[basisUsed], BasisUsed: basisUsed,
		Mismatch: mismatch, Unresolved: unresolved, Note: note, Warnings: warnings,
	}, nil
}

func AllocateCutting(in CuttingInput) (CuttingResult, error) {
	var zero CuttingResult
	if !ValidAllocationMethod(in.Method) {
		return zero, Invalid("gecersiz yontem: %s", in.Method)
	}
	if !in.InputWeightKg.IsPositive() {
		return zero, Invalid("giris agirligi sifirdan buyuk olmali")
	}
	if len(in.Parts) == 0 {
		return zero, Invalid("en az bir parca gerekli")
	}
	for _, p := range in.Parts {
		if p.IsWaste && p.IsByProduct {
			return zero, Invalid("parca hem fire hem yan urun olamaz: %s", p.Name)
		}
		if p.Kg.IsNegative() || p.ReferencePrice.IsNegative() || (p.ManualUnitCost != nil && p.ManualUnitCost.IsNegative()) ||
			(p.SalePrice != nil && p.SalePrice.IsNegative()) {
			return zero, Invalid("negatif deger: %s", p.Name)
		}
	}

	var basis CostBasisResolution
	var err error
	if in.ComputedTotal != nil {
		basis, err = ResolveCostBasisTotals(in.ComputedTotal, in.DeclaredTotal, in.CostBasis, in.ResolutionNote)
	} else {
		basis, err = ResolveCostBasis(in.UnitCostPerKg, in.DeclaredTotal, in.InputWeightKg, in.CostBasis, in.ResolutionNote)
	}
	if err != nil {
		return zero, err
	}
	totals := map[string]*decimal.Decimal{BasisComputed: basis.Computed, BasisDeclared: basis.Declared}
	computed, declared := basis.Computed, basis.Declared
	mismatch, basisUsed, totalCost, note, unresolved, warnings := basis.Mismatch, basis.BasisUsed, basis.TotalCost, basis.Note, basis.Unresolved, basis.Warnings

	partsWeight := decimal.Zero
	sellable := decimal.Zero
	for _, p := range in.Parts {
		partsWeight = partsWeight.Add(p.Kg)
		if p.role() == "main" {
			sellable = sellable.Add(p.Kg)
		}
	}
	balanceDiff := in.InputWeightKg.Sub(partsWeight)
	tolerance := WeightToleranceKg
	if in.ToleranceKg != nil {
		tolerance = *in.ToleranceKg
	}
	balanced := balanceDiff.Abs().LessThanOrEqual(tolerance)
	if !balanced {
		warnings = append(warnings, WarnWeightImbalance)
	}

	costs, pool, byProductTotal, err := distributeCosts(totalCost, in.Parts, in.Method)
	if err != nil {
		return zero, err
	}
	totalAllocated := sum(costs)
	var allocationDiff *string
	allocated := true
	if in.Method == MethodManual {
		allocationDiff = fixP(totalCost.Sub(sum(manualLines(in.Parts))), 2)
		if !totalAllocated.Equal(totalCost) {
			allocated = false
			warnings = append(warnings, WarnAllocationTotalMismatch)
		}
	} else if !totalAllocated.Equal(totalCost) { // Distribute bunu garanti eder; savunma amacli
		return zero, Invalid("dagitim toplami maliyete esit olmali: %s != %s", totalAllocated, totalCost)
	}

	hundred := decimal.NewFromInt(100)
	parts := make([]CuttingPartResult, len(in.Parts))
	for i, p := range in.Parts {
		unit := decimal.Zero
		if p.Kg.IsPositive() {
			unit = costs[i].DivRound(p.Kg, 4)
		}
		parts[i] = CuttingPartResult{
			Name:          p.Name,
			Role:          p.role(),
			Kg:            fix(p.Kg, 3),
			YieldPct:      fix(p.Kg.Mul(hundred).DivRound(in.InputWeightKg, 2), 2),
			AllocatedCost: fix(costs[i], 2),
			UnitCost:      fix(unit, 4),
		}
	}

	var alt *AlternativeBasis
	if mismatch {
		other := BasisComputed
		if basisUsed == BasisComputed {
			other = BasisDeclared
		}
		altCosts, _, _, err := distributeCosts(*totals[other], in.Parts, in.Method)
		if err != nil {
			return zero, err
		}
		alt = &AlternativeBasis{
			CostBasis:      other,
			TotalInputCost: fix(*totals[other], 2),
			TotalAllocated: fix(sum(altCosts), 2),
			Parts:          make([]AltPartResult, len(in.Parts)),
		}
		for i, p := range in.Parts {
			alt.Parts[i] = AltPartResult{Name: p.Name, AllocatedCost: fix(altCosts[i], 2)}
		}
	}

	res := CuttingResult{
		Method:           in.Method,
		CostBasis:        in.CostBasis,
		CostBasisUsed:    basisUsed,
		ResolutionNote:   note,
		InputWeightKg:    fix(in.InputWeightKg, 3),
		TotalInputCost:   fix(totalCost, 2),
		PartsWeightKg:    fix(partsWeight, 3),
		BalanceDiffKg:    fix(balanceDiff, 3),
		Closable:         balanced && !unresolved && allocated,
		SellableKg:       fix(sellable, 3),
		ByProductValue:   fix(byProductTotal, 2),
		AllocationPool:   fix(pool, 2),
		Parts:            parts,
		TotalAllocated:   fix(totalAllocated, 2),
		AlternativeBasis: alt,
		Warnings:         warnings,
		AllocationDiff:   allocationDiff,
	}
	res.setMetrics(in.InputWeightKg, totalCost, in.Parts, sellable)
	if computed != nil {
		res.ComputedTotalCost = fixP(*computed, 2)
	}
	if declared != nil {
		res.DeclaredTotalCost = fixP(*declared, 2)
	}
	return res, nil
}
