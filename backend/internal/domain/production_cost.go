package domain

import (
	"github.com/shopspring/decimal"
)

// Gorev 1: dis hizmetle uretim maliyeti (EKP). ml/oracle/production_cost.py'nin Go karsiligi;
// dogruluk referansi docs/golden/production_cases.json (production_cost_test.go okur).
//
//	her maliyet satiri (hammadde ve hizmet) ayri ayri round2
//	material_cost = yuvarlanmis hammadde satirlari toplami
//	service_cost  = round2(faturalanan_adet x hizmet_birim_fiyati)
//	total_cost    = material_cost + service_cost
//	ekp_unit      = round4(total_cost / teslim_alinan_adet)
//	ekp_display   = round2(total_cost / teslim_alinan_adet)   (ekp_unit'ten ikinci yuvarlama YOK)
//
// Degerleme ekp_unit veya total_cost uzerinden yapilir; ekp_display x adet YANLISTIR.
//
// Faz III giderleri (her gider satiri ayri round2):
//
//	total_cost = herstellkosten_total = material_cost + service_cost + producer_expense_total
//	selbstkosten_total = herstellkosten_total + overhead_total  (genel gider stok degerine girmez)
//
// Lot birim maliyeti ekp_unit (= herstellkosten_unit) olarak kalir.

const (
	WarnInvoicedQtyMismatch = "INVOICED_QTY_MISMATCH"
)

var materialCategories = map[string]bool{"meat": true, "spice": true, "casing": true, "other": true}

const (
	ExpenseGroupProducer = "producer"
	ExpenseGroupOverhead = "overhead"
)

// ExpenseCategories gider grubuna gore izinli kategoriler (gorev dosyasi Bolum 3.1).
var ExpenseCategories = map[string]map[string]bool{
	ExpenseGroupProducer: {"spice": true, "casing": true, "packaging": true, "label": true, "labor": true, "other_producer": true},
	ExpenseGroupOverhead: {
		"transport_out": true, "transport_in": true, "receiving_qc": true, "storage_cooling": true, "order_processing": true,
		"invoicing_accounting": true, "sales": true, "general_admin": true, "other_overhead": true,
	},
}

// ExpenseLine uretim emrinin kalemli bir gideri (tutar EUR).
type ExpenseLine struct {
	Category    string
	Description string
	Amount      decimal.Decimal
}

type MaterialLot struct {
	Name     string
	Category string // meat|spice|casing|other
	Quantity decimal.Decimal
	UnitCost decimal.Decimal
}

type ProductionInput struct {
	Lots             []MaterialLot
	DeliveredQty     decimal.Decimal
	ServiceUnitPrice decimal.Decimal
	InvoicedQty      *decimal.Decimal // nil: teslim alinan adede esit
	SalePrice        *decimal.Decimal
	UnitWeightKg     *decimal.Decimal // nil: kg bazli verim alanlari null doner
	ProducerExpenses []ExpenseLine
	OverheadExpenses []ExpenseLine
	// ActualOutputWeightKg verilirse output_kg odur; yoksa adet x unit_weight_kg.
	ActualOutputWeightKg *decimal.Decimal
}

// ProductionResult JSON sozlesmesidir (golden "expected" ile ayni anahtarlar).
// Decimal'ler sabit noktali string'dir; olmayan deger null.
type ProductionResult struct {
	LotLines         []LotLineResult `json:"lot_lines"`
	MaterialCost     string          `json:"material_cost"`
	ServiceCost      string          `json:"service_cost"`
	TotalCost        string          `json:"total_cost"`
	DeliveredQty     string          `json:"delivered_qty"`
	InvoicedQty      string          `json:"invoiced_qty"`
	EkpUnit          string          `json:"ekp_unit"`
	EkpDisplay       string          `json:"ekp_display"`
	UnitWeightKg     *string         `json:"unit_weight_kg"`
	OutputKg         *string         `json:"output_kg"`
	EkpPerKg         *string         `json:"ekp_per_kg"`
	InputKgTotal     string          `json:"input_kg_total"`
	YieldInputPct    *string         `json:"yield_input_pct"`
	YieldMeatRatio   *string         `json:"yield_meat_ratio"`
	SalePrice        *string         `json:"sale_price"`
	Revenue          *string         `json:"revenue"`
	GrossProfitUnit  *string         `json:"gross_profit_unit"`
	GrossProfitTotal *string         `json:"gross_profit_total"`
	MarginPct        *string         `json:"margin_pct"`
	Warnings         []string        `json:"warnings"`

	ProducerExpenseLines []ExpenseLineResult `json:"producer_expense_lines"`
	ProducerExpenseTotal string              `json:"producer_expense_total"`
	HerstellkostenTotal  string              `json:"herstellkosten_total"`
	HerstellkostenUnit   string              `json:"herstellkosten_unit"`
	HerstellkostenDisp   string              `json:"herstellkosten_display"`
	OverheadLines        []ExpenseLineResult `json:"overhead_lines"`
	OverheadTotal        string              `json:"overhead_total"`
	OverheadUnit         string              `json:"overhead_unit"`
	OverheadDisplay      string              `json:"overhead_display"`
	SelbstkostenTotal    string              `json:"selbstkosten_total"`
	SelbstkostenUnit     string              `json:"selbstkosten_unit"`
	SelbstkostenDisplay  string              `json:"selbstkosten_display"`
	ActualOutputWeightKg *string             `json:"actual_output_weight_kg"`
	DryingLossKg         *string             `json:"drying_loss_kg"`
	NetProfitUnit        *string             `json:"net_profit_unit"`
	NetProfitTotal       *string             `json:"net_profit_total"`
	NetMarginPct         *string             `json:"net_margin_pct"`
}

type ExpenseLineResult struct {
	Category    string `json:"category"`
	Description string `json:"description"`
	Amount      string `json:"amount"`
}

func expenseLines(group string, in []ExpenseLine) ([]ExpenseLineResult, decimal.Decimal, error) {
	out := make([]ExpenseLineResult, len(in))
	total := decimal.Zero
	for i, e := range in {
		if !ExpenseCategories[group][e.Category] {
			return nil, total, Invalid("gecersiz gider kategorisi: %s", e.Category)
		}
		if e.Amount.IsNegative() {
			return nil, total, Invalid("gider tutari negatif olamaz")
		}
		a := Round2(e.Amount)
		out[i] = ExpenseLineResult{Category: e.Category, Description: e.Description, Amount: fix(a, 2)}
		total = total.Add(a)
	}
	return out, total, nil
}

type LotLineResult struct {
	Name   string `json:"name"`
	Amount string `json:"amount"`
}

// Fixed, d'yi ondalik basamak sayisini koruyarak yazar ("85", "1.000"); Python format(x,'f') karsiligi.
func fixed(d decimal.Decimal) string {
	places := -d.Exponent()
	if places < 0 {
		places = 0
	}
	return d.StringFixed(places)
}

func fixedPtr(d *decimal.Decimal) *string {
	if d == nil {
		return nil
	}
	s := fixed(*d)
	return &s
}

func fix(d decimal.Decimal, places int32) string { return d.StringFixed(places) }

func fixP(d decimal.Decimal, places int32) *string {
	s := fix(d, places)
	return &s
}

func CalculateProductionCost(in ProductionInput) (ProductionResult, error) {
	var zero ProductionResult
	if !in.DeliveredQty.IsPositive() {
		return zero, Invalid("teslim alinan adet sifirdan buyuk olmali")
	}
	if in.ServiceUnitPrice.IsNegative() {
		return zero, Invalid("hizmet birim fiyati negatif olamaz")
	}
	if in.UnitWeightKg != nil && !in.UnitWeightKg.IsPositive() {
		return zero, Invalid("unit_weight_kg sifirdan buyuk olmali")
	}
	if in.ActualOutputWeightKg != nil && !in.ActualOutputWeightKg.IsPositive() {
		return zero, Invalid("actual_output_weight_kg sifirdan buyuk olmali")
	}
	for _, l := range in.Lots {
		if !materialCategories[l.Category] {
			return zero, Invalid("gecersiz kategori: %s", l.Category)
		}
		if l.Quantity.IsNegative() || l.UnitCost.IsNegative() {
			return zero, Invalid("miktar ve birim maliyet negatif olamaz")
		}
	}
	invoiced := in.DeliveredQty
	if in.InvoicedQty != nil {
		invoiced = *in.InvoicedQty
	}
	if invoiced.IsNegative() {
		return zero, Invalid("faturalanan adet negatif olamaz")
	}

	// Her satir ayri yuvarlanir; toplamlar yuvarlanmis satirlarin toplamidir.
	lines := make([]LotLineResult, len(in.Lots))
	material := decimal.Zero
	inputKg, meatKg := decimal.Zero, decimal.Zero
	for i, l := range in.Lots {
		amount := LineTotal(l.Quantity, l.UnitCost)
		lines[i] = LotLineResult{Name: l.Name, Amount: fix(amount, 2)}
		material = material.Add(amount)
		inputKg = inputKg.Add(l.Quantity)
		if l.Category == "meat" {
			meatKg = meatKg.Add(l.Quantity)
		}
	}
	service := LineTotal(invoiced, in.ServiceUnitPrice)
	producerLines, producer, err := expenseLines(ExpenseGroupProducer, in.ProducerExpenses)
	if err != nil {
		return zero, err
	}
	overheadLines, overhead, err := expenseLines(ExpenseGroupOverhead, in.OverheadExpenses)
	if err != nil {
		return zero, err
	}
	total := material.Add(service).Add(producer) // = Herstellkosten
	selbst := total.Add(overhead)

	res := ProductionResult{
		LotLines:     lines,
		MaterialCost: fix(material, 2),
		ServiceCost:  fix(service, 2),
		TotalCost:    fix(total, 2),
		DeliveredQty: fixed(in.DeliveredQty),
		InvoicedQty:  fixed(invoiced),
		EkpUnit:      fix(total.DivRound(in.DeliveredQty, 4), 4),
		EkpDisplay:   fix(total.DivRound(in.DeliveredQty, 2), 2),
		UnitWeightKg: fixedPtr(in.UnitWeightKg),
		InputKgTotal: fix(inputKg, 3),
		Warnings:     []string{},

		ProducerExpenseLines: producerLines,
		ProducerExpenseTotal: fix(producer, 2),
		HerstellkostenTotal:  fix(total, 2),
		HerstellkostenUnit:   fix(total.DivRound(in.DeliveredQty, 4), 4),
		HerstellkostenDisp:   fix(total.DivRound(in.DeliveredQty, 2), 2),
		OverheadLines:        overheadLines,
		OverheadTotal:        fix(overhead, 2),
		OverheadUnit:         fix(overhead.DivRound(in.DeliveredQty, 4), 4),
		OverheadDisplay:      fix(overhead.DivRound(in.DeliveredQty, 2), 2),
		SelbstkostenTotal:    fix(selbst, 2),
		SelbstkostenUnit:     fix(selbst.DivRound(in.DeliveredQty, 4), 4),
		SelbstkostenDisplay:  fix(selbst.DivRound(in.DeliveredQty, 2), 2),
	}
	if in.ActualOutputWeightKg != nil {
		res.ActualOutputWeightKg = fixP(*in.ActualOutputWeightKg, 3)
	}
	if !invoiced.Equal(in.DeliveredQty) {
		res.Warnings = append(res.Warnings, WarnInvoicedQtyMismatch)
	}

	// Verim: tartilan agirlik verilmisse o, yoksa adet x unit_weight_kg.
	var outputKgPtr *decimal.Decimal
	if in.ActualOutputWeightKg != nil {
		outputKgPtr = in.ActualOutputWeightKg
	} else if in.UnitWeightKg != nil {
		o := in.DeliveredQty.Mul(*in.UnitWeightKg)
		outputKgPtr = &o
	}
	if outputKgPtr != nil {
		outputKg := *outputKgPtr
		res.DryingLossKg = fixP(Round3(inputKg.Sub(outputKg)), 3)
		res.OutputKg = fixP(outputKg, 3)
		res.EkpPerKg = fixP(total.DivRound(outputKg, 4), 4)
		if inputKg.IsPositive() {
			res.YieldInputPct = fixP(outputKg.Mul(decimal.NewFromInt(100)).DivRound(inputKg, 2), 2)
		}
		if meatKg.IsPositive() {
			res.YieldMeatRatio = fixP(outputKg.DivRound(meatKg, 4), 4)
		}
	}

	// Satis (ciro, kar, marj) teslim alinan adet uzerinden.
	if in.SalePrice != nil {
		if in.SalePrice.IsNegative() {
			return zero, Invalid("satis fiyati negatif olamaz")
		}
		revenue := Round2(in.SalePrice.Mul(in.DeliveredQty))
		profitTotal := revenue.Sub(total)
		res.SalePrice = fixedPtr(in.SalePrice)
		res.Revenue = fixP(revenue, 2)
		// birim kar = satis - total/adet, tam hassasiyette tek yuvarlama
		res.GrossProfitUnit = fixP(in.SalePrice.Mul(in.DeliveredQty).Sub(total).DivRound(in.DeliveredQty, 4), 4)
		res.GrossProfitTotal = fixP(profitTotal, 2)
		if revenue.IsPositive() {
			res.MarginPct = fixP(profitTotal.Mul(decimal.NewFromInt(100)).DivRound(revenue, 2), 2)
		}
		netTotal := revenue.Sub(selbst)
		res.NetProfitUnit = fixP(in.SalePrice.Mul(in.DeliveredQty).Sub(selbst).DivRound(in.DeliveredQty, 4), 4)
		res.NetProfitTotal = fixP(netTotal, 2)
		if revenue.IsPositive() {
			res.NetMarginPct = fixP(netTotal.Mul(decimal.NewFromInt(100)).DivRound(revenue, 2), 2)
		}
	}
	return res, nil
}
