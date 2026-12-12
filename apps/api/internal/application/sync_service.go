package application

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"strings"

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
	AlreadySynced bool     `json:"already_synced"`
	Codigo        string   `json:"codigo,omitempty"`
	MissingFiles  []string `json:"missing_files,omitempty"`
}

func (s *SyncService) UpsertStaging(
	ctx context.Context,
	payload domain.SyncStagingPayload,
	actorID *uuid.UUID,
) (*StagingResponse, error) {
	payload.Nombre = domain.NormalizeText(payload.Nombre)
	payload.Responsable = domain.NormalizeText(payload.Responsable)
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

	if err := s.repo.ValidateTerritory(ctx, payload.ComunaCodigo, payload.BarrioCodigo); err != nil {
		return nil, err
	}

	existing, err := s.repo.GetByID(ctx, payload.EstablecimientoID)
	if err == nil && existing != nil {
		return &StagingResponse{
			AlreadySynced: true,
			Codigo:        existing.Codigo,
		}, nil
	}

	rec, err := s.repo.UpsertSyncStaging(ctx, payload, actorID)
	if err != nil {
		return nil, err
	}

	missing := computeMissingFiles(rec)
	return &StagingResponse{
		AlreadySynced: false,
		MissingFiles:  missing,
	}, nil
}

func (s *SyncService) UploadStagedFile(
	ctx context.Context,
	establecimientoID uuid.UUID,
	tipo string,
	expectedSHA256 string,
	r io.Reader,
) (*domain.StagedFileInfo, error) {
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

	ext := "jpg"
	if mime == "image/png" {
		ext = "png"
	} else if mime == "image/webp" {
		ext = "webp"
	}

	key := fmt.Sprintf("establishments/%s/%s.%s", establecimientoID.String(), tipo, ext)
	if err := s.storage.Put(ctx, key, bytes.NewReader(data), int64(len(data)), mime); err != nil {
		return nil, err
	}

	info := domain.StagedFileInfo{
		Tipo:       tipo,
		StorageKey: key,
		MimeType:   mime,
		Tamano:     int64(len(data)),
		Checksum:   actualSHA,
	}

	if _, err := s.repo.RecordStagedFile(ctx, establecimientoID, info); err != nil {
		return nil, err
	}
	return &info, nil
}

func (s *SyncService) Commit(
	ctx context.Context,
	establecimientoID uuid.UUID,
	actorID *uuid.UUID,
) (*domain.PublicEstablecimiento, bool, error) {
	est, idempotent, err := s.repo.CommitStagedEstablishment(ctx, establecimientoID, actorID)
	if err != nil {
		return nil, false, err
	}
	pub := ToPublicProjection(*est)
	return &pub, idempotent, nil
}

func computeMissingFiles(rec *domain.SyncStagingRecord) []string {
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
