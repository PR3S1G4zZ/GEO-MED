package application

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type EstablishmentService struct {
	repo domain.GeospatialRepository
	auth *AuthService
}

func NewEstablishmentService(repo domain.GeospatialRepository, auth *AuthService) *EstablishmentService {
	return &EstablishmentService{repo: repo, auth: auth}
}

func ToPublicProjection(e domain.Establecimiento) domain.PublicEstablecimiento {
	var fotoURL, miniURL *string
	if e.FotografiaArchivoID != nil {
		u := fmt.Sprintf("/api/v1/files/public/%s", e.FotografiaArchivoID.String())
		fotoURL = &u
	}
	if e.MiniaturaArchivoID != nil {
		u := fmt.Sprintf("/api/v1/files/public/%s", e.MiniaturaArchivoID.String())
		miniURL = &u
	}
	return domain.PublicEstablecimiento{
		ID:                  e.ID,
		Codigo:              e.Codigo,
		Nombre:              e.Nombre,
		ComunaCodigo:        e.ComunaCodigo,
		ComunaNombre:        e.ComunaNombre,
		BarrioCodigo:        e.BarrioCodigo,
		BarrioNombre:        e.BarrioNombre,
		Latitud:             e.Latitud,
		Longitud:            e.Longitud,
		PrecisionGPS:        e.PrecisionGPS,
		FechaCaptura:        e.FechaCaptura,
		FechaSincronizacion: e.FechaSincronizacion,
		Estado:              e.Estado,
		FotografiaURL:       fotoURL,
		MiniaturaURL:        miniURL,
	}
}

func (s *EstablishmentService) ListPublic(ctx context.Context, filter domain.EstablishmentFilter) ([]domain.PublicEstablecimiento, int, error) {
	if filter.Limit <= 0 || filter.Limit > 2000 {
		filter.Limit = 500
	}
	items, total, err := s.repo.ListPublic(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	out := make([]domain.PublicEstablecimiento, 0, len(items))
	for _, e := range items {
		out = append(out, ToPublicProjection(e))
	}
	return out, total, nil
}

func (s *EstablishmentService) GetPublicByID(ctx context.Context, id uuid.UUID) (*domain.PublicEstablecimiento, error) {
	e, err := s.repo.GetPublicByID(ctx, id)
	if err != nil {
		return nil, err
	}
	pub := ToPublicProjection(*e)
	return &pub, nil
}

func (s *EstablishmentService) ListAdmin(ctx context.Context, filter domain.EstablishmentFilter) ([]domain.AdminEstablecimiento, int, error) {
	items, total, err := s.repo.ListAdmin(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	for i := range items {
		s.hydrateAdminURLs(&items[i])
	}
	return items, total, nil
}

func (s *EstablishmentService) GetAdminByID(ctx context.Context, id uuid.UUID) (*domain.AdminEstablecimiento, []domain.AuditEntry, error) {
	item, audit, err := s.repo.GetAdminByID(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	s.hydrateAdminURLs(item)
	return item, audit, nil
}

func (s *EstablishmentService) UpdateAdmin(ctx context.Context, id uuid.UUID, patch domain.EstablishmentUpdate, actorID uuid.UUID) (*domain.AdminEstablecimiento, error) {
	if patch.Nombre != nil {
		trimmed := domain.NormalizeText(*patch.Nombre)
		if len([]rune(trimmed)) < 2 || len([]rune(trimmed)) > 255 {
			return nil, fmt.Errorf("%w: nombre inválido", domain.ErrValidation)
		}
		patch.Nombre = &trimmed
	}
	if patch.Responsable != nil {
		trimmed := domain.NormalizeText(*patch.Responsable)
		if len([]rune(trimmed)) < 2 || len([]rune(trimmed)) > 255 {
			return nil, fmt.Errorf("%w: responsable inválido", domain.ErrValidation)
		}
		patch.Responsable = &trimmed
	}
	if patch.Estado != nil && *patch.Estado != domain.EstadoActivo && *patch.Estado != domain.EstadoInactivo {
		return nil, fmt.Errorf("%w: estado inválido", domain.ErrValidation)
	}
	if patch.ComunaCodigo != nil {
		if err := s.repo.ValidateTerritory(ctx, *patch.ComunaCodigo, patch.BarrioCodigo); err != nil {
			return nil, err
		}
	}

	updated, err := s.repo.UpdateEstablishment(ctx, id, patch, actorID)
	if err != nil {
		return nil, err
	}
	s.hydrateAdminURLs(updated)
	return updated, nil
}

func (s *EstablishmentService) hydrateAdminURLs(item *domain.AdminEstablecimiento) {
	if item.Consentimiento != nil && item.Consentimiento.FirmaArchivoID != uuid.Nil && s.auth != nil {
		u := s.auth.SignPrivateFileURL(item.Consentimiento.FirmaArchivoID, 15*time.Minute)
		item.FirmaURL = &u
	}
}
