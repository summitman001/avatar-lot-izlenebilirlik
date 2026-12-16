package repo

import (
	"context"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

// Faz III raporlari. Parcalama raporlari kapanmis emirlerin detayini getCuttingOrderDetail ile yeniden
// kurar ve secili dagitim yonteminin sonucunu kullanir; boylece rapor, emir ekranindaki rakamla birebir ayni.
// shortcut: emir basina bir detay yuklemesi (N+1), donem basina yuzlerce emirde yavaslarsa toplu sorguya gec.

func addDateRange(b *query, col string, f domain.ReportFilter) {
	if f.From != "" {
		b.add(col+` >= ?`, f.From)
	}
	if f.To != "" {
		b.add(col+` < DATE_ADD(?, INTERVAL 1 DAY)`, f.To)
	}
}

// cuttingLotsExists: emrin giris lotlarindan biri kosulu saglar (eski tek girisli emirler dahil).
const cuttingLotsExists = `EXISTS (SELECT 1 FROM lot l WHERE (l.id = co.input_lot_id OR l.id IN
  (SELECT ci.lot_id FROM cutting_input ci WHERE ci.cutting_order_id = co.id)) AND `

type cuttingReportRow struct {
	order      *domain.CuttingOrder
	result     *domain.CuttingResult
	animalType string
	lotNos     []string
	suppliers  []string
}

func (s *Store) closedCuttingRows(ctx context.Context, f domain.ReportFilter) ([]cuttingReportRow, error) {
	var b query
	b.add(`co.status = ?`, domain.CuttingClosed)
	addDateRange(&b, `co.cut_at`, f)
	if f.AnimalType != "" {
		b.add(`cr.animal_type = ?`, f.AnimalType)
	}
	if f.SupplierID != "" {
		b.add(cuttingLotsExists+`l.supplier_id = ?)`, f.SupplierID)
	}
	if f.ItemID != "" {
		b.add(cuttingLotsExists+`l.item_id = ?)`, f.ItemID)
	}
	if f.Q != "" {
		b.add(`(co.order_no LIKE ? OR `+cuttingLotsExists+`l.lot_no LIKE ?))`, like(f.Q), like(f.Q))
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT co.id, cr.animal_type FROM cutting_order co JOIN cutting_recipe cr ON cr.id = co.recipe_id`+
			b.sql()+` ORDER BY co.cut_at, co.order_no`, b.args...)
	if err != nil {
		return nil, mapErr(err)
	}
	var ids, types []string
	for rows.Next() {
		var id, at string
		if err := rows.Scan(&id, &at); err != nil {
			rows.Close()
			return nil, mapErr(err)
		}
		ids, types = append(ids, id), append(types, at)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, mapErr(err)
	}

	out := make([]cuttingReportRow, 0, len(ids))
	for i, id := range ids {
		o, err := getCuttingOrderDetail(ctx, s.db, id)
		if err != nil {
			return nil, err
		}
		res := o.Allocation.Selected(o.AllocationMethod)
		if res == nil {
			continue // manual secili ama birim maliyet yok: kapanmis emirde olmamali
		}
		r := cuttingReportRow{order: o, result: res, animalType: types[i], lotNos: []string{o.InputLotNo}}
		if len(o.Inputs) > 0 {
			r.lotNos = r.lotNos[:0]
			for _, in := range o.Inputs {
				r.lotNos = append(r.lotNos, in.LotNo)
			}
		}
		if r.suppliers, err = s.cuttingSupplierNames(ctx, id); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}

func (s *Store) cuttingSupplierNames(ctx context.Context, orderID string) ([]string, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT DISTINCT sup.name FROM cutting_order co JOIN lot l ON (l.id = co.input_lot_id OR l.id IN
		   (SELECT ci.lot_id FROM cutting_input ci WHERE ci.cutting_order_id = co.id))
		 JOIN supplier sup ON sup.id = l.supplier_id WHERE co.id = ? ORDER BY sup.name`, orderID)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, n)
	}
	return out, mapErr(rows.Err())
}

func dec(s string) decimal.Decimal { return decimal.RequireFromString(s) }

// pct a/b*100, 2 ondalik; b sifirsa nil.
func pct(a, b decimal.Decimal) *string {
	if b.IsZero() {
		return nil
	}
	return ptrStr(a.Mul(decimal.NewFromInt(100)).DivRound(b, 2).StringFixed(2))
}

func (s *Store) ReportLotProfitability(ctx context.Context, f domain.ReportFilter) (*domain.LotProfitabilityReport, error) {
	rows, err := s.closedCuttingRows(ctx, f)
	if err != nil {
		return nil, err
	}
	rep := &domain.LotProfitabilityReport{Items: []domain.LotProfitabilityItem{}}
	in, sell, cost, sale, profit := decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero
	for _, r := range rows {
		res := r.result
		purchase := dec(res.TotalInputCost).Round(2)
		rep.Items = append(rep.Items, domain.LotProfitabilityItem{
			CuttingOrderID: r.order.ID, OrderNo: r.order.OrderNo, CutAt: r.order.CutAt, AnimalType: r.animalType,
			InputLotNos: r.lotNos, SupplierNames: r.suppliers, AllocationMethod: r.order.AllocationMethod,
			InputWeightKg: res.InputWeightKg, SellableKg: res.SellableKg, FireKg: res.FireKg, YieldPct: res.YieldPct,
			PurchaseCost: purchase.StringFixed(2), TotalSaleValue: res.TotalSaleValue, GrossProfit: res.GrossProfit,
			MarkupPct: res.MarkupPct, MarginPct: res.MarginPct, EffectiveSellableUnitCost: res.EffectiveSellableUnitCost,
		})
		in, sell = in.Add(dec(res.InputWeightKg)), sell.Add(dec(res.SellableKg))
		cost, sale, profit = cost.Add(purchase), sale.Add(dec(res.TotalSaleValue)), profit.Add(dec(res.GrossProfit))
	}
	rep.Summary = domain.LotProfitabilitySummary{
		OrderCount: len(rep.Items), TotalInputKg: in.StringFixed(3), TotalSellableKg: sell.StringFixed(3),
		TotalPurchaseCost: cost.StringFixed(2), TotalSaleValue: sale.StringFixed(2), TotalGrossProfit: profit.StringFixed(2),
		AvgMarkupPct: pct(profit, cost), AvgYieldPct: pct(sell, in),
	}
	return rep, nil
}

func (s *Store) ReportYieldComparison(ctx context.Context, f domain.ReportFilter) (*domain.YieldComparisonReport, error) {
	rows, err := s.closedCuttingRows(ctx, f)
	if err != nil {
		return nil, err
	}
	rep := &domain.YieldComparisonReport{Items: []domain.YieldComparisonItem{}}
	if len(rows) == 0 {
		return rep, nil
	}
	sumYield, sumFire := decimal.Zero, decimal.Zero
	minY, maxY := dec(rows[0].result.YieldPct), dec(rows[0].result.YieldPct)
	for _, r := range rows {
		y := dec(r.result.YieldPct)
		sumYield, sumFire = sumYield.Add(y), sumFire.Add(dec(r.result.FirePct))
		minY, maxY = decimal.Min(minY, y), decimal.Max(maxY, y)
	}
	n := decimal.NewFromInt(int64(len(rows)))
	avg := sumYield.DivRound(n, 2)
	for _, r := range rows {
		res := r.result
		rep.Items = append(rep.Items, domain.YieldComparisonItem{
			CuttingOrderID: r.order.ID, OrderNo: r.order.OrderNo, CutAt: r.order.CutAt, AnimalType: r.animalType,
			InputItemCode: r.order.InputItemCode, InputLotNos: r.lotNos, SupplierNames: r.suppliers,
			InputWeightKg: res.InputWeightKg, SellableKg: res.SellableKg, FireKg: res.FireKg,
			YieldPct: res.YieldPct, FirePct: res.FirePct, DiffFromAvgPct: dec(res.YieldPct).Sub(avg).StringFixed(2),
		})
	}
	rep.Summary = domain.YieldComparisonSummary{
		OrderCount: len(rows), AvgYieldPct: ptrStr(avg.StringFixed(2)),
		MinYieldPct: ptrStr(minY.StringFixed(2)), MaxYieldPct: ptrStr(maxY.StringFixed(2)),
		AvgFirePct: ptrStr(sumFire.DivRound(n, 2).StringFixed(2)),
	}
	return rep, nil
}

// ReportProductionCosts teslim alinmis/kapanmis dis uretim emirleri; tarih filtresi cikti lotunun uretim
// tarihine (received_or_produced_at) uygulanir.
func (s *Store) ReportProductionCosts(ctx context.Context, f domain.ReportFilter, productItemID string) (*domain.ProductionCostsReport, error) {
	var b query
	if f.Status != "" {
		b.add(`po.status = ?`, f.Status)
	} else {
		b.add(`po.status IN ('received', 'closed')`)
	}
	addDateRange(&b, `l.received_or_produced_at`, f)
	if productItemID != "" {
		b.add(`po.product_item_id = ?`, productItemID)
	}
	if f.SupplierID != "" {
		b.add(`po.producer_supplier_id = ?`, f.SupplierID)
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT po.id FROM production_order po JOIN lot l ON l.id = po.output_lot_id`+b.sql()+
			` ORDER BY l.received_or_produced_at, po.order_no`, b.args...)
	if err != nil {
		return nil, mapErr(err)
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, mapErr(err)
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, mapErr(err)
	}

	rep := &domain.ProductionCostsReport{Items: []domain.ProductionCostItem{}}
	qty, mat, prod, herst, over, selbst := decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero, decimal.Zero
	for _, id := range ids {
		o, err := s.GetProductionOrder(ctx, id)
		if err != nil {
			return nil, err
		}
		c, err := s.GetProductionCostReport(ctx, id)
		if err != nil {
			return nil, err
		}
		rep.Items = append(rep.Items, domain.ProductionCostItem{
			ProductionOrderID: id, OrderNo: o.OrderNo, Status: o.Status, ProductCode: o.ProductItemCode,
			ProductName: o.ProductItemName, ProducerName: o.ProducerSupplierName, OutputLotNo: o.OutputLotNo,
			ReceivedQty: c.ReceivedQty, InputKgTotal: c.InputKgTotal, OutputKg: c.OutputKg, YieldInputPct: c.YieldInputPct,
			MaterialCost: c.MaterialCost, ServiceCost: c.ServiceCost, ProducerExpenseTotal: c.ProducerExpenseTotal,
			HerstellkostenTotal: c.HerstellkostenTotal, HerstellkostenDisp: c.HerstellkostenDisp,
			OverheadTotal: c.OverheadTotal, OverheadDisplay: c.OverheadDisplay,
			SelbstkostenTotal: c.SelbstkostenTotal, SelbstkostenDisplay: c.SelbstkostenDisplay,
		})
		qty, mat, prod = qty.Add(dec(c.ReceivedQty)), mat.Add(dec(c.MaterialCost)), prod.Add(dec(c.ServiceCost)).Add(dec(c.ProducerExpenseTotal))
		herst, over, selbst = herst.Add(dec(c.HerstellkostenTotal)), over.Add(dec(c.OverheadTotal)), selbst.Add(dec(c.SelbstkostenTotal))
	}
	rep.Summary = domain.ProductionCostSummary{
		OrderCount: len(rep.Items), TotalReceivedQty: qty.StringFixed(3), TotalMaterialCost: mat.StringFixed(2),
		TotalProducerCost: prod.StringFixed(2), TotalHerstellkosten: herst.StringFixed(2),
		TotalOverhead: over.StringFixed(2), TotalSelbstkosten: selbst.StringFixed(2),
	}
	return rep, nil
}

// ReportInventoryValuation lot x depo stok degeri = round2(qty_on_hand x lot.unit_cost). asOf verilirse o gunun
// sonuna kadarki hareketlerin toplami, verilmezse guncel bakiye.
func (s *Store) ReportInventoryValuation(ctx context.Context, asOf, warehouseID, itemType string) (*domain.InventoryValuationReport, error) {
	balance := `v_lot_balance`
	var args []any
	if asOf != "" {
		balance = `(SELECT lot_id, warehouse_id, SUM(qty) AS qty_on_hand FROM stock_movement
		            WHERE created_at < DATE_ADD(?, INTERVAL 1 DAY) GROUP BY lot_id, warehouse_id)`
		args = append(args, asOf)
	}
	var b query
	b.add(`b.qty_on_hand > 0`)
	if warehouseID != "" {
		b.add(`b.warehouse_id = ?`, warehouseID)
	}
	if itemType != "" {
		b.add(`i.item_type = ?`, itemType)
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT l.id, l.lot_no, i.code, i.name, i.item_type, w.code, l.uom, b.qty_on_hand, l.unit_cost, l.expiry_date, l.status
		 FROM `+balance+` b JOIN lot l ON l.id = b.lot_id JOIN item i ON i.id = l.item_id
		 JOIN warehouse w ON w.id = b.warehouse_id`+b.sql()+` ORDER BY i.item_type, l.lot_no, w.code`,
		append(args, b.args...)...)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()

	rep := &domain.InventoryValuationReport{Items: []domain.InventoryValuationItem{}}
	if asOf != "" {
		rep.AsOf = &asOf
	}
	total := decimal.Zero
	lots := map[string]bool{}
	byType := map[string]*domain.InventoryValuationByType{}
	typeLots := map[string]map[string]bool{}
	var typeOrder []string
	for rows.Next() {
		var it domain.InventoryValuationItem
		if err := rows.Scan(&it.LotID, &it.LotNo, &it.ItemCode, &it.ItemName, &it.ItemType, &it.WarehouseCode,
			&it.UOM, &it.QtyOnHand, &it.UnitCost, &it.ExpiryDate, &it.Status); err != nil {
			return nil, mapErr(err)
		}
		v := domain.Round2(it.QtyOnHand.Mul(it.UnitCost.Decimal))
		it.TotalValue = domain.Money{Decimal: v}
		rep.Items = append(rep.Items, it)
		total, lots[it.LotID] = total.Add(v), true
		t, ok := byType[it.ItemType]
		if !ok {
			t = &domain.InventoryValuationByType{ItemType: it.ItemType}
			byType[it.ItemType], typeLots[it.ItemType] = t, map[string]bool{}
			typeOrder = append(typeOrder, it.ItemType)
		}
		t.TotalValue.Decimal = t.TotalValue.Add(v)
		typeLots[it.ItemType][it.LotID] = true
		t.LotCount = len(typeLots[it.ItemType])
	}
	if err := rows.Err(); err != nil {
		return nil, mapErr(err)
	}
	rep.Summary = domain.InventoryValuationSummary{LotCount: len(lots), TotalValue: domain.Money{Decimal: total},
		ByItemType: []domain.InventoryValuationByType{}}
	for _, t := range typeOrder {
		rep.Summary.ByItemType = append(rep.Summary.ByItemType, *byType[t])
	}
	return rep, nil
}
