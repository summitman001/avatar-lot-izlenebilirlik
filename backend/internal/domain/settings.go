package domain

import (
	"strings"

	"github.com/shopspring/decimal"
)

// AppSettings GET/PUT /settings govdesidir (app_setting tablosu, migration 000014).
type AppSettings struct {
	CuttingDefaultAllocationMethod string `json:"cutting_default_allocation_method"`
	CuttingWeightToleranceKg       Qty    `json:"cutting_weight_tolerance_kg"`
	ChatbotModel                   string `json:"chatbot_model"`
	ChatbotAPIKeySet               bool   `json:"chatbot_api_key_set"`
	// ChatbotAPIKey hicbir yanitta donmez; istemci yalnizca kayitli olup olmadigini gorur.
	ChatbotAPIKey string `json:"-"`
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
	ChatbotModel                   *string `json:"chatbot_model"`
	ChatbotAPIKey                  *string `json:"chatbot_api_key"` // bos metin kayitli anahtari siler
}

func (r *UpdateAppSettingsRequest) Validate() error {
	if r.CuttingDefaultAllocationMethod == nil && r.CuttingWeightToleranceKg == nil && r.ChatbotModel == nil && r.ChatbotAPIKey == nil {
		return Invalid("en az bir ayar gonderilmeli")
	}
	if m := r.CuttingDefaultAllocationMethod; m != nil && !ValidAllocationMethod(*m) {
		return Invalid("cutting_default_allocation_method gecersiz: %q", *m)
	}
	if t := r.CuttingWeightToleranceKg; t != nil && (t.IsNegative() || t.GreaterThan(MaxWeightToleranceKg)) {
		return Invalid("cutting_weight_tolerance_kg 0.000 ile 5.000 arasinda olmali")
	}
	for field, v := range map[string]*string{"chatbot_model": r.ChatbotModel, "chatbot_api_key": r.ChatbotAPIKey} {
		// 255: app_setting.value_str. Anahtar HTTP basligina yazilir; bosluk ve ASCII disi karakter gecemez.
		if v != nil && (len(*v) > 255 || strings.ContainsFunc(*v, func(c rune) bool { return c <= ' ' || c > '~' })) {
			return Invalid("%s gecersiz: bosluk veya ozel karakter iceremez", field)
		}
	}
	return nil
}
