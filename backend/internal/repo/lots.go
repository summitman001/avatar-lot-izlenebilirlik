package repo

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

const lotSelect = `
SELECT l.id, l.lot_no, l.item_id, i.code, i.name, l.supplier_id, s.name,
       l.origin_type, l.origin_id, l.root_lot_id, rl.lot_no, l.received_or_produced_at, l.expiry_date,
       l.initial_qty, l.uom, l.unit_cost, l.status, l.blocked_reason, l.created_at,
       r.id, r.doc_no, r.invoice_no, prl.unit_price, prl.line_total, prl.declared_line_total, prl.has_mismatch,
       (SELECT COALESCE(SUM(sm.qty), 0) FROM stock_movement sm WHERE sm.lot_id = l.id)
FROM lot l
JOIN item i ON i.id = l.item_id
LEFT JOIN supplier s ON s.id = l.supplier_id
LEFT JOIN lot rl ON rl.id = l.root_lot_id
LEFT JOIN purchase_receipt_line prl ON prl.lot_id = l.id
LEFT JOIN purchase_receipt r ON r.id = prl.receipt_id`

func scanLot(row interface{ Scan(...any) error }, withQty bool) (*domain.Lot, error) {
	var (
		l         domain.Lot
		receiptID sql.NullString
		docNo     sql.NullString
		invoiceNo sql.NullString
		unitPrice *domain.Amount
		lineTotal *domain.Amount
		declared  *domain.Amount
		mismatch  sql.NullBool
		onHand    domain.Qty
	)
	err := row.Scan(&l.ID, &l.LotNo, &l.ItemID, &l.ItemCode, &l.ItemName, &l.SupplierID, &l.SupplierName,
		&l.OriginType, &l.OriginID, &l.RootLotID, &l.RootLotNo, &l.ReceivedOrProducedAt, &l.ExpiryDate,
		&l.InitialQty, &l.UOM, &l.UnitCost, &l.Status, &l.BlockedReason, &l.CreatedAt,
		&receiptID, &docNo, &invoiceNo, &unitPrice, &lineTotal, &declared, &mismatch, &onHand)
	if err != nil {
		return nil, mapErr(err)
	}
	if receiptID.Valid {
		p := &domain.LotPurchase{
			ReceiptID:         receiptID.String,
			DocNo:             docNo.String,
			UnitPrice:         *unitPrice,
			LineTotal:         *lineTotal,
			DeclaredLineTotal: declared,
			HasMismatch:       mismatch.Bool,
		}
		if invoiceNo.Valid {
			p.InvoiceNo = &invoiceNo.String
		}
		l.Purchase = p
	}
	if withQty {
		l.QtyOnHand = &onHand
	}
	return &l, nil
}

// appendLotBalance lotun guncel (bakiyeli) halini change_log'a yazar. Lot bakiyesini degistiren ve
// lotu kendisi yazmayan her yol (tuketim, sevk, iade transferi, geri alma) hareketten SONRA cagirir;
// yoksa cihazdaki depo bakiyesi bir sonraki bakiyeli kayda kadar bayat kalir (docs/sync.md).
func appendLotBalance(ctx context.Context, q DBTX, lotID string) error {
	l, err := getLot(ctx, q, lotID, true)
	if err != nil {
		return err
	}
	return appendChange(ctx, q, "lot", lotID, "upsert", l)
}

// getLot: withDetail=true ise toplam bakiye ve depo kirilimi de dolar. change_log payload'i detaysizdir
// (bakiye hareketle degisir, lot varligiyla senkronlanmaz).
func getLot(ctx context.Context, q DBTX, id string, withDetail bool) (*domain.Lot, error) {
	l, err := scanLot(q.QueryRowContext(ctx, lotSelect+` WHERE l.id = ?`, id), withDetail)
	if err != nil || !withDetail {
		return l, err
	}
	if l.Balances, err = lotBalances(ctx, q, id); err != nil {
		return nil, err
	}
	return l, nil
}

func lotBalances(ctx context.Context, q DBTX, lotID string) ([]domain.LotBalance, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT b.warehouse_id, w.code, b.qty_on_hand
		 FROM v_lot_balance b JOIN warehouse w ON w.id = b.warehouse_id
		 WHERE b.lot_id = ? ORDER BY w.code`, lotID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.LotBalance{}
	for rows.Next() {
		var b domain.LotBalance
		if err := rows.Scan(&b.WarehouseID, &b.WarehouseCode, &b.QtyOnHand); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) GetLot(ctx context.Context, id string) (*domain.Lot, error) {
	return getLot(ctx, s.db, id, true)
}

// LotByNo lot numarasindan lot arar (seed idempotency icin); yoksa ErrNotFound.
func (s *Store) LotByNo(ctx context.Context, lotNo string) (*domain.Lot, error) {
	return scanLot(s.db.QueryRowContext(ctx, lotSelect+` WHERE l.lot_no = ?`, lotNo), true)
}

type LotFilter struct {
	ItemID      string
	Status      string
	Q           string
	HasMismatch *bool
	// WarehouseID: yalnizca bu depoda stogu olan lotlar; yanitta depo kirilimi (balances) da doner.
	WarehouseID string
	Page        Page
}

func (s *Store) ListLots(ctx context.Context, f LotFilter) ([]domain.Lot, error) {
	var b query
	if f.ItemID != "" {
		b.add(`l.item_id = ?`, f.ItemID)
	}
	if f.Status != "" {
		b.add(`l.status = ?`, f.Status)
	}
	if f.Q != "" {
		qLike := like(f.Q)
		b.add(`(l.lot_no LIKE ? OR i.code LIKE ? OR i.name LIKE ? OR rl.lot_no LIKE ?)`, qLike, qLike, qLike, qLike)
	}
	if f.HasMismatch != nil {
		b.add(`COALESCE(prl.has_mismatch, FALSE) = ?`, *f.HasMismatch)
	}
	if f.WarehouseID != "" {
		b.add(`EXISTS (SELECT 1 FROM v_lot_balance vb WHERE vb.lot_id = l.id AND vb.warehouse_id = ? AND vb.qty_on_hand > 0)`, f.WarehouseID)
	}
	limit, offset := f.Page.normalized()
	rows, err := s.db.QueryContext(ctx,
		lotSelect+b.sql()+` ORDER BY l.received_or_produced_at DESC, l.lot_no LIMIT ? OFFSET ?`,
		append(b.args, limit, offset)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.Lot{}
	for rows.Next() {
		l, err := scanLot(rows, true)
		if err != nil {
			return nil, err
		}
		out = append(out, *l)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if f.WarehouseID != "" {
		for i := range out {
			if out[i].Balances, err = lotBalances(ctx, s.db, out[i].ID); err != nil {
				return nil, err
			}
		}
	}
	return out, nil
}

func exists(ctx context.Context, q DBTX, table, id string) (bool, error) {
	var one int
	err := q.QueryRowContext(ctx, `SELECT 1 FROM `+table+` WHERE id = ?`, id).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

// createPurchaseLotInTx CreatePurchaseLot/CreatePurchaseReceipt'in PAYLASTIGI tek yol: verilen tx
// icinde bir alis lotu + purchase_receipt_line + purchase_in stok hareketi + change_log yazar.
// Belge (purchase_receipt) yoksa olusturur, ayni doc_no + ayni tedarikci ile varsa mevcut belgeye
// satir ekler (coklu satirli belge -- bkz. docs/api-contract.md).
//
// line_total = round2(qty x unit_price) (hesaplanan). declared_line_total verilmis ve farkliysa
// has_mismatch=true (ornek KZ-2026-001: 25 x 11.50 = 287.50, belgede 351.00).
func createPurchaseLotInTx(ctx context.Context, tx *sql.Tx, in domain.PurchaseLotRequest) (lotID, receiptID string, err error) {
	lotID, err = resolveIDPtr(in.ID)
	if err != nil {
		return "", "", err
	}
	item, err := getItem(ctx, tx, in.ItemID)
	if errors.Is(err, domain.ErrNotFound) {
		return "", "", domain.Invalid("item_id bulunamadi")
	} else if err != nil {
		return "", "", err
	}
	if !item.IsActive {
		return "", "", domain.Invalid("urun pasif: %s", item.Code)
	}
	for table, id := range map[string]string{"supplier": in.SupplierID, "warehouse": in.WarehouseID} {
		ok, err := exists(ctx, tx, table, id)
		if err != nil {
			return "", "", err
		}
		if !ok {
			return "", "", domain.Invalid("%s_id bulunamadi", table)
		}
	}

	// Belge: ayni belge no + ayni tedarikci => mevcut belgeye satir eklenir.
	docNo := "PR-" + in.LotNo
	if in.DocNo != nil {
		docNo = *in.DocNo
	}
	var receiptSupplier string
	err = tx.QueryRowContext(ctx, `SELECT id, supplier_id FROM purchase_receipt WHERE doc_no = ? FOR UPDATE`, docNo).
		Scan(&receiptID, &receiptSupplier)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		receiptID = domain.NewID()
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO purchase_receipt (id, doc_no, supplier_id, invoice_no, received_at) VALUES (?, ?, ?, ?, ?)`,
			receiptID, docNo, in.SupplierID, in.InvoiceNo, in.ReceivedAt); err != nil {
			return "", "", mapErr(err)
		}
	case err != nil:
		return "", "", err
	case receiptSupplier != in.SupplierID:
		return "", "", domain.Conflict("belge %s baska bir tedarikciye ait", docNo)
	}

	lineTotal := domain.LineTotal(in.Qty.Decimal, in.UnitPrice.Decimal)
	var declared *decimal.Decimal
	var declaredAmt *domain.Amount
	if in.DeclaredLineTotal != nil {
		declared = &in.DeclaredLineTotal.Decimal
		declaredAmt = in.DeclaredLineTotal
	}
	mismatch := domain.HasMismatch(lineTotal, declared)

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO lot (id, lot_no, item_id, supplier_id, origin_type, origin_id, root_lot_id, received_or_produced_at,
		                  expiry_date, initial_qty, uom, unit_cost, status)
		 VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, 'active')`,
		lotID, in.LotNo, in.ItemID, in.SupplierID, receiptID, lotID, in.ReceivedAt, domain.ExpiryFrom(in.ExpiryDate, in.ReceivedAt, item.ShelfLifeDays),
		in.Qty, item.BaseUOM, in.UnitPrice); err != nil {
		return "", "", mapErr(err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO purchase_receipt_line (id, receipt_id, item_id, lot_id, qty, unit_price, line_total,
		                                    declared_line_total, has_mismatch)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		domain.NewID(), receiptID, in.ItemID, lotID, in.Qty, in.UnitPrice,
		domain.NewAmount(lineTotal), declaredAmt, mismatch); err != nil {
		return "", "", mapErr(err)
	}
	if _, err := insertMovement(ctx, tx, domain.StockMovement{
		LotID:        lotID,
		WarehouseID:  in.WarehouseID,
		MovementType: "purchase_in",
		Qty:          in.Qty,
		UnitCost:     in.UnitPrice,
		RefType:      "purchase_receipt",
		RefID:        receiptID,
	}); err != nil {
		return "", "", err
	}
	// hareketten SONRA ve bakiyeli: cihaz yeni lotun stogunu pull'dan ogrenir (docs/sync.md)
	lotView, err := getLot(ctx, tx, lotID, true)
	if err != nil {
		return "", "", err
	}
	if err := appendChange(ctx, tx, "lot", lotID, "upsert", lotView); err != nil {
		return "", "", err
	}
	return lotID, receiptID, nil
}

// CreatePurchaseLot bir alis lotunu TEK transaction'da olusturur (createPurchaseLotInTx).
func (s *Store) CreatePurchaseLot(ctx context.Context, in domain.PurchaseLotRequest) (*domain.Lot, error) {
	var lotID, receiptID string
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		var err error
		lotID, receiptID, err = createPurchaseLotInTx(ctx, tx, in)
		return err
	})
	if err != nil {
		return nil, err
	}
	s.detectPurchaseCostAnomaly(ctx, receiptID, in.ItemID, lotID, in.UnitPrice.Decimal) // en iyi gayret, commit sonrasi
	return s.GetLot(ctx, lotID)
}

// LotNoSuggestion GET /lots/suggest-no yanitidir.
type LotNoSuggestion struct {
	LotNo  string `json:"lot_no"`
	Prefix string `json:"prefix"`
}

// SuggestLotNo urun icin PREFIX-YYYY-NNNN bicimindeki ilk bos lot numarasini onerir. Yalnizca okur:
// number_sequence sayaci tuketilmez, numara lot kaydedilene kadar ayrilmis sayilmaz.
func (s *Store) SuggestLotNo(ctx context.Context, itemID string) (*LotNoSuggestion, error) {
	it, err := getItem(ctx, s.db, itemID)
	if err != nil {
		return nil, err
	}
	prefix, _, _ := strings.Cut(it.Code, "-")
	if it.LotPrefix != nil {
		prefix = *it.LotPrefix
	}
	year := time.Now().UTC().Year()

	var last int
	err = s.db.QueryRowContext(ctx, `SELECT seq_value FROM number_sequence WHERE prefix = ? AND year = ?`, prefix, year).Scan(&last)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	head := fmt.Sprintf("%s-%d-", prefix, year)
	pattern := strings.TrimPrefix(like(head), "%") // kacirilmis onek + sondaki %
	rows, err := s.db.QueryContext(ctx, `SELECT lot_no FROM lot WHERE lot_no LIKE ?`, pattern)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	used := map[string]bool{}
	for rows.Next() {
		var no string
		if err := rows.Scan(&no); err != nil {
			return nil, err
		}
		used[strings.ToUpper(no)] = true // uq_lot_no buyuk/kucuk harfe duyarsizdir
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for n := last + 1; ; n++ {
		no := fmt.Sprintf("%s%04d", head, n)
		if !used[strings.ToUpper(no)] {
			return &LotNoSuggestion{LotNo: no, Prefix: prefix}, nil
		}
	}
}

// GetLotDetailByNo lot numarasindan detay gorunumunu doner; yoksa ErrNotFound.
func (s *Store) GetLotDetailByNo(ctx context.Context, lotNo string) (*domain.LotDetail, error) {
	var id string
	if err := s.db.QueryRowContext(ctx, `SELECT id FROM lot WHERE lot_no = ?`, lotNo).Scan(&id); err != nil {
		return nil, mapErr(err)
	}
	return s.GetLotDetail(ctx, id)
}

// GetLotDetail GET /lots/{id}/detail yanitini uretir (Faz IV Bolum 3.4): lot ozeti, kok lot,
// geriye izleme atalarindaki hayvan giris fisleri, kardes parcalar, parcalama/dis uretim emirleri,
// ileri/geri izleme ve en yeni 100 stok hareketi.
func (s *Store) GetLotDetail(ctx context.Context, lotID string) (*domain.LotDetail, error) {
	lot, err := getLot(ctx, s.db, lotID, true)
	if err != nil {
		return nil, err
	}
	var rootLot *domain.LotRootSummary
	if lot.RootLotID != nil && *lot.RootLotID != "" {
		src := lot
		if *lot.RootLotID != lot.ID {
			src, err = getLot(ctx, s.db, *lot.RootLotID, false)
			if err != nil {
				return nil, err
			}
		}
		var inv *string
		if src.Purchase != nil {
			inv = src.Purchase.InvoiceNo
		}
		rootLot = &domain.LotRootSummary{
			ID:                   src.ID,
			LotNo:                src.LotNo,
			ItemCode:             src.ItemCode,
			ItemName:             src.ItemName,
			ReceivedOrProducedAt: src.ReceivedOrProducedAt,
			SupplierName:         src.SupplierName,
			InvoiceNo:            inv,
		}
	}
	traceBack, err := s.TraceBackward(ctx, lotID)
	if err != nil {
		return nil, err
	}
	traceFwd, err := s.TraceForward(ctx, lotID)
	if err != nil {
		return nil, err
	}

	seen := map[string]bool{lot.ID: true}
	originLotIDs := []string{lot.ID}
	if lot.RootLotID != nil && *lot.RootLotID != "" && !seen[*lot.RootLotID] {
		seen[*lot.RootLotID] = true
		originLotIDs = append(originLotIDs, *lot.RootLotID)
	}
	for _, n := range traceBack.Nodes {
		if !seen[n.LotID] {
			seen[n.LotID] = true
			originLotIDs = append(originLotIDs, n.LotID)
		}
	}
	animalOrigins, err := loadLotAnimalOrigins(ctx, s.db, originLotIDs)
	if err != nil {
		return nil, err
	}
	siblingLots, err := loadLotSiblings(ctx, s.db, lot)
	if err != nil {
		return nil, err
	}
	cuttingOrders, err := loadLotCuttingOrders(ctx, s.db, lotID)
	if err != nil {
		return nil, err
	}
	productionOrders, err := loadLotProductionOrders(ctx, s.db, lotID)
	if err != nil {
		return nil, err
	}
	movements, err := s.ListMovements(ctx, MovementFilter{LotID: lotID, Page: Page{Limit: 100}})
	if err != nil {
		return nil, err
	}
	return &domain.LotDetail{
		Lot:              *lot,
		RootLot:          rootLot,
		AnimalOrigins:    animalOrigins,
		SiblingLots:      siblingLots,
		CuttingOrders:    cuttingOrders,
		ProductionOrders: productionOrders,
		TraceBackward:    traceBack,
		TraceForward:     traceFwd,
		Movements:        movements,
	}, nil
}

func loadLotAnimalOrigins(ctx context.Context, q DBTX, lotIDs []string) ([]domain.LotAnimalOrigin, error) {
	out := []domain.LotAnimalOrigin{}
	if len(lotIDs) == 0 {
		return out, nil
	}
	placeholders := make([]string, len(lotIDs))
	args := make([]any, len(lotIDs))
	for i, id := range lotIDs {
		placeholders[i] = "?"
		args[i] = id
	}
	rows, err := q.QueryContext(ctx,
		`SELECT ai.id, ai.intake_no, ai.species, ai.carcass_kind, ai.mode, ai.status,
		        ai.supplier_id, s.name, ai.invoice_no, ai.weighed_at, ai.carcass_weight_kg,
		        ai.carcass_state, ai.total_cost, ai.sex, ai.age_class, ai.fat_class,
		        ai.lot_id, l.lot_no
		 FROM animal_intake ai
		 JOIN supplier s ON s.id = ai.supplier_id
		 JOIN lot l ON l.id = ai.lot_id
		 WHERE ai.lot_id IN (`+strings.Join(placeholders, ",")+`)
		 ORDER BY ai.weighed_at DESC, ai.intake_no DESC`, args...)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	for rows.Next() {
		var o domain.LotAnimalOrigin
		if err := rows.Scan(&o.IntakeID, &o.IntakeNo, &o.Species, &o.CarcassKind, &o.Mode, &o.Status,
			&o.SupplierID, &o.SupplierName, &o.InvoiceNo, &o.WeighedAt, &o.CarcassWeightKg,
			&o.CarcassState, &o.TotalCost, &o.Sex, &o.AgeClass, &o.FatClass,
			&o.LotID, &o.LotNo); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, o)
	}
	return out, mapErr(rows.Err())
}

func loadLotSiblings(ctx context.Context, q DBTX, lot *domain.Lot) ([]domain.LotSiblingSummary, error) {
	out := []domain.LotSiblingSummary{}
	const cols = `SELECT l.id, l.lot_no, i.code, i.name,
	        (SELECT COALESCE(SUM(sm.qty), 0) FROM stock_movement sm WHERE sm.lot_id = l.id),
	        l.initial_qty, l.uom, l.unit_cost, l.status
	 FROM lot l
	 JOIN item i ON i.id = l.item_id`

	var (
		rows *sql.Rows
		err  error
	)
	switch {
	case lot.OriginType == "cutting" && lot.OriginID != nil:
		if lot.RootLotID != nil && *lot.RootLotID != "" {
			rows, err = q.QueryContext(ctx,
				cols+` WHERE l.id <> ? AND ((l.origin_type = 'cutting' AND l.origin_id = ?) OR (l.root_lot_id = ? AND l.origin_type = 'cutting'))
				 ORDER BY i.name, l.lot_no`, lot.ID, *lot.OriginID, *lot.RootLotID)
		} else {
			rows, err = q.QueryContext(ctx,
				cols+` WHERE l.id <> ? AND l.origin_type = 'cutting' AND l.origin_id = ?
				 ORDER BY i.name, l.lot_no`, lot.ID, *lot.OriginID)
		}
	case lot.RootLotID != nil && *lot.RootLotID == lot.ID:
		rows, err = q.QueryContext(ctx,
			cols+` WHERE l.root_lot_id = ? AND l.id <> ? ORDER BY i.name, l.lot_no`, lot.ID, lot.ID)
	default:
		return out, nil
	}
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	for rows.Next() {
		var s domain.LotSiblingSummary
		if err := rows.Scan(&s.LotID, &s.LotNo, &s.ItemCode, &s.ItemName,
			&s.QtyOnHand, &s.InitialQty, &s.UOM, &s.UnitCost, &s.Status); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, s)
	}
	return out, mapErr(rows.Err())
}

func loadLotCuttingOrders(ctx context.Context, q DBTX, lotID string) ([]domain.LotCuttingOrderSummary, error) {
	out := []domain.LotCuttingOrderSummary{}
	rows, err := q.QueryContext(ctx,
		`SELECT co.id, co.order_no, cr.name, 'produced_by' AS role, co.cut_at, co.status
		 FROM cutting_output outp
		 JOIN cutting_order co ON co.id = outp.cutting_order_id
		 JOIN cutting_recipe cr ON cr.id = co.recipe_id
		 WHERE outp.output_lot_id = ?
		 UNION ALL
		 SELECT co.id, co.order_no, cr.name, 'consumed_in' AS role, co.cut_at, co.status
		 FROM cutting_order co
		 JOIN cutting_recipe cr ON cr.id = co.recipe_id
		 WHERE co.input_lot_id = ? OR EXISTS (SELECT 1 FROM cutting_input ci WHERE ci.cutting_order_id = co.id AND ci.lot_id = ?)
		 ORDER BY cut_at DESC, order_no DESC`, lotID, lotID, lotID)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	for rows.Next() {
		var c domain.LotCuttingOrderSummary
		if err := rows.Scan(&c.ID, &c.OrderNo, &c.RecipeName, &c.Role, &c.CutAt, &c.Status); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, c)
	}
	return out, mapErr(rows.Err())
}

func loadLotProductionOrders(ctx context.Context, q DBTX, lotID string) ([]domain.LotProductionOrderSummary, error) {
	out := []domain.LotProductionOrderSummary{}
	rows, err := q.QueryContext(ctx,
		`SELECT id, order_no, product_name, role, status FROM (
		   SELECT po.id, po.order_no, it.name AS product_name, 'produced_by' AS role, po.status, po.created_at
		   FROM production_order po
		   JOIN item it ON it.id = po.product_item_id
		   WHERE po.output_lot_id = ?
		   UNION ALL
		   SELECT po.id, po.order_no, it.name AS product_name, 'consumed_in' AS role, po.status, po.created_at
		   FROM production_input pi
		   JOIN production_order po ON po.id = pi.production_order_id
		   JOIN item it ON it.id = po.product_item_id
		   WHERE pi.lot_id = ?
		 ) x ORDER BY created_at DESC, order_no DESC`, lotID, lotID)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	for rows.Next() {
		var p domain.LotProductionOrderSummary
		if err := rows.Scan(&p.ID, &p.OrderNo, &p.ProductName, &p.Role, &p.Status); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, p)
	}
	return out, mapErr(rows.Err())
}
