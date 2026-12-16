package http

import (
	nethttp "net/http"

	"github.com/go-chi/chi/v5"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

// ---------------------------------------------------------------------------
// dis uretim kalemli giderleri -- bkz. repo/production.go,
// docs/faz3-eksikler-gorev-dosyasi.md Bolum 3.3
// ---------------------------------------------------------------------------

func (h *handlers) listProductionExpenses(w nethttp.ResponseWriter, r *nethttp.Request) {
	items, err := h.store.ListProductionExpenses(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, map[string]any{"items": items})
}

func decodeExpense(w nethttp.ResponseWriter, r *nethttp.Request) (domain.ProductionExpenseRequest, bool) {
	var req domain.ProductionExpenseRequest
	if err := decodeBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return req, false
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return req, false
	}
	return req, true
}

func (h *handlers) createProductionExpense(w nethttp.ResponseWriter, r *nethttp.Request) {
	req, ok := decodeExpense(w, r)
	if !ok {
		return
	}
	out, err := h.store.CreateProductionExpense(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusCreated, out)
}

func (h *handlers) updateProductionExpense(w nethttp.ResponseWriter, r *nethttp.Request) {
	req, ok := decodeExpense(w, r)
	if !ok {
		return
	}
	out, err := h.store.UpdateProductionExpense(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "expense_id"), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) deleteProductionExpense(w nethttp.ResponseWriter, r *nethttp.Request) {
	if err := h.store.DeleteProductionExpense(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "expense_id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(nethttp.StatusNoContent)
}
