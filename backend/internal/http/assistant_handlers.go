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

// extendDeadline: model yaniti sunucunun 30 sn'lik okuma/yazma sinirini (cmd/api) asabilir; yalniz bu istekte uzatilir.
func extendDeadline(w nethttp.ResponseWriter, reply time.Duration) {
	rc, deadline := nethttp.NewResponseController(w), time.Now().Add(reply+5*time.Second)
	_ = rc.SetReadDeadline(deadline)
	_ = rc.SetWriteDeadline(deadline)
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
	extendDeadline(w, assistant.ReplyTimeout)
	answer, err := h.assistant.Reply(r.Context(), h.store, settings.ChatbotAPIKey, settings.ChatbotModel, req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, answer)
}
