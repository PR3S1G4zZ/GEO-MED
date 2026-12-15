//go:build integration

package postgres_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/postgres"
)

func TestPostgresConcurrentConsecutiveAndSpatialQueries(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("TEST_DATABASE_URL debe configurarse para pruebas de integración PostGIS")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	repo := postgres.NewRepository(pool)
	if err := repo.Ping(ctx); err != nil {
		t.Fatalf("db ping failed: %v", err)
	}

	// Verify official territorial seeds
	comunas, barrios, err := repo.GetCatalog(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(comunas) != 21 || len(barrios) != 249 {
		t.Fatalf("unexpected catalog seed counts: comunas=%d barrios=%d", len(comunas), len(barrios))
	}

	sum := sha256.Sum256([]byte("sample"))
	hash := hex.EncodeToString(sum[:])

	// Concurrent transactional code allocation test against real PostgreSQL
	const workers = 5
	var wg sync.WaitGroup
	codes := make(chan string, workers)
	createdIDs := make([]uuid.UUID, workers)
	for i := 0; i < workers; i++ {
		id := uuid.New()
		createdIDs[i] = id
		wg.Add(1)
		go func(idx int, estID uuid.UUID) {
			defer wg.Done()
			payload := domain.SyncStagingPayload{
				EstablecimientoID: estID,
				Nombre:            fmt.Sprintf("Comercio PostGIS %d", idx),
				Responsable:       "Responsable PostGIS",
				ComunaCodigo:      "90",
				BarrioCodigo:      nil,
				Latitud:           6.2089,
				Longitud:          -75.4995,
				PrecisionGPS:      8.0,
				FechaCaptura:      time.Now().UTC(),
				Consentimiento: domain.ConsentPayload{
					Aceptado:        true,
					VersionTerminos: "v1.0-provisional",
					HashContenido:   hash,
					FechaAceptacion: time.Now().UTC(),
				},
				ExpectedFiles: domain.ExpectedHashes{
					FotografiaSHA256: hash,
					MiniaturaSHA256:  hash,
					FirmaSHA256:      hash,
				},
			}
			if _, err := repo.UpsertSyncStaging(ctx, payload, nil, false); err != nil {
				t.Errorf("staging %d failed: %v", idx, err)
				return
			}
			for _, tipo := range []string{domain.TipoFotografia, domain.TipoMiniatura, domain.TipoFirma} {
				if _, err := repo.RecordStagedFile(ctx, estID, domain.StagedFileInfo{
					Tipo:       tipo,
					StorageKey: fmt.Sprintf("test/%s/%s.jpg", estID, tipo),
					MimeType:   "image/jpeg",
					Tamano:     100,
					Checksum:   hash,
				}, nil, false); err != nil {
					t.Errorf("file %s failed: %v", tipo, err)
					return
				}
			}
			est, _, err := repo.CommitStagedEstablishment(ctx, estID, nil, false)
			if err != nil {
				t.Errorf("commit %d failed: %v", idx, err)
				return
			}
			codes <- est.Codigo
		}(i, id)
	}
	wg.Wait()
	close(codes)

	seen := make(map[string]bool)
	for c := range codes {
		if seen[c] {
			t.Fatalf("duplicate code from postgres: %s", c)
		}
		seen[c] = true
	}
	if len(seen) != workers {
		t.Fatalf("expected %d distinct codes, got %d", workers, len(seen))
	}

	// Verify bbox spatial query finds Santa Elena point
	bbox := [4]float64{-75.55, 6.18, -75.45, 6.24}
	items, _, err := repo.ListPublic(ctx, domain.EstablishmentFilter{BBox: &bbox})
	if err != nil {
		t.Fatalf("spatial ListPublic failed: %v", err)
	}
	if len(items) < workers {
		t.Fatalf("expected >= %d items in Santa Elena bbox, got %d", workers, len(items))
	}

	// Cleanup test records
	for _, id := range createdIDs {
		_, _ = pool.Exec(ctx, `DELETE FROM establecimientos WHERE id = $1`, id)
	}
}

func TestPostgresInventoryCommitEditAndPrivatePhotoTransactions(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("TEST_DATABASE_URL debe configurarse para pruebas de integración PostGIS")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	repo := postgres.NewRepository(pool)
	actorID := uuid.New()
	establishmentID := uuid.New()
	if _, err := pool.Exec(ctx, `
		INSERT INTO usuarios (id, email, nombre, password_hash, rol_codigo)
		VALUES ($1, $2, 'Recolector de integración', 'test-only', 'recolector')
	`, actorID, actorID.String()+"@integration.test"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM sync_staging WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM establecimiento_fotografias WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM priorizaciones_establecimiento WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM establecimientos WHERE id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM usuarios WHERE id = $1`, actorID)
	})

	now := time.Now().UTC().Truncate(time.Microsecond)
	lat, lng, precision := 6.2089, -75.4995, 8.0
	score := 2.5
	scores := domain.PrioritizationScores{
		Pertinencia: &score, Accesibilidad: &score, Sostenibilidad: &score,
		CalidadSeguridad: &score, Logistica: &score, Articulacion: &score, Promocion: &score,
	}
	photoIDs := []uuid.UUID{uuid.New(), uuid.New()}
	sum := sha256.Sum256([]byte("private inventory image"))
	hash := hex.EncodeToString(sum[:])
	manifest := []domain.InventoryPhotoManifest{
		{ID: photoIDs[0], Orden: 1, SHA256: hash, MimeType: "image/jpeg", Size: 100},
		{ID: photoIDs[1], Orden: 2, SHA256: hash, MimeType: "image/jpeg", Size: 100},
	}
	payload := domain.SyncStagingPayload{
		EstablecimientoID: establishmentID, Nombre: "Inventario PostGIS", ComunaCodigo: "90",
		Latitud: lat, Longitud: lng, PrecisionGPS: precision, FechaCaptura: now,
		SectorCodigo: domain.SectorSECCUL, Priorizacion: &scores, VersionFormula: domain.PrioritizationFormulaV1,
		Tipo: "Atractivo", GPS: &domain.GPSCapture{
			Latitud: &lat, Longitud: &lng, PrecisionGPS: &precision, Metodo: "web_geolocation", FechaCaptura: now,
		}, Fotografias: manifest,
	}
	if _, err := repo.UpsertSyncStaging(ctx, payload, &actorID, false); err != nil {
		t.Fatal(err)
	}
	for _, item := range manifest {
		photoID := item.ID
		if _, err := repo.RecordStagedFile(ctx, establishmentID, domain.StagedFileInfo{
			Tipo: domain.TipoFotoInventario, ID: &photoID,
			StorageKey: fmt.Sprintf("integration/%s/%s.jpg", establishmentID, photoID),
			MimeType:   "image/jpeg", Tamano: 100, Checksum: hash, CreadoPor: &actorID,
		}, &actorID, false); err != nil {
			t.Fatal(err)
		}
	}
	created, idempotent, err := repo.CommitStagedEstablishment(ctx, establishmentID, &actorID, false)
	if err != nil {
		t.Fatal(err)
	}
	if idempotent || !strings.HasPrefix(created.Codigo, domain.SectorSECCUL+"-") {
		t.Fatalf("inventory commit should assign a sector code once, code=%q idempotent=%v", created.Codigo, idempotent)
	}
	photos, err := repo.ListInventoryPhotos(ctx, establishmentID)
	if err != nil || len(photos) != 2 || photos[0].ID != photoIDs[0] || !photos[0].EsPrivado {
		t.Fatalf("inventory commit should persist private photo UUIDs in order: photos=%+v err=%v", photos, err)
	}
	createdDetail, _, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || createdDetail.CreadoPor == nil || *createdDetail.CreadoPor != actorID || createdDetail.CreadoPorNombre != "Recolector de integración" {
		t.Fatalf("admin detail should include immutable original author: detail=%+v err=%v", createdDetail, err)
	}

	newScore := 2.75
	updatedScores := domain.PrioritizationScores{
		Pertinencia: &newScore, Accesibilidad: &newScore, Sostenibilidad: &newScore,
		CalidadSeguridad: &newScore, Logistica: &newScore, Articulacion: &newScore, Promocion: &newScore,
	}
	updatedName := "Inventario PostGIS editado"
	patch := domain.InventoryUpdate{Nombre: &updatedName, Prioritization: &updatedScores, VersionFormula: domain.PrioritizationFormulaV1}
	if _, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, patch, actorID, false); err != nil {
		t.Fatal(err)
	}
	differentRoute := "otra ruta"
	if _, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, domain.InventoryUpdate{Ruta: &differentRoute}, actorID, false); !errors.Is(err, domain.ErrImmutableClass) {
		t.Fatalf("numbered route changes should be rejected, got %v", err)
	}
	updatedDetail, auditBeforeRetry, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || len(updatedDetail.Priorizaciones) != 2 {
		t.Fatalf("editing scores should append one attributable history row: history=%d err=%v", len(updatedDetail.Priorizaciones), err)
	}
	if _, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, patch, actorID, false); err != nil {
		t.Fatal(err)
	}
	_, auditAfterRetry, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || len(auditAfterRetry) != len(auditBeforeRetry) {
		t.Fatalf("identical PATCH retry should not duplicate audit rows: before=%d after=%d err=%v", len(auditBeforeRetry), len(auditAfterRetry), err)
	}

	replacementID := uuid.New()
	replaced, err := repo.SaveInventoryPhoto(ctx, establishmentID, domain.InventoryPhoto{
		ID: replacementID, EstablecimientoID: establishmentID,
		StorageKey: fmt.Sprintf("integration/%s/%s.jpg", establishmentID, replacementID),
		MimeType:   "image/jpeg", Size: 100, SHA256: hash, EsPrivado: true,
	}, &photoIDs[0], actorID, false)
	if err != nil || replaced.Orden != 1 {
		t.Fatalf("photo replacement should retain its slot atomically: photo=%+v err=%v", replaced, err)
	}
	wantedOrder := []uuid.UUID{photoIDs[1], replacementID}
	if _, err := repo.ReorderInventoryPhotos(ctx, establishmentID, wantedOrder, actorID, false); err != nil {
		t.Fatal(err)
	}
	_, auditBeforeOrderRetry, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ReorderInventoryPhotos(ctx, establishmentID, wantedOrder, actorID, false); err != nil {
		t.Fatal(err)
	}
	_, auditAfterOrderRetry, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || len(auditAfterOrderRetry) != len(auditBeforeOrderRetry) {
		t.Fatalf("identical photo order retry should not duplicate audit rows: before=%d after=%d err=%v", len(auditBeforeOrderRetry), len(auditAfterOrderRetry), err)
	}
	if err := repo.DeleteInventoryPhoto(ctx, establishmentID, photoIDs[1], actorID, false); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteInventoryPhoto(ctx, establishmentID, photoIDs[1], actorID, false); err != nil {
		t.Fatalf("repeated photo deletion should be idempotent: %v", err)
	}
	if err := repo.DeleteInventoryPhoto(ctx, establishmentID, replacementID, actorID, false); !errors.Is(err, domain.ErrLastPhoto) {
		t.Fatalf("the final active photo should not be deletable, got %v", err)
	}
}
