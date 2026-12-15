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
	tipo, ruta, subruta := e.Tipo, e.Ruta, e.Subruta
	if e.Ficha != nil {
		if tipo == "" {
			tipo = e.Ficha.Tipo
		}
		if ruta == "" {
			ruta = e.Ficha.Ruta
		}
		if subruta == "" {
			subruta = e.Ficha.Subruta
		}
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
		SectorCodigo:        e.SectorCodigo,
		Tipo:                tipo,
		Ruta:                ruta,
		Subruta:             subruta,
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
	if patch.Prioritization != nil {
		if _, err := domain.ComputePrioritization(*patch.Prioritization, domain.PrioritizationFormulaV1); err != nil {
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

func (s *EstablishmentService) GetInventoryByID(ctx context.Context, id uuid.UUID, actorID *uuid.UUID, actorRole string) (*domain.AdminEstablecimiento, error) {
	isAdmin := actorRole == domain.RoleAdministrador
	if err := s.repo.CanManageEstablishment(ctx, id, actorID, isAdmin); err != nil {
		return nil, err
	}
	item, _, err := s.repo.GetAdminByID(ctx, id)
	if err != nil {
		return nil, err
	}
	s.hydrateAdminURLs(item)
	return item, nil
}

func (s *EstablishmentService) UpdateInventory(ctx context.Context, id uuid.UUID, patch domain.InventoryUpdate, actorID *uuid.UUID, actorRole string) (*domain.AdminEstablecimiento, error) {
	if actorID == nil {
		return nil, domain.ErrUnauthorized
	}
	isAdmin := actorRole == domain.RoleAdministrador
	if err := s.repo.CanManageEstablishment(ctx, id, actorID, isAdmin); err != nil {
		return nil, err
	}

	trimText := func(value **string, name string, limit, minimum int) error {
		if *value == nil {
			return nil
		}
		trimmed := domain.NormalizeText(**value)
		if len([]rune(trimmed)) > limit || len([]rune(trimmed)) < minimum {
			return fmt.Errorf("%w: campo %s inválido", domain.ErrValidation, name)
		}
		*value = &trimmed
		return nil
	}
	for _, field := range []struct {
		value   **string
		name    string
		limit   int
		minimum int
	}{
		{&patch.Nombre, "nombre", 255, 2}, {&patch.ComunaCodigo, "comuna_codigo", 16, 1},
		{&patch.BarrioCodigo, "barrio_codigo", 16, 0}, {&patch.Ruta, "ruta", 255, 0},
		{&patch.Subruta, "subruta", 255, 0}, {&patch.Tipo, "tipo", 120, 2},
		{&patch.Descripcion, "descripcion", 4000, 0}, {&patch.Categoria, "categoria", 255, 0},
		{&patch.Direccion, "direccion", 512, 0}, {&patch.BarrioVeredaTexto, "barrio_vereda_texto", 255, 0},
		{&patch.ContactoPrivado, "contacto_privado", 255, 0}, {&patch.RNT, "rnt", 64, 0},
		{&patch.Operacion, "operacion", 4000, 0}, {&patch.Servicios, "servicios", 4000, 0},
		{&patch.Accesibilidad, "accesibilidad", 4000, 0}, {&patch.Seguridad, "seguridad", 4000, 0},
		{&patch.Sostenibilidad, "sostenibilidad", 4000, 0}, {&patch.Acuerdos, "acuerdos", 4000, 0},
	} {
		if err := trimText(field.value, field.name, field.limit, field.minimum); err != nil {
			return nil, err
		}
	}
	if patch.VersionFormula != "" && patch.VersionFormula != domain.PrioritizationFormulaV1 {
		return nil, fmt.Errorf("%w: versión de fórmula de priorización desconocida", domain.ErrValidation)
	}
	if patch.Prioritization != nil {
		if _, err := domain.ComputePrioritization(*patch.Prioritization, domain.PrioritizationFormulaV1); err != nil {
			return nil, err
		}
	}
	if patch.GPS != nil {
		if patch.GPS.Latitud == nil || patch.GPS.Longitud == nil || patch.GPS.PrecisionGPS == nil || patch.GPS.FechaCaptura.IsZero() || patch.GPS.Metodo != "web_geolocation" {
			return nil, fmt.Errorf("%w: captura GPS real completa requerida", domain.ErrValidation)
		}
		if err := domain.ValidateCoordinates(*patch.GPS.Latitud, *patch.GPS.Longitud, *patch.GPS.PrecisionGPS); err != nil {
			return nil, err
		}
	}
	if patch.ComunaCodigo != nil || patch.BarrioCodigo != nil {
		current, err := s.repo.GetByID(ctx, id)
		if err != nil {
			return nil, err
		}
		comuna := current.ComunaCodigo
		barrio := current.BarrioCodigo
		if patch.ComunaCodigo != nil {
			comuna = *patch.ComunaCodigo
		}
		if patch.BarrioCodigo != nil {
			barrio = patch.BarrioCodigo
			if *patch.BarrioCodigo == "" {
				barrio = nil
			}
		}
		if err := s.repo.ValidateTerritory(ctx, comuna, barrio); err != nil {
			return nil, err
		}
	}

	updated, err := s.repo.UpdateInventoryEstablishment(ctx, id, patch, *actorID, isAdmin)
	if err != nil {
		return nil, err
	}
	s.hydrateAdminURLs(updated)
	return updated, nil
}

func (s *EstablishmentService) DeleteInventoryPhoto(ctx context.Context, id, photoID uuid.UUID, actorID *uuid.UUID, actorRole string) error {
	if actorID == nil {
		return domain.ErrUnauthorized
	}
	return s.repo.DeleteInventoryPhoto(ctx, id, photoID, *actorID, actorRole == domain.RoleAdministrador)
}

func (s *EstablishmentService) ReorderInventoryPhotos(ctx context.Context, id uuid.UUID, photoIDs []uuid.UUID, actorID *uuid.UUID, actorRole string) ([]domain.InventoryPhoto, error) {
	if actorID == nil {
		return nil, domain.ErrUnauthorized
	}
	photos, err := s.repo.ReorderInventoryPhotos(ctx, id, photoIDs, *actorID, actorRole == domain.RoleAdministrador)
	if err != nil {
		return nil, err
	}
	for i := range photos {
		u := fmt.Sprintf("/api/v1/inventory/%s/photos/%s", id, photos[i].ID)
		photos[i].DownloadURL = &u
	}
	return photos, nil
}

func (s *EstablishmentService) hydrateAdminURLs(item *domain.AdminEstablecimiento) {
	if item.Consentimiento != nil && item.Consentimiento.FirmaArchivoID != uuid.Nil && s.auth != nil {
		u := s.auth.SignPrivateFileURL(item.Consentimiento.FirmaArchivoID, 15*time.Minute)
		item.FirmaURL = &u
	}
	for i := range item.Fotografias {
		u := fmt.Sprintf("/api/v1/inventory/%s/photos/%s", item.ID, item.Fotografias[i].ID)
		item.Fotografias[i].DownloadURL = &u
	}
}
