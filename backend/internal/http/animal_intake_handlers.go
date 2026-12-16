package http

import (
	"encoding/json"
	nethttp "net/http"
	"sort"

	"github.com/go-chi/chi/v5"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/repo"
)

// ---------------------------------------------------------------------------
// hayvan giris fisi (animal-intakes) -- bkz. repo/animal_intake.go,
// docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.4
// ---------------------------------------------------------------------------

func (h *handlers) listAnimalIntakes(w nethttp.ResponseWriter, r *nethttp.Request) {
	p, err := pageFrom(r)
	if err != nil {
		writeError(w, r, err)
		return
	}
	q := r.URL.Query()
	items, err := h.store.ListAnimalIntakes(r.Context(), repo.AnimalIntakeFilter{
		Status: q.Get("status"), Mode: q.Get("mode"), Species: q.Get("species"), SupplierID: q.Get("supplier_id"), Page: p,
	})
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, map[string]any{"items": items})
}

func (h *handlers) getAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	out, err := h.store.GetAnimalIntake(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) createAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var req domain.AnimalIntakeInput
	if err := decodeBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.CreateAnimalIntake(r.Context(), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusCreated, out)
}

// patchAnimalIntake: govde alan -> ham JSON olarak okunur ki eksik alan ile null ayrilabilsin.
// Bilinmeyen alan 400, durumda izinli olmayan alan 409 doner.
func (h *handlers) patchAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var patch map[string]json.RawMessage
	if err := decodeBody(w, r, &patch); err != nil {
		writeError(w, r, err)
		return
	}
	keys := make([]string, 0, len(patch))
	for k := range patch {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if !domain.IsKnownIntakeField(k) {
			writeError(w, r, badRequest("bilinmeyen alan: "+k))
			return
		}
	}
	out, err := h.store.PatchAnimalIntake(r.Context(), chi.URLParam(r, "id"), patch)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) receiveAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var req domain.ReceiveIntakeRequest
	if err := decodeOptionalBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.ReceiveAnimalIntake(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) slaughterAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var req domain.SlaughterIntakeRequest
	if err := decodeBody(w, r, &req); err != nil {
		writeError(w, r, err)
		return
	}
	if err := req.Validate(); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.SlaughterAnimalIntake(r.Context(), chi.URLParam(r, "id"), req)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) cancelAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var empty struct{}
	if err := decodeOptionalBody(w, r, &empty); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.CancelAnimalIntake(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}

func (h *handlers) createCuttingOrderFromIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	var empty struct{}
	if err := decodeOptionalBody(w, r, &empty); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := h.store.CreateCuttingOrderFromIntake(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusCreated, out)
}

func (h *handlers) forecastAnimalIntake(w nethttp.ResponseWriter, r *nethttp.Request) {
	out, err := h.store.ForecastAnimalIntake(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, nethttp.StatusOK, out)
}
