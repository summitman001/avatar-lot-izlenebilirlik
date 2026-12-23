package repo

import (
	"context"
	"database/sql"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

const (
	settingCuttingMethod    = "cutting_default_allocation_method"
	settingCuttingTolerance = "cutting_weight_tolerance_kg"
	settingChatbotModel     = "chatbot_model"
	settingChatbotAPIKey    = "chatbot_api_key"
)

// getSettings tabloda olmayan anahtarlar icin domain.DefaultAppSettings degerlerini doner.
func getSettings(ctx context.Context, q DBTX) (*domain.AppSettings, error) {
	out := domain.DefaultAppSettings()
	rows, err := q.QueryContext(ctx, `SELECT key_name, value_str FROM app_setting`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return nil, err
		}
		switch key {
		case settingCuttingMethod:
			out.CuttingDefaultAllocationMethod = value
		case settingCuttingTolerance:
			d, err := decimal.NewFromString(value)
			if err != nil {
				return nil, err
			}
			out.CuttingWeightToleranceKg = domain.NewQty(d)
		case settingChatbotModel:
			out.ChatbotModel = value
		case settingChatbotAPIKey:
			// shortcut: anahtar tabloda duz metin durur, veritabani veya yedegi paylasilacaksa sifrelenmeli.
			out.ChatbotAPIKey, out.ChatbotAPIKeySet = value, value != ""
		}
	}
	return &out, rows.Err()
}

func (s *Store) GetSettings(ctx context.Context) (*domain.AppSettings, error) {
	return getSettings(ctx, s.db)
}

func (s *Store) UpdateSettings(ctx context.Context, req domain.UpdateAppSettingsRequest) (*domain.AppSettings, error) {
	var out *domain.AppSettings
	err := s.InTx(ctx, func(tx *sql.Tx) error {
		values := map[string]string{}
		if req.CuttingDefaultAllocationMethod != nil {
			values[settingCuttingMethod] = *req.CuttingDefaultAllocationMethod
		}
		if req.CuttingWeightToleranceKg != nil {
			values[settingCuttingTolerance] = req.CuttingWeightToleranceKg.StringFixed(domain.QtyScale)
		}
		if req.ChatbotModel != nil {
			values[settingChatbotModel] = *req.ChatbotModel
		}
		if req.ChatbotAPIKey != nil {
			values[settingChatbotAPIKey] = *req.ChatbotAPIKey
		}
		for key, value := range values {
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO app_setting (key_name, value_str) VALUES (?, ?) AS new
				 ON DUPLICATE KEY UPDATE value_str = new.value_str`, key, value); err != nil {
				return mapErr(err)
			}
		}
		var err error
		out, err = getSettings(ctx, tx)
		return err
	})
	return out, err
}
