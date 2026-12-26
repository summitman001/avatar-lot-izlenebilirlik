package repo

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/mlclient"
)

// Package repo (animal_intake.go): hayvan giris fisi (migration 000013) ve parcalama tahmini.
// Sozlesme: docs/hayvan-girisi-gorev-dosyasi.md, Bolum 4. Fisin lotu mevcut alis akisiyla
// (createPurchaseReceiptInTx, origin_type='purchase') olusur; stok defterine ayrica yazilmaz.

const animalIntakeCols = `ai.id, ai.intake_no, ai.mode, ai.status, ai.species, ai.carcass_kind, ai.supplier_id, s.name, ai.invoice_no, ai.manual_lot_no,
       ai.weighed_at, ai.slaughtered_at, ai.live_weight_kg, ai.carcass_weight_kg, ai.carcass_state, ai.price_basis,
       ai.unit_price, ai.total_price, ai.transport_cost, ai.slaughter_cost, ai.total_cost, ai.sex, ai.age_class,
       ai.fat_class, ai.lot_id, l.lot_no, ai.purchase_receipt_id, pr.doc_no, co.id, co.order_no, ai.note,
       ai.created_at, ai.updated_at`

// Parcalama emri: fisin lotunu girdi alan en yeni emir (coklu girisli emirler dahil).
const animalIntakeFrom = ` FROM animal_intake ai
JOIN supplier s ON s.id = ai.supplier_id
LEFT JOIN lot l ON l.id = ai.lot_id
LEFT JOIN purchase_receipt pr ON pr.id = ai.purchase_receipt_id
LEFT JOIN cutting_order co ON co.id = (SELECT c2.id FROM cutting_order c2
                                       WHERE c2.input_lot_id = ai.lot_id
                                          OR EXISTS (SELECT 1 FROM cutting_input ci WHERE ci.cutting_order_id = c2.id AND ci.lot_id = ai.lot_id)
                                       ORDER BY c2.created_at DESC, c2.order_no DESC LIMIT 1)`

const (
	intakeListDefaultLimit = 50
	intakeListMaxLimit     = 200
	intakeHistoryLimit     = 50
	msgForecastUnavailable = "Tahmin servisi şu an kullanılamıyor"
)

func scanAnimalIntake(row interface{ Scan(...any) error }) (*domain.AnimalIntake, error) {
	var a domain.AnimalIntake
	err := row.Scan(&a.ID, &a.IntakeNo, &a.Mode, &a.Status, &a.Species, &a.CarcassKind, &a.SupplierID, &a.SupplierName, &a.InvoiceNo, &a.ManualLotNo,
		&a.WeighedAt, &a.SlaughteredAt, &a.LiveWeightKg, &a.CarcassWeightKg, &a.CarcassState, &a.PriceBasis,
		&a.UnitPrice, &a.TotalPrice, &a.TransportCost, &a.SlaughterCost, &a.TotalCost, &a.Sex, &a.AgeClass,
		&a.FatClass, &a.LotID, &a.LotNo, &a.PurchaseReceiptID, &a.PurchaseDocNo, &a.CuttingOrderID, &a.CuttingOrderNo,
		&a.Note, &a.CreatedAt, &a.UpdatedAt)
	if err != nil {
		return nil, mapErr(err)
	}
	return &a, nil
}

func getAnimalIntake(ctx context.Context, q DBTX, id string) (*domain.AnimalIntake, error) {
	return scanAnimalIntake(q.QueryRowContext(ctx, `SELECT `+animalIntakeCols+animalIntakeFrom+` WHERE ai.id = ?`, id))
}

// lockAnimalIntake fis satirini FOR UPDATE kilitler: durum gecisleri ayni anda iki kez uygulanamaz.
// Kilit yalniz animal_intake satirindadir (join'li okuma ayrica yapilir).
func lockAnimalIntake(ctx context.Context, tx *sql.Tx, id string) (*domain.AnimalIntake, error) {
	var one int
	if err := tx.QueryRowContext(ctx, `SELECT 1 FROM animal_intake WHERE id = ? FOR UPDATE`, id).Scan(&one); err != nil {
		return nil, mapErr(err)
	}
	return getAnimalIntake(ctx, tx, id)
}

func (s *Store) GetAnimalIntake(ctx context.Context, id string) (*domain.AnimalIntake, error) {
	return getAnimalIntake(ctx, s.db, id)
}

type AnimalIntakeFilter struct {
	Status     string
	Mode       string
	Species    string
	SupplierID string
	Page       Page
}

func (s *Store) ListAnimalIntakes(ctx context.Context, f AnimalIntakeFilter) ([]domain.AnimalIntake, error) {
	var b query
	if f.Status != "" {
		b.add(`ai.status = ?`, f.Status)
	}
	if f.Mode != "" {
		b.add(`ai.mode = ?`, f.Mode)
	}
	if f.Species != "" {
		b.add(`ai.species = ?`, f.Species)
	}
	if f.SupplierID != "" {
		b.add(`ai.supplier_id = ?`, f.SupplierID)
	}
	limit, offset := f.Page.Limit, f.Page.Offset
	if limit <= 0 {
		limit = intakeListDefaultLimit
	}
	if limit > intakeListMaxLimit {
		limit = intakeListMaxLimit
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+animalIntakeCols+animalIntakeFrom+b.sql()+` ORDER BY ai.weighed_at DESC, ai.intake_no DESC LIMIT ? OFFSET ?`,
		append(b.args, limit, offset)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.AnimalIntake{}
	for rows.Next() {
		a, err := scanAnimalIntake(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *a)
	}
	return out, rows.Err()
}

// checkLivestockSupplier: fis yalniz hayvan tedarikcisinden (supplier_type = 'livestock') acilir.
func checkLivestockSupplier(ctx context.Context, q DBTX, supplierID string) error {
	var t string
	err := q.QueryRowContext(ctx, `SELECT supplier_type FROM supplier WHERE id = ?`, supplierID).Scan(&t)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Invalid("supplier_id bulunamadi")
	} else if err != nil {
		return err
	}
	if t != "livestock" {
		return domain.Invalid("hayvan girisi yalniz hayvan tedarikcisinden (livestock) yapilir")
	}
	return nil
}

// CreateAnimalIntake taslak fis olusturur. Ayni istemci id'siyle tekrar gelen istek mevcut fisi doner.
func (s *Store) CreateAnimalIntake(ctx context.Context, in domain.AnimalIntakeInput) (*domain.AnimalIntake, error) {
	if in.ID != nil {
		existing, err := s.GetAnimalIntake(ctx, *in.ID)
		if err == nil {
			return existing, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return nil, err
		}
	}
	id, err := resolveIDPtr(in.ID)
	if err != nil {
		return nil, err
	}
	totalPrice, totalCost := in.Totals()
	err = s.InTx(ctx, func(tx *sql.Tx) error {
		if err := checkLivestockSupplier(ctx, tx, in.SupplierID); err != nil {
			return err
		}
		intakeNo, err := nextSequenceNo(ctx, tx, "HG")
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx,
			`INSERT INTO animal_intake (id, intake_no, mode, status, species, carcass_kind, supplier_id, invoice_no, manual_lot_no, weighed_at,
			     live_weight_kg, carcass_weight_kg, carcass_state, price_basis, unit_price, total_price,
			     transport_cost, slaughter_cost, total_cost, sex, age_class, fat_class, note)
			 VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id, intakeNo, in.Mode, in.Species, in.CarcassKind, in.SupplierID, in.InvoiceNo, in.ManualLotNo, in.WeighedAt.UTC(),
			in.LiveWeightKg, in.CarcassWeightKg, in.CarcassState, in.PriceBasis, in.UnitPrice, domain.NewMoney(totalPrice),
			in.TransportCost, in.SlaughterCost, domain.NewMoney(totalCost), in.Sex, in.AgeClass, in.FatClass, in.Note)
		return mapErr(err)
	})
	if err != nil {
		return nil, err
	}
	return s.GetAnimalIntake(ctx, id)
}

// writeIntakeFields fisin duzenlenebilir alanlarini ve toplamlarini yazar.
func writeIntakeFields(ctx context.Context, tx *sql.Tx, id string, in domain.AnimalIntakeInput) error {
	totalPrice, totalCost := in.Totals()
	_, err := tx.ExecContext(ctx,
		`UPDATE animal_intake SET species = ?, carcass_kind = ?, supplier_id = ?, invoice_no = ?, manual_lot_no = ?, weighed_at = ?, live_weight_kg = ?,
		     carcass_weight_kg = ?, carcass_state = ?, price_basis = ?, unit_price = ?, total_price = ?,
		     transport_cost = ?, slaughter_cost = ?, total_cost = ?, sex = ?, age_class = ?, fat_class = ?, note = ?
		 WHERE id = ?`,
		in.Species, in.CarcassKind, in.SupplierID, in.InvoiceNo, in.ManualLotNo, in.WeighedAt.UTC(), in.LiveWeightKg, in.CarcassWeightKg, in.CarcassState,
		in.PriceBasis, in.UnitPrice, domain.NewMoney(totalPrice), in.TransportCost, in.SlaughterCost,
		domain.NewMoney(totalCost), in.Sex, in.AgeClass, in.FatClass, in.Note, id)
	return mapErr(err)
}

// PatchAnimalIntake gonderilen alanlari, fisin durumunda izinliyse uygular (Bolum 4.3).
func (s *Store) PatchAnimalIntake(ctx context.Context, id string, patch map[string]json.RawMessage) (*domain.AnimalIntake, error) {
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		a, err := lockAnimalIntake(ctx, tx, id)
		if err != nil {
			return err
		}
		in := domain.InputFromIntake(*a)
		if err := domain.ApplyIntakePatch(&in, *a, patch); err != nil {
			return err
		}
		if err := in.ValidateFor(a.Status); err != nil {
			return err
		}
		if in.SupplierID != a.SupplierID {
			if err := checkLivestockSupplier(ctx, tx, in.SupplierID); err != nil {
				return err
			}
		}
		return writeIntakeFields(ctx, tx, id, in)
	})
	if err != nil {
		return nil, err
	}
	return s.GetAnimalIntake(ctx, id)
}

// intakeLot fisten olusan alis fisi ve lotun kimlikleri; maliyet anomali kontrolu transaction disinda
// (mevcut CreatePurchaseReceipt gibi) bu bilgilerle calisir.
type intakeLot struct {
	receiptID, lotID, itemID string
	unitPrice                decimal.Decimal
}

// createIntakeLotInTx fisin karkasini mevcut alis akisiyla stoga alir (Faz IV Bolum 3.4):
// tek satirli alis fisi, lot numarasi oncelik sirasi: overrideLotNo > a.ManualLotNo > otomatik (KZ/DN-YYYY-NNN).
// Birim maliyet = round4(toplam maliyet / karkas kg), beyan edilen toplam yok.
func createIntakeLotInTx(ctx context.Context, tx *sql.Tx, a *domain.AnimalIntake, warehouseID string,
	receivedAt time.Time, carcassKg, totalCost decimal.Decimal, overrideLotNo *string) (*intakeLot, error) {
	code := domain.CarcassItemCode(a.Species, a.CarcassKind)
	var itemID string
	err := tx.QueryRowContext(ctx, `SELECT id FROM item WHERE code = ?`, code).Scan(&itemID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.Invalid("%s ürünü tanımlı değil", code)
	} else if err != nil {
		return nil, err
	}
	var lotNo string
	switch {
	case overrideLotNo != nil && strings.TrimSpace(*overrideLotNo) != "":
		lotNo = strings.TrimSpace(*overrideLotNo)
	case a.ManualLotNo != nil && strings.TrimSpace(*a.ManualLotNo) != "":
		lotNo = strings.TrimSpace(*a.ManualLotNo)
	default:
		lotNo, err = nextSequenceNo(ctx, tx, domain.AutoLotPrefix(a.Species))
		if err != nil {
			return nil, err
		}
	}
	unit := totalCost.DivRound(carcassKg, domain.AmountScale)
	day := receivedAt.UTC()
	req := domain.CreatePurchaseReceiptRequest{
		SupplierID: a.SupplierID, InvoiceNo: a.InvoiceNo, ReceivedAt: domain.NewDate(day.Year(), day.Month(), day.Day()),
		Lines: []domain.PurchaseReceiptLineRequest{{
			LotNo: lotNo, ItemID: itemID, WarehouseID: warehouseID,
			Qty: domain.NewQty(carcassKg), UnitPrice: domain.NewAmount(unit),
		}},
	}
	if err := req.Validate(); err != nil {
		return nil, err
	}
	receiptID, lotIDs, err := createPurchaseReceiptInTx(ctx, tx, req)
	if err != nil {
		return nil, err
	}
	return &intakeLot{receiptID: receiptID, lotID: lotIDs[0], itemID: itemID, unitPrice: unit}, nil
}

// ReceiveAnimalIntake taslak fisi teslim alir. Kesilmis fiste karkas lotu olusur (depo zorunlu);
// canli fiste yalniz durum degisir, lot kesimde olusur.
func (s *Store) ReceiveAnimalIntake(ctx context.Context, id string, req domain.ReceiveIntakeRequest) (*domain.AnimalIntake, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}
	var created *intakeLot
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		a, err := lockAnimalIntake(ctx, tx, id)
		if err != nil {
			return err
		}
		if a.Status != domain.IntakeDraft {
			return domain.Conflict("fis %s durumunda; yalniz taslak fis teslim alinir", a.Status)
		}
		if a.Mode == domain.IntakeModeLive {
			if req.WarehouseID != nil {
				return domain.Invalid("canli fis teslim alinirken depo secilmez; depo kesimde secilir")
			}
			if req.LotNo != nil {
				_, err = tx.ExecContext(ctx, `UPDATE animal_intake SET status = 'received', manual_lot_no = ? WHERE id = ?`, req.LotNo, id)
			} else {
				_, err = tx.ExecContext(ctx, `UPDATE animal_intake SET status = 'received' WHERE id = ?`, id)
			}
			return mapErr(err)
		}
		if req.WarehouseID == nil {
			return domain.Invalid("warehouse_id zorunlu")
		}
		if _, err := domain.ParseID(*req.WarehouseID); err != nil {
			return domain.Invalid("warehouse_id: %s", err)
		}
		created, err = createIntakeLotInTx(ctx, tx, a, *req.WarehouseID, a.WeighedAt, a.CarcassWeightKg.Decimal, a.TotalCost.Decimal, req.LotNo)
		if err != nil {
			return err
		}
		if req.LotNo != nil {
			_, err = tx.ExecContext(ctx,
				`UPDATE animal_intake SET status = 'received', manual_lot_no = ?, lot_id = ?, purchase_receipt_id = ? WHERE id = ?`,
				req.LotNo, created.lotID, created.receiptID, id)
		} else {
			_, err = tx.ExecContext(ctx,
				`UPDATE animal_intake SET status = 'received', lot_id = ?, purchase_receipt_id = ? WHERE id = ?`,
				created.lotID, created.receiptID, id)
		}
		return mapErr(err)
	})
	if err != nil {
		return nil, err
	}
	if created != nil {
		s.detectPurchaseCostAnomaly(ctx, created.receiptID, created.itemID, created.lotID, created.unitPrice)
	}
	return s.GetAnimalIntake(ctx, id)
}

// SlaughterAnimalIntake teslim alinmis canli fisin kesimini kaydeder: karkas tartilir, toplam maliyet
// (kesimhane ucreti verilmisse yenisiyle) yeniden hesaplanir ve karkas lotu olusur.
func (s *Store) SlaughterAnimalIntake(ctx context.Context, id string, req domain.SlaughterIntakeRequest) (*domain.AnimalIntake, error) {
	var created *intakeLot
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		a, err := lockAnimalIntake(ctx, tx, id)
		if err != nil {
			return err
		}
		if a.Mode != domain.IntakeModeLive {
			return domain.Conflict("kesim yalniz canli fiste kaydedilir")
		}
		if a.Status != domain.IntakeReceived {
			return domain.Conflict("fis %s durumunda; kesim yalniz teslim alinmis canli fiste kaydedilir", a.Status)
		}
		if req.SlaughteredAt.Before(a.WeighedAt) {
			return domain.Invalid("slaughtered_at tartim zamanindan once olamaz")
		}
		in := domain.InputFromIntake(*a)
		in.CarcassWeightKg, in.CarcassState = req.CarcassWeightKg, req.CarcassState
		if req.SlaughterCost != nil {
			in.SlaughterCost = req.SlaughterCost
		}
		if req.LotNo != nil {
			in.ManualLotNo = req.LotNo
		}
		if err := in.ValidateFor(domain.IntakeSlaughtered); err != nil {
			return err
		}
		if err := writeIntakeFields(ctx, tx, id, in); err != nil {
			return err
		}
		_, totalCost := in.Totals()
		created, err = createIntakeLotInTx(ctx, tx, a, req.WarehouseID, *req.SlaughteredAt, req.CarcassWeightKg.Decimal, totalCost, req.LotNo)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx,
			`UPDATE animal_intake SET status = 'slaughtered', slaughtered_at = ?, lot_id = ?, purchase_receipt_id = ? WHERE id = ?`,
			req.SlaughteredAt.UTC(), created.lotID, created.receiptID, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	s.detectPurchaseCostAnomaly(ctx, created.receiptID, created.itemID, created.lotID, created.unitPrice)
	return s.GetAnimalIntake(ctx, id)
}

// CancelAnimalIntake taslak veya teslim alinmis (henuz kesilmemis) canli fisi iptal eder. Lotu olusmus
// fis iptal edilemez: stok hareketi mevcut ters kayit akisiyla duzeltilir.
func (s *Store) CancelAnimalIntake(ctx context.Context, id string) (*domain.AnimalIntake, error) {
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		a, err := lockAnimalIntake(ctx, tx, id)
		if err != nil {
			return err
		}
		switch {
		case a.Status == domain.IntakeCancelled:
			return domain.Conflict("fis zaten iptal edilmis")
		case a.LotID != nil:
			return domain.Conflict("lotu olusmus fis iptal edilemez (lot %s)", deref(a.LotNo))
		}
		_, err = tx.ExecContext(ctx, `UPDATE animal_intake SET status = 'cancelled' WHERE id = ?`, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.GetAnimalIntake(ctx, id)
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// latestRecipeID tur ve karkas tipinin en yeni parcalama recetesi (Faz IV Bolum 3.1).
func latestRecipeID(ctx context.Context, q DBTX, species string, carcassKind *string) (string, error) {
	animalType := domain.RecipeAnimalType(species, carcassKind)
	var id string
	err := q.QueryRowContext(ctx,
		`SELECT id FROM cutting_recipe WHERE animal_type = ? ORDER BY created_at DESC, code DESC LIMIT 1`, animalType).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", domain.Invalid("%s turu icin parcalama recetesi tanimli degil", animalType)
	}
	return id, err
}

// CreateCuttingOrderFromIntake fisin lotundan taslak parcalama emri acar (deger yontemi, tum lot).
func (s *Store) CreateCuttingOrderFromIntake(ctx context.Context, id string) (*domain.CuttingOrder, error) {
	a, err := s.GetAnimalIntake(ctx, id)
	if err != nil {
		return nil, err
	}
	if a.LotID == nil {
		return nil, domain.Conflict("fisin lotu henuz olusmadi; once teslim alin veya kesimi kaydedin")
	}
	if a.CuttingOrderID != nil {
		return nil, domain.Conflict("bu lot icin parcalama emri zaten var: %s", deref(a.CuttingOrderNo))
	}
	recipeID, err := latestRecipeID(ctx, s.db, a.Species, a.CarcassKind)
	if err != nil {
		return nil, err
	}
	lot, err := getLot(ctx, s.db, *a.LotID, false)
	if err != nil {
		return nil, err
	}
	req := domain.CreateCuttingOrderRequest{
		RecipeID: recipeID, InputLotID: *a.LotID, InputWeightKg: lot.InitialQty,
		AllocationMethod: domain.MethodValue, CutAt: time.Now().UTC(),
	}
	if err := req.Validate(); err != nil {
		return nil, err
	}
	return s.CreateCuttingOrder(ctx, req)
}

// ---------------------------------------------------------------------------
// Tahmin
// ---------------------------------------------------------------------------

// supplierCuttingHistory tedarikcinin kapanmis parcalama emirleri (Bolum 4.6): girdi karkasi ve tahmin
// grubu basina fiili kg. Beklenen gruplardan biri eksik olan emir atlanir. Coklu girisli emir, tum
// lotlari ayni tedarikcidense sayilir (ayni alis farkli siniflarda, ayri fiyatli lotlarla gelebilir).
func supplierCuttingHistory(ctx context.Context, q DBTX, supplierID, species string, carcassKind *string) ([]mlclient.IntakeCuttingHistory, error) {
	animalType := domain.RecipeAnimalType(species, carcassKind)
	rows, err := q.QueryContext(ctx,
		`SELECT co.id, co.input_weight_kg
		 FROM cutting_order co
		 JOIN lot l ON l.id = co.input_lot_id
		 JOIN cutting_recipe r ON r.id = co.recipe_id
		 WHERE co.status = 'closed' AND l.supplier_id = ? AND r.animal_type = ?
		   AND NOT EXISTS (SELECT 1 FROM cutting_input ci JOIN lot il ON il.id = ci.lot_id
		                   WHERE ci.cutting_order_id = co.id AND NOT (il.supplier_id <=> l.supplier_id))
		 ORDER BY co.cut_at DESC, co.order_no DESC LIMIT ?`, supplierID, animalType, intakeHistoryLimit)
	if err != nil {
		return nil, err
	}
	type order struct {
		id    string
		input domain.Qty
	}
	var orders []order
	for rows.Next() {
		var o order
		if err := rows.Scan(&o.id, &o.input); err != nil {
			rows.Close()
			return nil, err
		}
		orders = append(orders, o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	expectedParts := domain.IntakePartsFor(species)
	isBonelessBeef := species == domain.SpeciesBeef && deref(carcassKind) == domain.CarcassKindBoneless
	out := []mlclient.IntakeCuttingHistory{}
	for _, o := range orders { // satirlar ayri sorgu: liste rows'u kapandiktan SONRA
		parts, err := cuttingOutputsByPart(ctx, q, o.id, species)
		if err != nil {
			return nil, err
		}
		if isBonelessBeef {
			if _, ok := parts["kemik_fire"]; !ok {
				parts["kemik_fire"] = "0.000"
			}
		}
		complete := true
		for _, p := range expectedParts {
			if _, ok := parts[p]; !ok {
				complete = false
				break
			}
		}
		if complete {
			out = append(out, mlclient.IntakeCuttingHistory{CarcassKg: o.input.StringFixed(domain.QtyScale), Parts: parts})
		}
	}
	return out, nil
}

// cutGroup parcanin tahmin grubu: urunun kesim tipi bu turun bir grubuysa o, degilse urun kodundan
// (DANA-OBERSCHALE + dana_but -> "but", DANA-BONFILE -> "bonfile").
func cutGroup(species, itemCode string, cutType *string) string {
	group, ok := deref(cutType), true
	if species == domain.SpeciesBeef {
		group, ok = strings.CutPrefix(group, domain.BeefCutPrefix)
	}
	if ok && slices.Contains(domain.IntakePartsFor(species), group) {
		return group
	}
	return partMLKey(itemCode)
}

func cuttingOutputsByPart(ctx context.Context, q DBTX, orderID, species string) (map[string]string, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT it.code, it.cut_type, o.actual_weight_kg FROM cutting_output o JOIN item it ON it.id = o.part_item_id
		 WHERE o.cutting_order_id = ?`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	sums := map[string]decimal.Decimal{}
	for rows.Next() {
		var code string
		var cutType *string
		var kg domain.Qty
		if err := rows.Scan(&code, &cutType, &kg); err != nil {
			return nil, err
		}
		key := cutGroup(species, code, cutType)
		sums[key] = sums[key].Add(kg.Decimal)
	}
	out := make(map[string]string, len(sums))
	for k, v := range sums {
		out[k] = v.StringFixed(domain.QtyScale)
	}
	return out, rows.Err()
}

// supplierDressingHistory tedarikcinin kesilmis canli fisleri (Bolum 4.6); karkas soguk esdegeridir.
func supplierDressingHistory(ctx context.Context, q DBTX, supplierID, species, excludeID string) ([]mlclient.IntakeDressingHistory, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT live_weight_kg, carcass_weight_kg, carcass_state FROM animal_intake
		 WHERE supplier_id = ? AND species = ? AND mode = 'live' AND status = 'slaughtered' AND id <> ?
		 ORDER BY slaughtered_at DESC LIMIT ?`, supplierID, species, excludeID, intakeHistoryLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []mlclient.IntakeDressingHistory{}
	for rows.Next() {
		var live, carcass domain.Qty
		var state string
		if err := rows.Scan(&live, &carcass, &state); err != nil {
			return nil, err
		}
		out = append(out, mlclient.IntakeDressingHistory{
			LiveKg:    live.StringFixed(domain.QtyScale),
			CarcassKg: domain.ColdEquivalentKg(carcass.Decimal, state).StringFixed(domain.QtyScale),
		})
	}
	return out, rows.Err()
}

// forecastPartInfo tahmin grubunun urunu ve satis fiyati. Fiyat, gruba giren recete satirlarinin beklenen
// orana gore ortalamasidir. Satir fiyati sirayla: urunun satis fiyati, grubun kendi urununun (DANA-BUT) satis
// fiyati, recetedeki referans fiyat (ayrintili dana recetelerinde kalkulasyon fiyatidir). Fire her zaman 0.
type forecastPartInfo struct {
	itemID, code, name string
	price              decimal.Decimal
}

func recipePartInfo(ctx context.Context, q DBTX, species string, carcassKind *string) (map[string]forecastPartInfo, error) {
	recipeID, err := latestRecipeID(ctx, q, species, carcassKind)
	if err != nil {
		return nil, err
	}
	lines, err := loadCuttingRecipeLines(ctx, q, recipeID)
	if err != nil {
		return nil, err
	}
	out := map[string]forecastPartInfo{}
	groupPrice := map[string]*domain.Amount{}
	// addGroup grubu kendi urunuyle (prefix + anahtar) acar; urun tanimli degilse verilen parca gosterilir.
	addGroup := func(key, prefix string, info forecastPartInfo) error {
		var price *domain.Amount
		err := q.QueryRowContext(ctx, `SELECT id, code, name, default_sale_price FROM item WHERE code = ?`,
			prefix+"-"+strings.ToUpper(strings.ReplaceAll(key, "_", "-"))).Scan(&info.itemID, &info.code, &info.name, &price)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		out[key], groupPrice[key] = info, price
		return nil
	}
	ratios, values := map[string]decimal.Decimal{}, map[string]decimal.Decimal{}
	for _, l := range lines {
		var def *domain.Amount
		var cutType *string
		if err := q.QueryRowContext(ctx, `SELECT default_sale_price, cut_type FROM item WHERE id = ?`, l.PartItemID).Scan(&def, &cutType); err != nil {
			return nil, err
		}
		key := cutGroup(species, l.PartItemCode, cutType)
		if _, seen := out[key]; !seen {
			prefix, _, _ := strings.Cut(l.PartItemCode, "-")
			if err := addGroup(key, prefix, forecastPartInfo{itemID: l.PartItemID, code: l.PartItemCode, name: l.PartItemName}); err != nil {
				return nil, err
			}
		}
		price := l.ReferenceSalePrice.Decimal
		switch {
		case domain.IsWastePart(key) || l.IsWaste:
			price = decimal.Zero
		case def != nil:
			price = def.Decimal
		case groupPrice[key] != nil:
			price = groupPrice[key].Decimal
		}
		ratios[key] = ratios[key].Add(l.ExpectedRatio.Decimal)
		values[key] = values[key].Add(l.ExpectedRatio.Decimal.Mul(price))
	}
	if species == domain.SpeciesBeef && deref(carcassKind) == domain.CarcassKindBoneless {
		if _, ok := out["kemik_fire"]; !ok {
			if err := addGroup("kemik_fire", "DANA", forecastPartInfo{code: "DANA-KEMIK-FIRE", name: "Dana Kemik / Fire"}); err != nil {
				return nil, err
			}
		}
	}
	for _, p := range domain.IntakePartsFor(species) {
		info, ok := out[p]
		if !ok {
			return nil, domain.Invalid("%s recetesinde %s parcasi yok", domain.RecipeAnimalType(species, carcassKind), p)
		}
		if ratios[p].IsPositive() {
			info.price = values[p].DivRound(ratios[p], domain.AmountScale)
		}
		out[p] = info
	}
	return out, nil
}

func parseQty(s string) (domain.Qty, error) {
	d, err := decimal.NewFromString(s)
	if err != nil {
		return domain.Qty{}, err
	}
	return domain.NewQty(d.Round(domain.QtyScale)), nil
}

func parseQtyRange(r mlclient.IntakeRange) (domain.QtyRange, error) {
	var out domain.QtyRange
	var err error
	if out.Low, err = parseQty(r.Low); err != nil {
		return out, err
	}
	if out.Mid, err = parseQty(r.Mid); err != nil {
		return out, err
	}
	out.High, err = parseQty(r.High)
	return out, err
}

func parseAmountRange(r mlclient.IntakeRange) (domain.AmountRange, error) {
	var out domain.AmountRange
	for dst, src := range map[*domain.Amount]string{&out.Low: r.Low, &out.Mid: r.Mid, &out.High: r.High} {
		d, err := decimal.NewFromString(src)
		if err != nil {
			return out, err
		}
		*dst = domain.NewAmount(d.Round(domain.AmountScale))
	}
	return out, nil
}

// ForecastAnimalIntake fisin parcalama tahminini hesaplar (her cagrida yeniden; saklanmaz). ML yoksa veya
// yanit veremezse 503 doner; fis islemleri bundan etkilenmez.
func (s *Store) ForecastAnimalIntake(ctx context.Context, id string) (*domain.AnimalIntakeForecast, error) {
	a, err := s.GetAnimalIntake(ctx, id)
	if err != nil {
		return nil, err
	}
	if a.Status == domain.IntakeCancelled {
		return nil, domain.Conflict("iptal edilmis fisin tahmini yok")
	}
	if s.ml == nil {
		return nil, domain.Unavailable(msgForecastUnavailable)
	}
	parts, err := recipePartInfo(ctx, s.db, a.Species, a.CarcassKind)
	if err != nil {
		return nil, err
	}

	inputs := domain.ForecastInputs{
		Mode: a.Mode, Species: a.Species, CarcassKind: a.CarcassKind, LiveWeightKg: a.LiveWeightKg, CarcassWeightKg: a.CarcassWeightKg,
		CarcassState: a.CarcassState, Sex: a.Sex, AgeClass: a.AgeClass, FatClass: a.FatClass,
		SupplierID: a.SupplierID, SupplierName: a.SupplierName,
	}
	mlIn := mlclient.IntakePredictionInput{
		Species: a.Species, CarcassKind: a.CarcassKind, Sex: a.Sex, AgeClass: a.AgeClass, FatClass: a.FatClass,
	}
	switch {
	case a.Mode == domain.IntakeModeCarcass:
		inputs.WeightBasis = domain.WeightBasisCarcassGiven
	case a.CarcassWeightKg != nil: // canli, kesildi
		inputs.WeightBasis = domain.WeightBasisCarcassMeasured
	default:
		inputs.WeightBasis = domain.WeightBasisLive
	}
	if inputs.WeightBasis == domain.WeightBasisLive {
		live := a.LiveWeightKg.StringFixed(domain.QtyScale)
		mlIn.Mode, mlIn.LiveWeightKg = domain.IntakeModeLive, &live
	} else {
		cold := domain.NewQty(domain.ColdEquivalentKg(a.CarcassWeightKg.Decimal, deref(a.CarcassState)))
		inputs.CarcassWeightColdKg = &cold
		coldStr := cold.StringFixed(domain.QtyScale)
		mlIn.Mode, mlIn.CarcassWeightKg = domain.IntakeModeCarcass, &coldStr
	}
	if mlIn.SupplierCuttingHistory, err = supplierCuttingHistory(ctx, s.db, a.SupplierID, a.Species, a.CarcassKind); err != nil {
		return nil, err
	}
	if mlIn.SupplierDressingHistory, err = supplierDressingHistory(ctx, s.db, a.SupplierID, a.Species, a.ID); err != nil {
		return nil, err
	}

	pred, err := s.ml.PredictIntake(ctx, mlIn)
	if err != nil {
		return nil, domain.Unavailable(msgForecastUnavailable)
	}
	f, err := buildForecast(a, inputs, pred, parts)
	if err != nil {
		return nil, domain.Unavailable("Tahmin servisi gecersiz yanit verdi: %s", err)
	}
	f.SupplierHistory = domain.ForecastHistory{Cutting: len(mlIn.SupplierCuttingHistory), Dressing: len(mlIn.SupplierDressingHistory)}
	if err := domain.CompleteForecast(f, a.TotalCost.Decimal); err != nil {
		return nil, err
	}
	return f, nil
}

// buildForecast ML yanitini sozlesmedeki forecast nesnesine cevirir; parca sirasi ve kumesi denetlenir.
func buildForecast(a *domain.AnimalIntake, inputs domain.ForecastInputs, pred *mlclient.IntakePrediction,
	parts map[string]forecastPartInfo) (*domain.AnimalIntakeForecast, error) {
	expectedParts := domain.IntakePartsFor(a.Species)
	regions := domain.CarcassRegionsFor(a.Species)
	if len(pred.Parts) != len(expectedParts) {
		return nil, errors.New("parca sayisi " + itoa(len(pred.Parts)))
	}
	carcass, err := parseQtyRange(pred.Carcass.IntakeRange)
	if err != nil {
		return nil, err
	}
	source := pred.Carcass.Source
	if inputs.WeightBasis == domain.WeightBasisCarcassMeasured {
		source = "measured"
	}
	f := &domain.AnimalIntakeForecast{
		IntakeID: a.ID, ComputedAt: time.Now().UTC(), Inputs: inputs, UnknownFields: pred.UnknownFields,
		Carcass: domain.CarcassForecast{QtyRange: carcass, Source: source},
		Model: domain.ForecastModel{
			Name: pred.Model.Name, Version: pred.Model.Version, Coverage: pred.Model.Coverage, Synthetic: pred.Model.Synthetic,
		},
		Warnings: pred.Warnings,
	}
	if f.UnknownFields == nil {
		f.UnknownFields = []string{}
	}
	if f.Warnings == nil {
		f.Warnings = []string{}
	}
	if pred.DressingRatio != nil && inputs.WeightBasis == domain.WeightBasisLive {
		r, err := parseAmountRange(*pred.DressingRatio)
		if err != nil {
			return nil, err
		}
		f.DressingRatio = &r
	}
	for i, p := range pred.Parts {
		if p.Part != expectedParts[i] {
			return nil, errors.New("beklenmeyen parca sirasi: " + strings.Join([]string{p.Part, expectedParts[i]}, " != "))
		}
		r, err := parseQtyRange(p.IntakeRange)
		if err != nil {
			return nil, err
		}
		info := parts[p.Part]
		fp := domain.ForecastPart{
			Part: p.Part, ItemID: info.itemID, ItemCode: info.code, ItemName: info.name,
			KgLow: r.Low, KgMid: r.Mid, KgHigh: r.High, SalePrice: domain.NewAmount(info.price),
		}
		if regions[p.Part] {
			region := p.Part
			fp.Region = &region
		}
		f.Parts = append(f.Parts, fp)
	}
	return f, nil
}

func itoa(n int) string { return decimal.NewFromInt(int64(n)).String() }
