//go:build integration

package postgres_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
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
