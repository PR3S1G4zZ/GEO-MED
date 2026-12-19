package application

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
)

type SyncService struct {
	repo             domain.GeospatialRepository
	storage          domain.FileStorage
	maxUploadBytes   int64
	inventoryClosure InventoryClosurePolicy
}

type InventoryClosurePolicy = domain.InventoryClosurePolicy

func NewSyncService(repo domain.GeospatialRepository, store domain.FileStorage, maxUploadBytes int64, options ...InventoryClosurePolicy) *SyncService {
	var policy InventoryClosurePolicy
	if len(options) > 0 {
		policy = options[0]
	}
	return &SyncService{
		inventoryClosure: policy,
		repo:             repo,
		storage:          store,
		maxUploadBytes:   maxUploadBytes,
	}
}

type StagingResponse struct {
	AlreadySynced bool                         `json:"already_synced"`
	Codigo        string                       `json:"codigo,omitempty"`
	MissingFiles  []string                     `json:"missing_files,omitempty"`
	MissingPhotos []string                     `json:"missing_photos,omitempty"`
	Priorizacion  *domain.PrioritizationResult `json:"priorizacion_resultado,omitempty"`
}

func (s *SyncService) UpsertStaging(
	ctx context.Context,
	payload domain.SyncStagingPayload,
	actorID *uuid.UUID,
	actorRole string,
) (*StagingResponse, error) {
	isAdmin := actorRole == domain.RoleAdministrador
	inventory := domain.HasInventoryFields(payload)
	payload.Nombre = domain.NormalizeText(payload.Nombre)
	payload.Responsable = domain.NormalizeText(payload.Responsable)
	var prioritization *domain.PrioritizationResult
	if inventory {
		result, err := domain.NormalizeAndValidateInventoryStagingPayload(&payload)
		if err != nil {
			return nil, err
		}
		prioritization = result
	} else {
		if len([]rune(payload.Nombre)) < 2 || len([]rune(payload.Nombre)) > 255 {
			return nil, fmt.Errorf("%w: nombre del establecimiento inválido", domain.ErrValidation)
		}
		if len([]rune(payload.Responsable)) < 2 || len([]rune(payload.Responsable)) > 255 {
			return nil, fmt.Errorf("%w: nombre del responsable inválido", domain.ErrValidation)
		}
		if err := domain.ValidateCoordinates(payload.Latitud, payload.Longitud, payload.PrecisionGPS); err != nil {
			return nil, err
		}
		if !payload.Consentimiento.Aceptado {
			return nil, fmt.Errorf("%w: el consentimiento de derechos de autor es obligatorio", domain.ErrValidation)
		}
		if strings.TrimSpace(payload.Consentimiento.VersionTerminos) == "" {
			return nil, fmt.Errorf("%w: la versión de términos de consentimiento es obligatoria", domain.ErrValidation)
		}
		if payload.ExpectedFiles.FotografiaSHA256 == "" ||
			payload.ExpectedFiles.MiniaturaSHA256 == "" ||
			payload.ExpectedFiles.FirmaSHA256 == "" {
			return nil, fmt.Errorf("%w: se requieren los hashes SHA-256 de fotografía, miniatura y firma", domain.ErrValidation)
		}
	}

	if err := s.repo.ValidateTerritory(ctx, payload.ComunaCodigo, payload.BarrioCodigo); err != nil {
		return nil, err
	}

	existing, err := s.repo.GetByID(ctx, payload.EstablecimientoID)
	if err == nil && existing != nil {
		if existing.SectorCodigo != "" {
			if err := s.repo.CanManageEstablishment(ctx, payload.EstablecimientoID, actorID, isAdmin); err != nil {
				return nil, err
			}
		} else if !isAdmin && (existing.CreadoPor == nil || actorID == nil || *existing.CreadoPor != *actorID) {
			return nil, domain.ErrForbidden
		}
		if closure := payload.CierreAutorizaciones; closure != nil {
			checker, ok := s.repo.(interface {
				MatchesCommittedInventoryClosure(context.Context, uuid.UUID, *domain.InventoryClosure) (bool, error)
			})
			if !ok {
				return nil, domain.ErrConflict
			}
			match, checkErr := checker.MatchesCommittedInventoryClosure(ctx, payload.EstablecimientoID, closure)
			if checkErr != nil {
				return nil, checkErr
			}
			if !match {
				return nil, domain.ErrConflict
			}
		}
		if payload.EncuestaActor != nil {
			checker, ok := s.repo.(interface {
				MatchesCommittedActorSurvey(context.Context, uuid.UUID, *domain.ActorSurvey) (bool, error)
			})
			if !ok {
				return nil, domain.ErrConflict
			}
			match, checkErr := checker.MatchesCommittedActorSurvey(ctx, payload.EstablecimientoID, payload.EncuestaActor)
			if checkErr != nil {
				return nil, checkErr
			}
			if !match {
				return nil, domain.ErrConflict
			}
		}
		return &StagingResponse{
			AlreadySynced: true,
			Codigo:        existing.Codigo,
		}, nil
	}
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, err
	}

	if inventory {
		// Preserve receipts already staged before a policy or terms-version change.
		existingStage, stageErr := s.repo.GetSyncStaging(ctx, payload.EstablecimientoID)
		if stageErr != nil && !errors.Is(stageErr, domain.ErrNotFound) {
			return nil, stageErr
		}
		if existingStage != nil && !isAdmin && (existingStage.CreadoPor == nil || actorID == nil || *existingStage.CreadoPor != *actorID) {
			return nil, domain.ErrForbidden
		}
		closure := payload.CierreAutorizaciones
		if closure != nil && (existingStage == nil || !domain.SameStagedInventoryClosure(closure, existingStage.Payload.CierreAutorizaciones)) {
			if !s.inventoryClosure.Enabled() || closure.VersionTerminos != s.inventoryClosure.Version {
				return nil, fmt.Errorf("%w: el cierre no está habilitado o la versión de autorización no está vigente", domain.ErrValidation)
			}
		}
		if s.inventoryClosure.Enabled() && closure == nil && existingStage == nil {
			return nil, fmt.Errorf("%w: completa las dos autorizaciones y la firma antes de enviar la ficha", domain.ErrValidation)
		}
	}
	rec, err := s.repo.UpsertSyncStaging(ctx, payload, actorID, isAdmin)
	if err != nil {
		return nil, err
	}

	missing := computeMissingFiles(rec)
	missingPhotos := computeMissingPhotos(rec)
	return &StagingResponse{
		AlreadySynced: false,
		MissingFiles:  missing,
		MissingPhotos: missingPhotos,
		Priorizacion:  prioritization,
	}, nil
}

func (s *SyncService) UploadStagedFile(
	ctx context.Context,
	establecimientoID uuid.UUID,
	tipo string,
	expectedSHA256 string,
	actorID *uuid.UUID,
	actorRole string,
	r io.Reader,
) (*domain.StagedFileInfo, error) {
	isAdmin := actorRole == domain.RoleAdministrador
	rec, err := s.repo.GetSyncStaging(ctx, establecimientoID)
	if err != nil {
		return nil, err
	}
	if err := authorizeStagingActor(rec, actorID, isAdmin); err != nil {
		return nil, err
	}
	if tipo != domain.TipoFotografia && tipo != domain.TipoMiniatura && tipo != domain.TipoFirma {
		return nil, fmt.Errorf("%w: tipo de archivo inválido", domain.ErrValidation)
	}

	data, mime, actualSHA, err := storage.ValidateAndHashImage(r, s.maxUploadBytes)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", domain.ErrValidation, err)
	}
	if expectedSHA256 != "" && !strings.EqualFold(expectedSHA256, actualSHA) {
		return nil, domain.ErrChecksumMismatch
	}
	manifestSHA256 := ""
	switch tipo {
	case domain.TipoFotografia:
		manifestSHA256 = rec.Payload.ExpectedFiles.FotografiaSHA256
	case domain.TipoMiniatura:
		manifestSHA256 = rec.Payload.ExpectedFiles.MiniaturaSHA256
	case domain.TipoFirma:
		manifestSHA256 = rec.Payload.ExpectedFiles.FirmaSHA256
	}
	if manifestSHA256 == "" || !strings.EqualFold(manifestSHA256, actualSHA) {
		return nil, domain.ErrChecksumMismatch
	}
	if previous, exists := rec.UploadedFiles[tipo]; exists {
		if !strings.EqualFold(previous.Checksum, actualSHA) {
			return nil, domain.ErrConflict
		}
		return &previous, nil
	}

	ext := "jpg"
	if mime == "image/png" {
		ext = "png"
	} else if mime == "image/webp" {
		ext = "webp"
	}

	// Content-addressed staging keys prevent concurrent requests with different
	// bytes from replacing evidence already uploaded under the same logical slot.
	key := fmt.Sprintf("establishments/%s/staging/%s/%s.%s", establecimientoID, tipo, actualSHA, ext)
	if err := s.storage.Put(ctx, key, bytes.NewReader(data), int64(len(data)), mime); err != nil {
		return nil, err
	}

	info := domain.StagedFileInfo{
		Tipo:       tipo,
		StorageKey: key,
		MimeType:   mime,
		Tamano:     int64(len(data)),
		Checksum:   actualSHA,
		CreadoPor:  actorID,
	}

	if _, err := s.repo.RecordStagedFile(ctx, establecimientoID, info, actorID, isAdmin); err != nil {
		return nil, err
	}
	return &info, nil
}

func (s *SyncService) UploadStagedInventoryPhoto(
	ctx context.Context,
	establecimientoID uuid.UUID,
	photoID uuid.UUID,
	expectedSHA256 string,
	actorID *uuid.UUID,
	actorRole string,
	r io.Reader,
) (*domain.StagedFileInfo, error) {
	isAdmin := actorRole == domain.RoleAdministrador
	rec, err := s.repo.GetSyncStaging(ctx, establecimientoID)
	if err != nil {
		return nil, err
	}
	if err := authorizeStagingActor(rec, actorID, isAdmin); err != nil {
		return nil, err
	}
	if !domain.HasInventoryFields(rec.Payload) {
		return nil, fmt.Errorf("%w: el staging no contiene una ficha de inventario", domain.ErrValidation)
	}
	var photo *domain.InventoryPhotoManifest
	for i := range rec.Payload.Fotografias {
		if rec.Payload.Fotografias[i].ID == photoID {
			photo = &rec.Payload.Fotografias[i]
			break
		}
	}
	if photo == nil {
		return nil, fmt.Errorf("%w: fotografía no declarada en el manifest", domain.ErrValidation)
	}
	if expectedSHA256 == "" || !strings.EqualFold(expectedSHA256, photo.SHA256) {
		return nil, domain.ErrChecksumMismatch
	}

	data, mime, actualSHA, err := storage.ValidateAndHashImage(r, s.maxUploadBytes)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", domain.ErrValidation, err)
	}
	if !strings.EqualFold(actualSHA, photo.SHA256) || !strings.EqualFold(actualSHA, expectedSHA256) {
		return nil, domain.ErrChecksumMismatch
	}
	if photo.MimeType != "" && !strings.EqualFold(photo.MimeType, mime) {
		return nil, fmt.Errorf("%w: el MIME no coincide con el manifest", domain.ErrValidation)
	}
	if photo.Size > 0 && photo.Size != int64(len(data)) {
		return nil, fmt.Errorf("%w: el tamaño no coincide con el manifest", domain.ErrValidation)
	}

	ext := extensionForMime(mime)
	key := fmt.Sprintf("establishments/%s/inventory-photos/%s/%s.%s", establecimientoID, photoID, actualSHA, ext)
	if err := s.storage.Put(ctx, key, bytes.NewReader(data), int64(len(data)), mime); err != nil {
		return nil, err
	}
	info := domain.StagedFileInfo{
		Tipo:       domain.TipoFotoInventario,
		ID:         &photoID,
		StorageKey: key,
		MimeType:   mime,
		Tamano:     int64(len(data)),
		Checksum:   actualSHA,
		CreadoPor:  actorID,
	}
	if _, err := s.repo.RecordStagedFile(ctx, establecimientoID, info, actorID, isAdmin); err != nil {
		return nil, err
	}
	return &info, nil
}

func (s *SyncService) Commit(
	ctx context.Context,
	establecimientoID uuid.UUID,
	actorID *uuid.UUID,
	actorRole string,
) (*CommitProjection, bool, error) {
	isAdmin := actorRole == domain.RoleAdministrador
	est, idempotent, err := s.repo.CommitStagedEstablishment(ctx, establecimientoID, actorID, isAdmin)
	if err != nil {
		return nil, false, err
	}
	pub := ToPublicProjection(*est)
	response := &CommitProjection{PublicEstablecimiento: pub}
	if est.SectorCodigo != "" {
		response.SectorCodigo = est.SectorCodigo
		response.Priorizacion = est.Prioritization
		photos, photosErr := s.repo.ListInventoryPhotos(ctx, establecimientoID)
		if photosErr != nil {
			return nil, false, photosErr
		}
		for i := range photos {
			u := fmt.Sprintf("/api/v1/inventory/%s/photos/%s", establecimientoID, photos[i].ID)
			photos[i].DownloadURL = &u
		}
		response.Fotografias = photos
	}
	return response, idempotent, nil
}

func (s *SyncService) UploadInventoryPhoto(
	ctx context.Context,
	establecimientoID uuid.UUID,
	photoID uuid.UUID,
	replacePhotoID *uuid.UUID,
	expectedSHA256 string,
	actorID *uuid.UUID,
	actorRole string,
	r io.Reader,
) (*domain.InventoryPhoto, error) {
	if actorID == nil {
		return nil, domain.ErrUnauthorized
	}
	if actorRole != domain.RoleAdministrador {
		return nil, domain.ErrForbidden
	}
	if err := s.repo.CanManageEstablishment(ctx, establecimientoID, actorID, true); err != nil {
		return nil, err
	}
	if photoID == uuid.Nil || expectedSHA256 == "" {
		return nil, fmt.Errorf("%w: UUID y checksum de fotografía obligatorios", domain.ErrValidation)
	}
	data, mime, actualSHA, err := storage.ValidateAndHashImage(r, s.maxUploadBytes)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", domain.ErrValidation, err)
	}
	if !strings.EqualFold(expectedSHA256, actualSHA) {
		return nil, domain.ErrChecksumMismatch
	}
	key := fmt.Sprintf("establishments/%s/inventory-photos/%s/%s.%s", establecimientoID, photoID, actualSHA, extensionForMime(mime))
	if err := s.storage.Put(ctx, key, bytes.NewReader(data), int64(len(data)), mime); err != nil {
		return nil, err
	}
	photo, err := s.repo.SaveInventoryPhoto(ctx, establecimientoID, domain.InventoryPhoto{
		ID: photoID, EstablecimientoID: establecimientoID, MimeType: mime,
		Size: int64(len(data)), SHA256: actualSHA, EsPrivado: true,
		StorageKey: key, CreadoPor: actorID, FechaCreacion: time.Now().UTC(),
	}, replacePhotoID, *actorID, true)
	if err != nil {
		// Keep the new object for recovery; the existing database photo remains
		// active because photo replacement and soft deletion share one DB transaction.
		return nil, err
	}
	u := fmt.Sprintf("/api/v1/inventory/%s/photos/%s", establecimientoID, photo.ID)
	photo.DownloadURL = &u
	return photo, nil
}

func authorizeStagingActor(rec *domain.SyncStagingRecord, actorID *uuid.UUID, isAdmin bool) error {
	if isAdmin {
		return nil
	}
	if actorID == nil {
		return domain.ErrUnauthorized
	}
	if rec == nil || rec.CreadoPor == nil || *rec.CreadoPor != *actorID {
		return domain.ErrForbidden
	}
	return nil
}

type CommitProjection struct {
	domain.PublicEstablecimiento
	SectorCodigo string                       `json:"sector_codigo,omitempty"`
	Priorizacion *domain.PrioritizationResult `json:"priorizacion,omitempty"`
	Fotografias  []domain.InventoryPhoto      `json:"fotografias,omitempty"`
}

func computeMissingFiles(rec *domain.SyncStagingRecord) []string {
	if domain.HasInventoryFields(rec.Payload) {
		return nil
	}
	expected := map[string]string{
		domain.TipoFotografia: rec.Payload.ExpectedFiles.FotografiaSHA256,
		domain.TipoMiniatura:  rec.Payload.ExpectedFiles.MiniaturaSHA256,
		domain.TipoFirma:      rec.Payload.ExpectedFiles.FirmaSHA256,
	}
	missing := make([]string, 0, 3)
	for _, tipo := range []string{domain.TipoFotografia, domain.TipoMiniatura, domain.TipoFirma} {
		uploaded, ok := rec.UploadedFiles[tipo]
		if !ok || !strings.EqualFold(uploaded.Checksum, expected[tipo]) {
			missing = append(missing, tipo)
		}
	}
	return missing
}

func computeMissingPhotos(rec *domain.SyncStagingRecord) []string {
	if !domain.HasInventoryFields(rec.Payload) {
		return nil
	}
	photos := append([]domain.InventoryPhotoManifest(nil), rec.Payload.Fotografias...)
	sort.Slice(photos, func(i, j int) bool { return photos[i].Orden < photos[j].Orden })
	missing := make([]string, 0, len(photos))
	for _, photo := range photos {
		key := stagedPhotoKey(photo.ID)
		uploaded, ok := rec.UploadedFiles[key]
		if !ok || !strings.EqualFold(uploaded.Checksum, photo.SHA256) {
			missing = append(missing, photo.ID.String())
		}
	}
	return missing
}

func stagedPhotoKey(id uuid.UUID) string {
	return domain.TipoFotoInventario + ":" + id.String()
}

func extensionForMime(mime string) string {
	switch mime {
	case "image/png":
		return "png"
	case "image/webp":
		return "webp"
	default:
		return "jpg"
	}
}
