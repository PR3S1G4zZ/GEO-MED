package http

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// Separate from ordinary point detail, exports, and staging.
type committedActorSurveyReader interface {
	ReadCommittedActorSurvey(context.Context, uuid.UUID) (*domain.CommittedActorSurvey, error)
	ReadCommittedActorSignature(context.Context, uuid.UUID) ([]byte, error)
}

func actorSurveyNoStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		next.ServeHTTP(w, r)
	})
}

func handleReadActorSurvey(repo domain.GeospatialRepository, signature bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		if err := repo.CanManageEstablishment(r.Context(), id, &claims.UserID, claims.Rol == domain.RoleAdministrador); err != nil {
			mapDomainError(w, err)
			return
		}
		reader, ok := repo.(committedActorSurveyReader)
		if !ok {
			writeError(w, http.StatusServiceUnavailable, "SURVEY_UNAVAILABLE", "No se puede consultar la encuesta")
			return
		}
		if signature {
			pngBytes, err := reader.ReadCommittedActorSignature(r.Context(), id)
			if err != nil {
				mapDomainError(w, err)
				return
			}
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			_, _ = w.Write(pngBytes)
			return
		}

		survey, err := reader.ReadCommittedActorSurvey(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		if r.URL.Query().Get("summary") == "1" {
			writeJSON(w, http.StatusOK, map[string]bool{"tiene_firma": survey.TieneFirma})
			return
		}
		survey.FirmaDataURL = ""
		writeJSON(w, http.StatusOK, survey)
	}
}
