package memory

import (
	"context"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (m *Repo) ReadCommittedActorSurvey(_ context.Context, id uuid.UUID) (*domain.CommittedActorSurvey, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.actorSurveys[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	fields := rec.datos
	fields.FirmaDataURL = ""
	fields.Respuestas = append([]int(nil), fields.Respuestas...)
	if fields.AutorizaImagen != nil {
		accepted := *fields.AutorizaImagen
		fields.AutorizaImagen = &accepted
	}
	return &domain.CommittedActorSurvey{ActorSurvey: fields, Promedio: rec.promedio, TieneFirma: len(rec.firmaPNG) > 0}, nil
}

func (m *Repo) ReadCommittedActorSignature(_ context.Context, id uuid.UUID) ([]byte, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.actorSurveys[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return append([]byte(nil), rec.firmaPNG...), nil
}
