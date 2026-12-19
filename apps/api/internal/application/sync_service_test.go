package application_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/memory"
)

// overwriteStorage deliberately models S3 PUT semantics: writing an existing
// key replaces its bytes. The test blocks one payload to reproduce concurrent
// uploads that both observed an empty staging slot.
type overwriteStorage struct {
	mu             sync.Mutex
	objects        map[string][]byte
	writes         map[string]int
	blockedBytes   []byte
	blocked        chan struct{}
	releaseBlocked chan struct{}
}

func newOverwriteStorage(blockedBytes []byte) *overwriteStorage {
	return &overwriteStorage{
		objects:        make(map[string][]byte),
		writes:         make(map[string]int),
		blockedBytes:   append([]byte(nil), blockedBytes...),
		blocked:        make(chan struct{}, 1),
		releaseBlocked: make(chan struct{}),
	}
}

func (s *overwriteStorage) Put(ctx context.Context, key string, r io.Reader, _ int64, _ string) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	if bytes.Equal(data, s.blockedBytes) {
		s.blocked <- struct{}{}
		select {
		case <-s.releaseBlocked:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.objects[key] = append([]byte(nil), data...)
	s.writes[key]++
	return nil
}

func (s *overwriteStorage) Open(_ context.Context, key string) (io.ReadCloser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, exists := s.objects[key]
	if !exists {
		return nil, fmt.Errorf("object %q not found", key)
	}
	return io.NopCloser(bytes.NewReader(append([]byte(nil), data...))), nil
}

func (s *overwriteStorage) Delete(_ context.Context, key string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.objects, key)
	return nil
}

func (s *overwriteStorage) writeCount(key string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.writes[key]
}

func (s *overwriteStorage) objectCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.objects)
}

func imageChecksum(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func testLegacyStaging(t *testing.T, ctx context.Context, id uuid.UUID, expected domain.ExpectedHashes) (*memory.Repo, uuid.UUID) {
	t.Helper()
	repo, err := memory.NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	user, err := repo.FindByEmail(ctx, "recolector.demo@medellin.local")
	if err != nil {
		t.Fatal(err)
	}
	actorID := user.ID
	if _, err := repo.UpsertSyncStaging(ctx, domain.SyncStagingPayload{
		EstablecimientoID: id,
		Nombre:            "Captura de prueba",
		Responsable:       "Responsable de prueba",
		ComunaCodigo:      "90",
		Latitud:           6.2089,
		Longitud:          -75.4995,
		PrecisionGPS:      8,
		FechaCaptura:      time.Now().UTC(),
		Consentimiento: domain.ConsentPayload{
			Aceptado: true, VersionTerminos: "v1", HashContenido: imageChecksum([]byte("terms")),
			FechaAceptacion: time.Now().UTC(),
		},
		ExpectedFiles: expected,
	}, &actorID, false); err != nil {
		t.Fatal(err)
	}
	return repo, actorID
}

func TestUploadStagedFileManifestMismatchAllowsCorrectedRetry(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	establishmentID := uuid.New()

	correctPhoto := []byte{0xFF, 0xD8, 0xFF, 0xA1}
	wrongPhoto := []byte{0xFF, 0xD8, 0xFF, 0xB2}
	thumbnail := []byte{0xFF, 0xD8, 0xFF, 0xC3}
	signature := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}
	store := newOverwriteStorage(nil)
	repo, actorID := testLegacyStaging(t, ctx, establishmentID, domain.ExpectedHashes{
		FotografiaSHA256: imageChecksum(correctPhoto),
		MiniaturaSHA256:  imageChecksum(thumbnail),
		FirmaSHA256:      imageChecksum(signature),
	})
	service := application.NewSyncService(repo, store, 1024)
	if _, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
		imageChecksum(wrongPhoto), &actorID, domain.RoleRecolector, bytes.NewReader(wrongPhoto)); !errors.Is(err, domain.ErrChecksumMismatch) {
		t.Fatalf("wrong first upload should fail manifest validation, got %v", err)
	}
	staged, err := repo.GetSyncStaging(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	if len(staged.UploadedFiles) != 0 || store.objectCount() != 0 {
		t.Fatalf("manifest mismatch must not persist staging metadata or bytes: files=%v objects=%d", staged.UploadedFiles, store.objectCount())
	}

	photo, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
		imageChecksum(correctPhoto), &actorID, domain.RoleRecolector, bytes.NewReader(correctPhoto))
	if err != nil {
		t.Fatalf("corrected photo retry should be accepted: %v", err)
	}
	if _, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoMiniatura,
		imageChecksum(thumbnail), &actorID, domain.RoleRecolector, bytes.NewReader(thumbnail)); err != nil {
		t.Fatalf("thumbnail upload failed after recovery: %v", err)
	}
	if _, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoFirma,
		imageChecksum(signature), &actorID, domain.RoleRecolector, bytes.NewReader(signature)); err != nil {
		t.Fatalf("signature upload failed after recovery: %v", err)
	}
	_, idempotent, err := service.Commit(ctx, establishmentID, &actorID, domain.RoleRecolector)
	if err != nil {
		t.Fatalf("staging should commit after the corrected retry: %v", err)
	}
	if idempotent {
		t.Fatal("first successful recovery commit should not be marked idempotent")
	}
	accepted, err := store.Open(ctx, photo.StorageKey)
	if err != nil {
		t.Fatal(err)
	}
	defer accepted.Close()
	storedBytes, err := io.ReadAll(accepted)
	if err != nil || !bytes.Equal(storedBytes, correctPhoto) || imageChecksum(storedBytes) != photo.Checksum {
		t.Fatalf("corrected upload bytes must match its staged checksum: bytes=%x err=%v", storedBytes, err)
	}
	if store.writeCount(photo.StorageKey) != 1 || store.objectCount() != 3 {
		t.Fatalf("recovery should store only the three valid blobs once: writes=%d objects=%d", store.writeCount(photo.StorageKey), store.objectCount())
	}
}

func TestConcurrentManifestChangeCannotOverwriteAcceptedUpload(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	establishmentID := uuid.New()
	firstImage := []byte{0xFF, 0xD8, 0xFF, 0xA1}
	secondImage := []byte{0xFF, 0xD8, 0xFF, 0xB2}
	expected := domain.ExpectedHashes{
		FotografiaSHA256: imageChecksum(secondImage),
		MiniaturaSHA256:  imageChecksum([]byte{0xFF, 0xD8, 0xFF, 0xC3}),
		FirmaSHA256:      imageChecksum([]byte{0xFF, 0xD8, 0xFF, 0xD4}),
	}
	repo, actorID := testLegacyStaging(t, ctx, establishmentID, expected)
	store := newOverwriteStorage(secondImage)
	service := application.NewSyncService(repo, store, 1024)
	secondResult := make(chan error, 1)
	go func() {
		_, uploadErr := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
			imageChecksum(secondImage), &actorID, domain.RoleRecolector, bytes.NewReader(secondImage))
		secondResult <- uploadErr
	}()
	select {
	case <-store.blocked:
	case <-ctx.Done():
		t.Fatal("second upload did not reach storage")
	}

	updatedExpected := expected
	updatedExpected.FotografiaSHA256 = imageChecksum(firstImage)
	if _, err := repo.UpsertSyncStaging(ctx, domain.SyncStagingPayload{
		EstablecimientoID: establishmentID,
		Nombre:            "Captura de prueba",
		ExpectedFiles:     updatedExpected,
	}, &actorID, false); err != nil {
		t.Fatal(err)
	}
	first, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
		imageChecksum(firstImage), &actorID, domain.RoleRecolector, bytes.NewReader(firstImage))
	if err != nil {
		t.Fatalf("upload matching updated manifest failed: %v", err)
	}
	close(store.releaseBlocked)
	if err := <-secondResult; !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("concurrent upload losing the staging slot should conflict, got %v", err)
	}
	staged, err := repo.GetSyncStaging(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	accepted := staged.UploadedFiles[domain.TipoFotografia]
	stored, err := store.Open(ctx, accepted.StorageKey)
	if err != nil {
		t.Fatal(err)
	}
	defer stored.Close()
	storedBytes, err := io.ReadAll(stored)
	if err != nil || accepted.StorageKey != first.StorageKey || !bytes.Equal(storedBytes, firstImage) || imageChecksum(storedBytes) != accepted.Checksum {
		t.Fatalf("losing concurrent upload replaced accepted evidence: key=%q bytes=%x err=%v", accepted.StorageKey, storedBytes, err)
	}
	if store.writeCount(accepted.StorageKey) != 1 || store.objectCount() != 2 {
		t.Fatalf("concurrent blobs should use separate immutable keys: writes=%d objects=%d", store.writeCount(accepted.StorageKey), store.objectCount())
	}
}

func TestInventoryStagingValidatesStructuredACFieldsAndObservations(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	repo, err := memory.NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	user, err := repo.FindByEmail(ctx, "recolector.demo@medellin.local")
	if err != nil {
		t.Fatal(err)
	}
	store := newOverwriteStorage(nil)
	service := application.NewSyncService(repo, store, 1024)

	lat, lng, prec := 6.2089, -75.4995, 8.0
	now := time.Now().UTC()
	score := 2.5
	photoBytes := []byte{0xFF, 0xD8, 0xFF, 0xA1}
	basePayload := func() domain.SyncStagingPayload {
		return domain.SyncStagingPayload{
			EstablecimientoID: uuid.New(),
			Nombre:            "Punto AC de prueba",
			ResponsableNombre: "Contacto AC",
			ResponsableCargo:  "Coordinación",
			ResponsableCorreo: "contacto@ejemplo.com",
			FormalidadEstado:  "formalizado",
			RNTEstado:         "tiene_rnt",
			RNT:               "RNT-2026-001",
			ComunaCodigo:      "90",
			SectorCodigo:      domain.SectorSECCUL,
			Tipo:              "Atractivo",
			VersionFormula:    domain.PrioritizationFormulaV1,
			GPS: &domain.GPSCapture{
				Latitud: &lat, Longitud: &lng, PrecisionGPS: &prec,
				Metodo: "web_geolocation", FechaCaptura: now,
			},
			Priorizacion: &domain.PrioritizationScores{
				Pertinencia: &score, Accesibilidad: &score, Sostenibilidad: &score,
				CalidadSeguridad: &score, Logistica: &score, Articulacion: &score, Promocion: &score,
			},
			Fotografias: []domain.InventoryPhotoManifest{
				{ID: uuid.New(), Orden: 1, SHA256: imageChecksum(photoBytes), MimeType: "image/jpeg", Size: int64(len(photoBytes))},
			},
			OperacionDetalle: &domain.OperacionDetalle{
				ModalidadAtencion: "horario_fijo",
				Dias: []domain.DiaHorario{
					{Dia: "sabado", Activo: true, Turnos: []domain.TurnoHorario{{Inicio: "09:00", Fin: "17:00"}}},
				},
				ReservaPrevia: "no",
				TarifaTipo:    "con_costo",
			},
			ServiciosDetalle: &domain.ServiciosDetalle{
				Alimentacion: "ofrece", Banos: "ofrece", Parqueadero: "no_ofrece",
				Guianza: "sin_verificar", Transporte: "no_ofrece", Otros: "sin_verificar",
			},
			AccesibilidadDetalle: &domain.AccesibilidadDetalle{
				MovilidadReducida:  domain.AccesibilidadItem{Estado: "parcial"},
				Senalizacion:       domain.AccesibilidadItem{Estado: "si"},
				MaterialIngles:     domain.AccesibilidadItem{Estado: "si"},
				AtencionOralIngles: domain.AccesibilidadItem{Estado: "bajo_reserva"},
				GuianzaIngles:      domain.AccesibilidadItem{Estado: "no"},
			},
			AcuerdosAutorizacionDetalle: &domain.AcuerdosAutorizacionDetalle{
				DisposicionParticipar: "si",
				AutorizacionDatos:     domain.AutorizacionDetalle{Estado: "pendiente"},
				AutorizacionImagen:    domain.AutorizacionDetalle{Estado: "no_autorizada"},
			},
		}
	}

	if _, err := service.UpsertStaging(ctx, basePayload(), &user.ID, domain.RoleRecolector); err != nil {
		t.Fatalf("expected valid AC staging payload to succeed, got %v", err)
	}

	withoutScores := basePayload()
	withoutScores.Priorizacion = nil
	withoutScores.VersionFormula = ""
	res, err := service.UpsertStaging(ctx, withoutScores, &user.ID, domain.RoleRecolector)
	if err != nil || res.Priorizacion != nil {
		t.Fatalf("expected staging without prioritization to succeed with no result, got %v %v", res, err)
	}

	badOvernight := basePayload()
	badOvernight.OperacionDetalle.Dias[0].Turnos[0] = domain.TurnoHorario{Inicio: "20:00", Fin: "04:00"}
	if _, err := service.UpsertStaging(ctx, badOvernight, &user.ID, domain.RoleRecolector); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected overnight schedule rejected in UpsertStaging, got %v", err)
	}

	badRNT := basePayload()
	badRNT.RNTEstado = "no_aplica"
	badRNT.RNT = "12345"
	if _, err := service.UpsertStaging(ctx, badRNT, &user.ID, domain.RoleRecolector); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected non-empty RNT with no_aplica rejected, got %v", err)
	}

	badEmail := basePayload()
	badEmail.ResponsableCorreo = "sin-arroba"
	if _, err := service.UpsertStaging(ctx, badEmail, &user.ID, domain.RoleRecolector); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected invalid email rejected, got %v", err)
	}
}

func TestUpsertStagingIdempotentForCommittedLegacyEstablishment(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	repo, err := memory.NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	user, err := repo.FindByEmail(ctx, "recolector.demo@medellin.local")
	if err != nil {
		t.Fatal(err)
	}
	otherUserID := uuid.New()
	store := newOverwriteStorage(nil)
	service := application.NewSyncService(repo, store, 1024)

	img := []byte{0xFF, 0xD8, 0xFF, 0xA1}
	mini := []byte{0xFF, 0xD8, 0xFF, 0xB2}
	sig := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR")
	id := uuid.New()
	legacyPayload := domain.SyncStagingPayload{
		EstablecimientoID: id,
		Nombre:            "Comercio Legado Idempotente",
		Responsable:       "Dueño Histórico",
		ComunaCodigo:      "90",
		Latitud:           6.21,
		Longitud:          -75.50,
		PrecisionGPS:      8,
		FechaCaptura:      time.Now().UTC(),
		Consentimiento: domain.ConsentPayload{
			Aceptado:        true,
			VersionTerminos: "v1.0-provisional",
			HashContenido:   imageChecksum([]byte("terms")),
			FechaAceptacion: time.Now().UTC(),
		},
		ExpectedFiles: domain.ExpectedHashes{
			FotografiaSHA256: imageChecksum(img),
			MiniaturaSHA256:  imageChecksum(mini),
			FirmaSHA256:      imageChecksum(sig),
		},
	}

	if _, err := service.UpsertStaging(ctx, legacyPayload, &user.ID, domain.RoleRecolector); err != nil {
		t.Fatalf("initial legacy staging failed: %v", err)
	}
	for tipo, data := range map[string][]byte{
		domain.TipoFotografia: img,
		domain.TipoMiniatura:  mini,
		domain.TipoFirma:      sig,
	} {
		if _, err := service.UploadStagedFile(ctx, id, tipo, imageChecksum(data), &user.ID, domain.RoleRecolector, bytes.NewReader(data)); err != nil {
			t.Fatalf("upload %s failed: %v", tipo, err)
		}
	}
	committed, _, err := service.Commit(ctx, id, &user.ID, domain.RoleRecolector)
	if err != nil {
		t.Fatalf("legacy commit failed: %v", err)
	}

	retryResp, err := service.UpsertStaging(ctx, legacyPayload, &user.ID, domain.RoleRecolector)
	if err != nil {
		t.Fatalf("idempotent retry on committed legacy establishment should succeed, got %v", err)
	}
	if !retryResp.AlreadySynced || retryResp.Codigo != committed.Codigo {
		t.Fatalf("expected AlreadySynced=true codigo=%s, got %+v", committed.Codigo, retryResp)
	}

	if _, err := service.UpsertStaging(ctx, legacyPayload, &otherUserID, domain.RoleRecolector); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden when another recolector retries committed legacy staging, got %v", err)
	}
}
