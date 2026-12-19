package http

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func handleCurrentInventoryClosure(policy domain.InventoryClosurePolicy) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		response := map[string]any{"habilitado": policy.Enabled()}
		if policy.Enabled() {
			response["modo"] = policy.Mode
			response["version_terminos"] = policy.Version
			response["texto"] = policy.Text
		}
		writeJSON(w, http.StatusOK, response)
	}
}

type committedInventoryClosingSignatureReader interface {
	ReadCommittedInventorySignature(context.Context, uuid.UUID) ([]byte, error)
	HasCommittedInventorySignature(context.Context, uuid.UUID) (bool, error)
}

func handleReadInventoryClosingSignature(repo domain.GeospatialRepository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		reader, ok := repo.(committedInventoryClosingSignatureReader)
		if !ok {
			writeError(w, http.StatusServiceUnavailable, "CLOSING_SIGNATURE_UNAVAILABLE", "No se puede consultar la firma del cierre")
			return
		}
		if r.URL.Query().Get("summary") == "1" {
			present, err := reader.HasCommittedInventorySignature(r.Context(), id)
			if err == nil && !present {
				err = domain.ErrNotFound
			}
			if err != nil {
				mapDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]bool{"tiene_firma": true})
			return
		}
		signature, err := reader.ReadCommittedInventorySignature(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = w.Write(signature)
	}
}
