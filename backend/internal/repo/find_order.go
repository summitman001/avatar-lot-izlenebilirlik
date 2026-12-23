package repo

import "context"

// FindOrder emir/fis numarasindan ya da kimliginden kaydi bulur: kind = cutting | production | animal_intake.
func (s *Store) FindOrder(ctx context.Context, noOrID string) (kind, id string, err error) {
	err = s.db.QueryRowContext(ctx,
		`SELECT 'cutting', id FROM cutting_order WHERE order_no = ? OR id = ?
		 UNION ALL SELECT 'production', id FROM production_order WHERE order_no = ? OR id = ?
		 UNION ALL SELECT 'animal_intake', id FROM animal_intake WHERE intake_no = ? OR id = ? LIMIT 1`,
		noOrID, noOrID, noOrID, noOrID, noOrID, noOrID).Scan(&kind, &id)
	return kind, id, mapErr(err)
}
