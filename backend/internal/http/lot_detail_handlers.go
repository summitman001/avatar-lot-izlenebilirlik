package http

import (
	nethttp "net/http"

	"github.com/go-chi/chi/v5"
)

// getLotDetail GET /api/v1/lots/{id}/detail
func (h *handlers) getLotDetail(w nethttp.ResponseWriter, r *nethttp.Request) {
	out, err := h.store.GetLotDetail(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

// getLotDetailByNo GET /api/v1/lots/by-no/{lot_no}/detail
func (h *handlers) getLotDetailByNo(w nethttp.ResponseWriter, r *nethttp.Request) {
	out, err := h.store.GetLotDetailByNo(r.Context(), chi.URLParam(r, "lot_no"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}
