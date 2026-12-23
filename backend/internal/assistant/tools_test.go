package assistant

import "testing"

// Model "2.000" kg'yi iki bin sanmasin; depo kimligi gitmesin, lot numarasi bozulmasin.
func TestAlertText(t *testing.T) {
	for in, want := range map[string]string{
		"lot KUZ-2026-001, depo 01a193c8-c224-7c5e-a807-9dfc02a50aed, eldeki 0.000, satilan 2.000": "lot KUZ-2026-001, eldeki 0,000, satilan 2,000",
		"Gercek EKP (20.8714) tahmin edilenden %14.46 fazla.":                                      "Gercek EKP (20,8714) tahmin edilenden %14,46 fazla.",
	} {
		if got := alertText(in); got != want {
			t.Errorf("%q -> %q, beklenen %q", in, got, want)
		}
	}
}
