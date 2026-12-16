package http

import (
	nethttp "net/http"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

func (h *handlers) getSettings(w nethttp.ResponseWriter, r *nethttp.Request) {
	out, err := h.store.GetSettings(r.Context())
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) updateSettings(w nethttp.ResponseWriter, r *nethttp.Request) {
	var req domain.UpdateAppSettingsRequest
	if err := decodeBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.UpdateSettings(r.Context(), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}
