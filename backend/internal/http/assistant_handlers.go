package http

import (
	nethttp "net/http"
	"time"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/assistant"
)

func (h *handlers) chatModels(w nethttp.ResponseWriter, r *nethttp.Request) {
	models, err := h.assistant.Models(r.Context())
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, map[string]any{"items": models})
}

func (h *handlers) chat(w nethttp.ResponseWriter, r *nethttp.Request) {
	var req assistant.Request
	if err := decodeBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return
	}
	settings, err := h.store.GetSettings(r.Context())
	if err != nil {
		writeError(w, r, err)
		return
	}
	// Model yaniti sunucunun 30 sn'lik okuma/yazma sinirini (cmd/api) asabilir; yalniz bu istekte uzatilir.
	rc, deadline := nethttp.NewResponseController(w), time.Now().Add(assistant.ReplyTimeout+5*time.Second)
	_ = rc.SetReadDeadline(deadline)
	_ = rc.SetWriteDeadline(deadline)
	reply, err := h.assistant.Reply(r.Context(), settings.ChatbotAPIKey, settings.ChatbotModel, req.Messages)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, map[string]string{"reply": reply})
}
