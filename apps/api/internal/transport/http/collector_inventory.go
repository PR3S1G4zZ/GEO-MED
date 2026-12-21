package http

import (
	"context"
	"net/http"
	"strconv"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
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

type collectorInventoryCounter interface {
	CountCollectorInventory(context.Context, uuid.UUID) (int, error)
}

func handleAdminCollectorInventory(repo domain.GeospatialRepository, accounts *application.CollectorAccounts) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		id, ok := collectorAccountID(w, r)
		if !ok {
			return
		}
		limit, offset := 25, 0
		q := r.URL.Query()
		var err error
		if q.Has("limit") {
			limit, err = strconv.Atoi(q.Get("limit"))
		}
		if err != nil || limit < 1 || limit > 100 {
			writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Tamaño de página inválido")
			return
		}
		if q.Has("offset") {
			offset, err = strconv.Atoi(q.Get("offset"))
		}
		if err != nil || offset < 0 || offset > 1000000 {
			writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Posición de página inválida")
			return
		}
		reader, readable := repo.(collectorInventoryReader)
		counter, countable := repo.(collectorInventoryCounter)
		if !readable || !countable {
			writeError(w, http.StatusServiceUnavailable, "INVENTORY_UNAVAILABLE", "No se pudieron consultar las fichas")
			return
		}
		if _, err := accounts.Find(r.Context(), id); err != nil {
			mapDomainError(w, err)
			return
		}
		items, _, err := reader.ListCollectorInventory(r.Context(), id, limit, offset)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		total, err := counter.CountCollectorInventory(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": total})
	}
}

type collectorActivityReader interface {
	ListCollectorActivity(context.Context, uuid.UUID, int, int) ([]domain.CollectorActivityRow, bool, error)
}

func handleAdminCollectorActivity(repo domain.GeospatialRepository, accounts *application.CollectorAccounts) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		id, ok := collectorAccountID(w, r)
		if !ok {
			return
		}
		limit, offset := 20, 0
		q := r.URL.Query()
		var err error
		if q.Has("limit") {
			limit, err = strconv.Atoi(q.Get("limit"))
		}
		if err != nil || limit < 1 || limit > 100 {
			writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Tamaño de página inválido")
			return
		}
		if q.Has("offset") {
			offset, err = strconv.Atoi(q.Get("offset"))
		}
		if err != nil || offset < 0 || offset > 1000000 {
			writeError(w, http.StatusBadRequest, "INVALID_PAGINATION", "Posición de página inválida")
			return
		}
		reader, readable := repo.(collectorActivityReader)
		if !readable {
			writeError(w, http.StatusServiceUnavailable, "ACTIVITY_UNAVAILABLE", "No se pudo consultar la actividad")
			return
		}
		if _, err := accounts.Find(r.Context(), id); err != nil {
			mapDomainError(w, err)
			return
		}
		items, more, err := reader.ListCollectorActivity(r.Context(), id, limit, offset)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "has_more": more})
	}
}
