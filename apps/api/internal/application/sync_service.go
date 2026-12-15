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
	repo           domain.GeospatialRepository
	storage        domain.FileStorage
	maxUploadBytes int64
}

func NewSyncService(repo domain.GeospatialRepository, store domain.FileStorage, maxUploadBytes int64) *SyncService {
	return &SyncService{
		repo:           repo,
		storage:        store,
		maxUploadBytes: maxUploadBytes,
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
	inventory := hasInventoryFields(payload)
	payload.Nombre = domain.NormalizeText(payload.Nombre)
	payload.Responsable = domain.NormalizeText(payload.Responsable)
	if len([]rune(payload.Nombre)) < 2 || len([]rune(payload.Nombre)) > 255 {
		return nil, fmt.Errorf("%w: nombre del establecimiento inválido", domain.ErrValidation)
	}
	var prioritization *domain.PrioritizationResult
	if inventory {
		normalizeInventoryFields(&payload)
		if err := validateInventoryPayload(payload); err != nil {
			return nil, err
		}
		if !payload.FechaCaptura.IsZero() && !payload.FechaCaptura.Equal(payload.GPS.FechaCaptura) {
			return nil, fmt.Errorf("%w: fecha_captura debe coincidir con la captura GPS", domain.ErrValidation)
		}
		result, err := domain.ComputePrioritization(*payload.Priorizacion, payload.VersionFormula)
		if err != nil {
			return nil, err
		}
		prioritization = &result
		payload.Latitud = *payload.GPS.Latitud
		payload.Longitud = *payload.GPS.Longitud
		payload.PrecisionGPS = *payload.GPS.PrecisionGPS
		payload.FechaCaptura = payload.GPS.FechaCaptura
		if payload.Responsable != "" && (len([]rune(payload.Responsable)) < 2 || len([]rune(payload.Responsable)) > 255) {
			return nil, fmt.Errorf("%w: nombre de responsable privado inválido", domain.ErrValidation)
		}
	} else {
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
		if err := s.repo.CanManageEstablishment(ctx, payload.EstablecimientoID, actorID, isAdmin); err != nil {
			return nil, err
		}
		return &StagingResponse{
			AlreadySynced: true,
			Codigo:        existing.Codigo,
		}, nil
	}
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, err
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
	if !hasInventoryFields(rec.Payload) {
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
	isAdmin := actorRole == domain.RoleAdministrador
	if err := s.repo.CanManageEstablishment(ctx, establecimientoID, actorID, isAdmin); err != nil {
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
	}, replacePhotoID, *actorID, isAdmin)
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
	if hasInventoryFields(rec.Payload) {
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
	if !hasInventoryFields(rec.Payload) {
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

func hasInventoryFields(payload domain.SyncStagingPayload) bool {
	return payload.SectorCodigo != "" || payload.Priorizacion != nil || payload.VersionFormula != "" ||
		len(payload.Fotografias) > 0 || payload.GPS != nil || payload.Tipo != "" || payload.Ruta != "" ||
		payload.Subruta != "" || payload.Descripcion != "" || payload.Categoria != "" || payload.Direccion != "" ||
		payload.BarrioVeredaTexto != "" || payload.ContactoPrivado != "" || payload.RNT != "" ||
		payload.Operacion != "" || payload.Servicios != "" || payload.Accesibilidad != "" ||
		payload.Seguridad != "" || payload.Sostenibilidad != "" || payload.Acuerdos != ""
}

func validateInventoryPayload(payload domain.SyncStagingPayload) error {
	if payload.SectorCodigo == "" || payload.Priorizacion == nil || payload.VersionFormula == "" || payload.Tipo == "" {
		return fmt.Errorf("%w: la ficha requiere sector_codigo, tipo, priorizacion y version_formula", domain.ErrValidation)
	}
	if err := domain.ValidateSectorCode(payload.SectorCodigo); err != nil {
		return err
	}
	if _, err := domain.ComputePrioritization(*payload.Priorizacion, payload.VersionFormula); err != nil {
		return err
	}
	if payload.GPS == nil || payload.GPS.Latitud == nil || payload.GPS.Longitud == nil || payload.GPS.PrecisionGPS == nil || payload.GPS.FechaCaptura.IsZero() {
		return fmt.Errorf("%w: la ficha final requiere una lectura GPS real completa", domain.ErrValidation)
	}
	if payload.GPS.Metodo != "web_geolocation" {
		return fmt.Errorf("%w: método GPS inválido", domain.ErrValidation)
	}
	if err := domain.ValidateCoordinates(*payload.GPS.Latitud, *payload.GPS.Longitud, *payload.GPS.PrecisionGPS); err != nil {
		return err
	}
	if len([]rune(payload.Tipo)) < 2 || len([]rune(payload.Tipo)) > 120 {
		return fmt.Errorf("%w: tipo de ficha inválido", domain.ErrValidation)
	}
	textFields := []struct {
		name  string
		value string
		limit int
	}{
		{"ruta", payload.Ruta, 255}, {"subruta", payload.Subruta, 255},
		{"descripcion", payload.Descripcion, 4000}, {"categoria", payload.Categoria, 255},
		{"direccion", payload.Direccion, 512}, {"barrio_vereda_texto", payload.BarrioVeredaTexto, 255},
		{"contacto_privado", payload.ContactoPrivado, 255}, {"rnt", payload.RNT, 64},
		{"operacion", payload.Operacion, 4000}, {"servicios", payload.Servicios, 4000},
		{"accesibilidad", payload.Accesibilidad, 4000}, {"seguridad", payload.Seguridad, 4000},
		{"sostenibilidad", payload.Sostenibilidad, 4000}, {"acuerdos", payload.Acuerdos, 4000},
	}
	for _, field := range textFields {
		if len([]rune(field.value)) > field.limit {
			return fmt.Errorf("%w: %s supera el máximo de %d caracteres", domain.ErrValidation, field.name, field.limit)
		}
	}
	if len(payload.Fotografias) < 1 || len(payload.Fotografias) > 5 {
		return fmt.Errorf("%w: la galería debe incluir entre 1 y 5 fotografías", domain.ErrValidation)
	}
	seenIDs := make(map[uuid.UUID]struct{}, len(payload.Fotografias))
	seenOrders := make(map[int]struct{}, len(payload.Fotografias))
	for _, photo := range payload.Fotografias {
		if photo.ID == uuid.Nil || photo.Orden < 1 || photo.Orden > len(payload.Fotografias) {
			return fmt.Errorf("%w: manifest de fotografías inválido", domain.ErrValidation)
		}
		if _, exists := seenIDs[photo.ID]; exists {
			return fmt.Errorf("%w: UUID de fotografía duplicado", domain.ErrValidation)
		}
		seenIDs[photo.ID] = struct{}{}
		if _, exists := seenOrders[photo.Orden]; exists {
			return fmt.Errorf("%w: orden de fotografía duplicado", domain.ErrValidation)
		}
		seenOrders[photo.Orden] = struct{}{}
		if len(photo.SHA256) != 64 {
			return fmt.Errorf("%w: checksum de fotografía inválido", domain.ErrValidation)
		}
		for _, r := range photo.SHA256 {
			if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
				return fmt.Errorf("%w: checksum de fotografía inválido", domain.ErrValidation)
			}
		}
		if photo.Size < 0 {
			return fmt.Errorf("%w: tamaño de fotografía inválido", domain.ErrValidation)
		}
		if photo.MimeType != "" && photo.MimeType != "image/jpeg" && photo.MimeType != "image/png" && photo.MimeType != "image/webp" {
			return fmt.Errorf("%w: MIME de fotografía inválido", domain.ErrValidation)
		}
	}
	for order := 1; order <= len(payload.Fotografias); order++ {
		if _, exists := seenOrders[order]; !exists {
			return fmt.Errorf("%w: el orden de fotografías debe ser consecutivo desde 1", domain.ErrValidation)
		}
	}
	var cover *domain.InventoryPhotoManifest
	for i := range payload.Fotografias {
		if payload.Fotografias[i].Orden == 1 {
			cover = &payload.Fotografias[i]
			break
		}
	}
	if cover == nil {
		return fmt.Errorf("%w: falta la foto de portada (orden 1)", domain.ErrValidation)
	}
	return nil
}

func normalizeInventoryFields(payload *domain.SyncStagingPayload) {
	fields := []*string{
		&payload.Nombre, &payload.Responsable, &payload.ComunaCodigo,
		&payload.Ruta, &payload.Subruta, &payload.Tipo, &payload.Descripcion,
		&payload.Categoria, &payload.Direccion, &payload.BarrioVeredaTexto,
		&payload.ContactoPrivado, &payload.RNT, &payload.Operacion, &payload.Servicios,
		&payload.Accesibilidad, &payload.Seguridad, &payload.Sostenibilidad, &payload.Acuerdos,
	}
	for _, value := range fields {
		*value = strings.TrimSpace(*value)
	}
	if payload.BarrioCodigo != nil {
		trimmed := strings.TrimSpace(*payload.BarrioCodigo)
		if trimmed == "" {
			payload.BarrioCodigo = nil
		} else {
			payload.BarrioCodigo = &trimmed
		}
	}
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
