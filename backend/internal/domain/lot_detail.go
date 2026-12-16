package domain

import "time"

// LotRootSummary lot detay ekraninda gosterilen kok (alis/hayvan) lotunun ozeti.
type LotRootSummary struct {
	ID                   string  `json:"id"`
	LotNo                string  `json:"lot_no"`
	ItemCode             string  `json:"item_code"`
	ItemName             string  `json:"item_name"`
	ReceivedOrProducedAt Date    `json:"received_or_produced_at"`
	SupplierName         *string `json:"supplier_name"`
	InvoiceNo            *string `json:"invoice_no"`
}

// LotAnimalOrigin bir lotun dogrudan veya geriye izleme atasindan gelen hayvan giris fisi.
type LotAnimalOrigin struct {
	IntakeID        string    `json:"intake_id"`
	IntakeNo        string    `json:"intake_no"`
	Species         string    `json:"species"`
	CarcassKind     *string   `json:"carcass_kind"`
	Mode            string    `json:"mode"`
	Status          string    `json:"status"`
	SupplierID      string    `json:"supplier_id"`
	SupplierName    string    `json:"supplier_name"`
	InvoiceNo       *string   `json:"invoice_no"`
	WeighedAt       time.Time `json:"weighed_at"`
	CarcassWeightKg *Qty      `json:"carcass_weight_kg"`
	CarcassState    *string   `json:"carcass_state"`
	TotalCost       Money     `json:"total_cost"`
	Sex             *string   `json:"sex"`
	AgeClass        *string   `json:"age_class"`
	FatClass        *string   `json:"fat_class"`
	LotID           string    `json:"lot_id"`
	LotNo           string    `json:"lot_no"`
}

// LotSiblingSummary ayni hayvandan/parcalamadan cikan kardes parca lotu ozeti.
type LotSiblingSummary struct {
	LotID      string `json:"lot_id"`
	LotNo      string `json:"lot_no"`
	ItemCode   string `json:"item_code"`
	ItemName   string `json:"item_name"`
	QtyOnHand  Qty    `json:"qty_on_hand"`
	InitialQty Qty    `json:"initial_qty"`
	UOM        string `json:"uom"`
	UnitCost   Amount `json:"unit_cost"`
	Status     string `json:"status"`
}

// LotCuttingOrderSummary lotun uretildigi veya tuketildigi parcalama emri ozeti.
type LotCuttingOrderSummary struct {
	ID         string    `json:"id"`
	OrderNo    string    `json:"order_no"`
	RecipeName string    `json:"recipe_name"`
	Role       string    `json:"role"` // produced_by | consumed_in
	CutAt      time.Time `json:"cut_at"`
	Status     string    `json:"status"`
}

// LotProductionOrderSummary lotun uretildigi veya tuketildigi dis uretim emri ozeti.
type LotProductionOrderSummary struct {
	ID          string `json:"id"`
	OrderNo     string `json:"order_no"`
	ProductName string `json:"product_name"`
	Role        string `json:"role"` // produced_by | consumed_in
	Status      string `json:"status"`
}

// LotDetail GET /lots/{id}/detail ve GET /lots/by-no/{lot_no}/detail yaniti (Faz IV Bolum 3.4).
type LotDetail struct {
	Lot              Lot                         `json:"lot"`
	RootLot          *LotRootSummary             `json:"root_lot"`
	AnimalOrigins    []LotAnimalOrigin           `json:"animal_origins"`
	SiblingLots      []LotSiblingSummary         `json:"sibling_lots"`
	CuttingOrders    []LotCuttingOrderSummary    `json:"cutting_orders"`
	ProductionOrders []LotProductionOrderSummary `json:"production_orders"`
	TraceBackward    *TraceBackwardResponse      `json:"trace_backward"`
	TraceForward     *TraceForwardResponse       `json:"trace_forward"`
	Movements        []StockMovement             `json:"movements"`
}
