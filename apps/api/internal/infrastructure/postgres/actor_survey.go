package postgres

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// MatchesCommittedActorSurvey is internal and called only after authorizing the point.
func (r *Repository) MatchesCommittedActorSurvey(ctx context.Context, id uuid.UUID, incoming *domain.ActorSurvey) (bool, error) {
	var fields, pngBytes []byte
	err := r.pool.QueryRow(ctx, `SELECT datos,firma_png FROM encuestas_actor_privadas WHERE establecimiento_id=$1`, id).Scan(&fields, &pngBytes)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, errors.New("no se pudo verificar la encuesta privada")
	}
	var saved domain.ActorSurvey
	if json.Unmarshal(fields, &saved) != nil {
		return false, errors.New("no se pudo verificar la encuesta privada")
	}
	return domain.ActorSurveyEvidenceMatches(incoming, &saved, pngBytes), nil
}
