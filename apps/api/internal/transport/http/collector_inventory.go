package http

import (
	"context"
	"net/http"
	"strconv"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type collectorInventoryReader interface {
	ListCollectorInventory(context.Context, uuid.UUID, int, int) ([]domain.CollectorInventoryRow, bool, error)
}

func handleCollectorInventory(repo domain.GeospatialRepository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		claims := ClaimsFromContext(r.Context())
		query := r.URL.Query()
		limit, offset := 30, 0
		var err error
		if query.Has("limit") {
			limit, err = strconv.Atoi(query.Get("limit"))
			if err != nil || limit < 1 || limit > 100 {
				writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Tamaño de página inválido")
				return
			}
		}
		if query.Has("offset") {
			offset, err = strconv.Atoi(query.Get("offset"))
			if err != nil || offset < 0 || offset > 1000000 {
				writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Posición de página inválida")
				return
			}
		}
		reader, ok := repo.(collectorInventoryReader)
		if !ok {
			writeError(w, http.StatusServiceUnavailable, "INVENTORY_UNAVAILABLE", "No se pudieron consultar tus fichas")
			return
		}
		items, more, err := reader.ListCollectorInventory(r.Context(), claims.UserID, limit, offset)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		var nextOffset *int
		if more {
			next := offset + limit
			nextOffset = &next
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "next_offset": nextOffset})
	}
}
