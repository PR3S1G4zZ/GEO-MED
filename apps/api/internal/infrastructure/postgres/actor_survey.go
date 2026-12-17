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

// ReadCommittedActorSurvey is called only after authorizing the point. It does not load signature bytes.
func (r *Repository) ReadCommittedActorSurvey(ctx context.Context, id uuid.UUID) (*domain.CommittedActorSurvey, error) {
	var fields []byte
	var result domain.CommittedActorSurvey
	err := r.pool.QueryRow(ctx, `SELECT datos, promedio::double precision, octet_length(firma_png) > 0 FROM encuestas_actor_privadas WHERE establecimiento_id=$1`, id).Scan(&fields, &result.Promedio, &result.TieneFirma)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil || json.Unmarshal(fields, &result.ActorSurvey) != nil {
		return nil, errors.New("no se pudo consultar la encuesta privada")
	}
	result.FirmaDataURL = ""
	return &result, nil
}

// ReadCommittedActorSignature is separate so opening metadata does not load a signature.
func (r *Repository) ReadCommittedActorSignature(ctx context.Context, id uuid.UUID) ([]byte, error) {
	var pngBytes []byte
	err := r.pool.QueryRow(ctx, `SELECT firma_png FROM encuestas_actor_privadas WHERE establecimiento_id=$1`, id).Scan(&pngBytes)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, errors.New("no se pudo consultar la firma privada")
	}
	return pngBytes, nil
}
