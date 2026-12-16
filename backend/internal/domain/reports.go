package domain

import "time"

// Faz III raporlari (docs/faz3-eksikler-gorev-dosyasi.md Bolum 3.3). Tum tutarlar decimal string.

type ReportFilter struct {
	From, To   string // YYYY-MM-DD, ikisi de dahil
	AnimalType string
	SupplierID string
	ItemID     string
	Q          string
	Status     string
}

type LotProfitabilityItem struct {
	CuttingOrderID            string    `json:"cutting_order_id"`
	OrderNo                   string    `json:"order_no"`
	CutAt                     time.Time `json:"cut_at"`
	AnimalType                string    `json:"animal_type"`
	InputLotNos               []string  `json:"input_lot_nos"`
	SupplierNames             []string  `json:"supplier_names"`
	AllocationMethod          string    `json:"allocation_method"`
	InputWeightKg             string    `json:"input_weight_kg"`
	SellableKg                string    `json:"sellable_kg"`
	FireKg                    string    `json:"fire_kg"`
	YieldPct                  string    `json:"yield_pct"`
	PurchaseCost              string    `json:"purchase_cost"`
	TotalSaleValue            string    `json:"total_sale_value"`
	GrossProfit               string    `json:"gross_profit"`
	MarkupPct                 *string   `json:"markup_pct"`
	MarginPct                 *string   `json:"margin_pct"`
	EffectiveSellableUnitCost *string   `json:"effective_sellable_unit_cost"`
}

type LotProfitabilitySummary struct {
	OrderCount        int     `json:"order_count"`
	TotalInputKg      string  `json:"total_input_kg"`
	TotalSellableKg   string  `json:"total_sellable_kg"`
	TotalPurchaseCost string  `json:"total_purchase_cost"`
	TotalSaleValue    string  `json:"total_sale_value"`
	TotalGrossProfit  string  `json:"total_gross_profit"`
	AvgMarkupPct      *string `json:"avg_markup_pct"`
	AvgYieldPct       *string `json:"avg_yield_pct"`
}

type LotProfitabilityReport struct {
	Items   []LotProfitabilityItem  `json:"items"`
	Summary LotProfitabilitySummary `json:"summary"`
}

type YieldComparisonItem struct {
	CuttingOrderID string    `json:"cutting_order_id"`
	OrderNo        string    `json:"order_no"`
	CutAt          time.Time `json:"cut_at"`
	AnimalType     string    `json:"animal_type"`
	InputItemCode  string    `json:"input_item_code"`
	InputLotNos    []string  `json:"input_lot_nos"`
	SupplierNames  []string  `json:"supplier_names"`
	InputWeightKg  string    `json:"input_weight_kg"`
	SellableKg     string    `json:"sellable_kg"`
	FireKg         string    `json:"fire_kg"`
	YieldPct       string    `json:"yield_pct"`
	FirePct        string    `json:"fire_pct"`
	DiffFromAvgPct string    `json:"diff_from_avg_pct"`
}

type YieldComparisonSummary struct {
	OrderCount  int     `json:"order_count"`
	AvgYieldPct *string `json:"avg_yield_pct"`
	MinYieldPct *string `json:"min_yield_pct"`
	MaxYieldPct *string `json:"max_yield_pct"`
	AvgFirePct  *string `json:"avg_fire_pct"`
}

type YieldComparisonReport struct {
	Items   []YieldComparisonItem  `json:"items"`
	Summary YieldComparisonSummary `json:"summary"`
}

type ProductionCostItem struct {
	ProductionOrderID    string  `json:"production_order_id"`
	OrderNo              string  `json:"order_no"`
	Status               string  `json:"status"`
	ProductCode          string  `json:"product_code"`
	ProductName          string  `json:"product_name"`
	ProducerName         string  `json:"producer_name"`
	OutputLotNo          *string `json:"output_lot_no"`
	ReceivedQty          string  `json:"received_qty"`
	InputKgTotal         string  `json:"input_kg_total"`
	OutputKg             *string `json:"output_kg"`
	YieldInputPct        *string `json:"yield_input_pct"`
	MaterialCost         string  `json:"material_cost"`
	ServiceCost          string  `json:"service_cost"`
	ProducerExpenseTotal string  `json:"producer_expense_total"`
	HerstellkostenTotal  string  `json:"herstellkosten_total"`
	HerstellkostenDisp   string  `json:"herstellkosten_display"`
	OverheadTotal        string  `json:"overhead_total"`
	OverheadDisplay      string  `json:"overhead_display"`
	SelbstkostenTotal    string  `json:"selbstkosten_total"`
	SelbstkostenDisplay  string  `json:"selbstkosten_display"`
}

type ProductionCostSummary struct {
	OrderCount          int    `json:"order_count"`
	TotalReceivedQty    string `json:"total_received_qty"`
	TotalMaterialCost   string `json:"total_material_cost"`
	TotalProducerCost   string `json:"total_producer_cost"`
	TotalHerstellkosten string `json:"total_herstellkosten"`
	TotalOverhead       string `json:"total_overhead"`
	TotalSelbstkosten   string `json:"total_selbstkosten"`
}

type ProductionCostsReport struct {
	Items   []ProductionCostItem  `json:"items"`
	Summary ProductionCostSummary `json:"summary"`
}

type InventoryValuationItem struct {
	LotID         string `json:"lot_id"`
	LotNo         string `json:"lot_no"`
	ItemCode      string `json:"item_code"`
	ItemName      string `json:"item_name"`
	ItemType      string `json:"item_type"`
	WarehouseCode string `json:"warehouse_code"`
	UOM           string `json:"uom"`
	QtyOnHand     Qty    `json:"qty_on_hand"`
	UnitCost      Amount `json:"unit_cost"`
	TotalValue    Money  `json:"total_value"`
	ExpiryDate    *Date  `json:"expiry_date"`
	Status        string `json:"status"`
}

type InventoryValuationByType struct {
	ItemType   string `json:"item_type"`
	LotCount   int    `json:"lot_count"`
	TotalValue Money  `json:"total_value"`
}

type InventoryValuationSummary struct {
	LotCount   int                        `json:"lot_count"`
	TotalValue Money                      `json:"total_value"`
	ByItemType []InventoryValuationByType `json:"by_item_type"`
}

type InventoryValuationReport struct {
	AsOf    *string                   `json:"as_of"`
	Items   []InventoryValuationItem  `json:"items"`
	Summary InventoryValuationSummary `json:"summary"`
}
