package domain

import "github.com/shopspring/decimal"

// AppSettings GET/PUT /settings govdesidir (app_setting tablosu, migration 000014).
type AppSettings struct {
	CuttingDefaultAllocationMethod string `json:"cutting_default_allocation_method"`
	CuttingWeightToleranceKg       Qty    `json:"cutting_weight_tolerance_kg"`
}

// DefaultAppSettings tabloda satir yoksa gecerli olan degerlerdir.
func DefaultAppSettings() AppSettings {
	return AppSettings{CuttingDefaultAllocationMethod: MethodValue, CuttingWeightToleranceKg: NewQty(WeightToleranceKg)}
}

// MaxWeightToleranceKg: tolerans ayarinin ust siniri.
var MaxWeightToleranceKg = decimal.NewFromInt(5)

// UpdateAppSettingsRequest PUT /settings istegi. Gonderilmeyen alan degismez.
type UpdateAppSettingsRequest struct {
	CuttingDefaultAllocationMethod *string `json:"cutting_default_allocation_method"`
	CuttingWeightToleranceKg       *Qty    `json:"cutting_weight_tolerance_kg"`
}

func (r *UpdateAppSettingsRequest) Validate() error {
	if r.CuttingDefaultAllocationMethod == nil && r.CuttingWeightToleranceKg == nil {
		return Invalid("en az bir ayar gonderilmeli")
	}
	if m := r.CuttingDefaultAllocationMethod; m != nil && !ValidAllocationMethod(*m) {
		return Invalid("cutting_default_allocation_method gecersiz: %q", *m)
	}
	if t := r.CuttingWeightToleranceKg; t != nil && (t.IsNegative() || t.GreaterThan(MaxWeightToleranceKg)) {
		return Invalid("cutting_weight_tolerance_kg 0.000 ile 5.000 arasinda olmali")
	}
	return nil
}
