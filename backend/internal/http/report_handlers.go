package http

import (
	nethttp "net/http"
	"time"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

// ---------------------------------------------------------------------------
// Faz III raporlari -- bkz. repo/reports.go, docs/faz3-eksikler-gorev-dosyasi.md Bolum 3.3
// ---------------------------------------------------------------------------

func checkDates(vals ...string) error {
	for _, v := range vals {
		if v == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", v); err != nil {
			return domain.Invalid("tarih YYYY-AA-GG olmali: %q", v)
		}
	}
	return nil
}

func reportFilter(r *nethttp.Request) (domain.ReportFilter, error) {
	q := r.URL.Query()
	f := domain.ReportFilter{
		From: q.Get("from"), To: q.Get("to"), AnimalType: q.Get("animal_type"),
		SupplierID: q.Get("supplier_id"), ItemID: q.Get("item_id"), Q: q.Get("q"), Status: q.Get("status"),
	}
	return f, checkDates(f.From, f.To)
}

func (h *handlers) reportLotProfitability(w nethttp.ResponseWriter, r *nethttp.Request) {
	f, err := reportFilter(r)
	if err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.ReportLotProfitability(r.Context(), f)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) reportYieldComparison(w nethttp.ResponseWriter, r *nethttp.Request) {
	f, err := reportFilter(r)
	if err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.ReportYieldComparison(r.Context(), f)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) reportProductionCosts(w nethttp.ResponseWriter, r *nethttp.Request) {
	f, err := reportFilter(r)
	if err != nil {
		writeError(w, r, err)
		return
	}
	f.SupplierID = r.URL.Query().Get("producer_supplier_id")
	if f.Status != "" && f.Status != domain.ProductionReceived && f.Status != domain.ProductionClosed {
		writeError(w, r, domain.Invalid("status yalniz received veya closed olabilir"))
		return
	}
	out, err := h.store.ReportProductionCosts(r.Context(), f, r.URL.Query().Get("product_item_id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) reportInventoryValuation(w nethttp.ResponseWriter, r *nethttp.Request) {
	q := r.URL.Query()
	asOf := q.Get("as_of")
	if err := checkDates(asOf); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.ReportInventoryValuation(r.Context(), asOf, q.Get("warehouse_id"), q.Get("item_type"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}
