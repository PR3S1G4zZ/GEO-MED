package http

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func registerCollectorAccounts(admin chi.Router, svc *application.CollectorAccounts) {
	admin.Route("/collectors", func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Cache-Control", "no-store")
				next.ServeHTTP(w, r)
			})
		})
		r.Get("/", func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Query().Has("id") {
				id, err := uuid.Parse(r.URL.Query().Get("id"))
				if err != nil {
					writeError(w, http.StatusBadRequest, "INVALID_UUID", "ID inválido")
					return
				}
				account, err := svc.Find(r.Context(), id)
				if err != nil && !errors.Is(err, domain.ErrNotFound) {
					mapDomainError(w, err)
					return
				}
				items := []domain.User{}
				if account != nil {
					items = append(items, *account)
				}
				writeJSON(w, http.StatusOK, map[string]any{"items": items, "has_more": false})
				return
			}
			limit, offset := 30, 0
			var err error
			if raw := r.URL.Query().Get("limit"); raw != "" {
				limit, err = strconv.Atoi(raw)
			}
			if err != nil || limit < 1 || limit > 50 {
				writeError(w, http.StatusBadRequest, "INVALID_LIMIT", "Límite entre 1 y 50")
				return
			}
			if raw := r.URL.Query().Get("offset"); raw != "" {
				offset, err = strconv.Atoi(raw)
			}
			if err != nil || offset < 0 {
				writeError(w, http.StatusBadRequest, "INVALID_OFFSET", "Página inválida")
				return
			}
			items, err := svc.List(r.Context(), limit+1, offset)
			if err != nil {
				mapDomainError(w, err)
				return
			}
			hasMore := len(items) > limit
			if items == nil {
				items = []domain.User{}
			}
			if hasMore {
				items = items[:limit]
			}
			writeJSON(w, http.StatusOK, map[string]any{"items": items, "has_more": hasMore})
		})
		r.Post("/", func(w http.ResponseWriter, r *http.Request) {
			var input struct {
				Name  string `json:"nombre"`
				Email string `json:"email"`
			}
			if !decodeCollectorAccount(w, r, &input) {
				return
			}
			user, password, err := svc.Create(r.Context(), ClaimsFromContext(r.Context()).UserID, input.Name, input.Email)
			if err != nil {
				mapDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusCreated, map[string]any{"user": user, "initial_password": password})
		})
		r.Patch("/{id}", func(w http.ResponseWriter, r *http.Request) {
			id, ok := collectorAccountID(w, r)
			if !ok {
				return
			}
			var input struct {
				Name   string `json:"nombre"`
				Email  string `json:"email"`
				Active *bool  `json:"activo"`
			}
			if !decodeCollectorAccount(w, r, &input) {
				return
			}
			if input.Active == nil {
				writeError(w, http.StatusBadRequest, "MISSING_STATUS", "Indica el estado de la cuenta")
				return
			}
			user, err := svc.Update(r.Context(), ClaimsFromContext(r.Context()).UserID, id, input.Name, input.Email, *input.Active)
			if err != nil {
				mapDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"user": user})
		})
		r.Post("/{id}/reset-password", func(w http.ResponseWriter, r *http.Request) {
			id, ok := collectorAccountID(w, r)
			if !ok {
				return
			}
			user, password, err := svc.Reset(r.Context(), ClaimsFromContext(r.Context()).UserID, id)
			if err != nil {
				mapDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"user": user, "initial_password": password})
		})
	})
}

func collectorAccountID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_UUID", "ID inválido")
		return uuid.Nil, false
	}
	return id, true
}

func decodeCollectorAccount(w http.ResponseWriter, r *http.Request, out any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	d.DisallowUnknownFields()
	var extra any
	if d.Decode(out) != nil || d.Decode(&extra) != io.EOF {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", "Cuerpo de solicitud inválido")
		return false
	}
	return true
}
