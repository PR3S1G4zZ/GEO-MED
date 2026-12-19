//go:build integration

package postgres_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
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
	if err != nil || len(photos) != 2 || photos[0].ID != photoIDs[0] || photos[0].EsPrivado || !photos[1].EsPrivado {
		t.Fatalf("inventory commit should persist photo UUIDs in order with only the cover public: photos=%+v err=%v", photos, err)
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
	if updatedDetail.Ficha.OperacionDetalle != nil || updatedDetail.Ficha.FormalidadEstado != "" || updatedDetail.Priorizaciones[0].Observaciones != nil {
		t.Fatalf("PR3 record without structured AC fields must preserve NULL/empty values, got ficha=%+v prio=%+v", updatedDetail.Ficha, updatedDetail.Priorizaciones[0])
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

func TestPostgresFichaACStructuredRoundTripAndObservationOnlyPatch(t *testing.T) {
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
		VALUES ($1, $2, 'Autor PostGIS AC', 'test-only', 'recolector')
	`, actorID, actorID.String()+"@integration.test"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM sync_staging WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM establecimiento_fotografias WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM priorizaciones_establecimiento WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM encuestas_actor_privadas WHERE establecimiento_id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM establecimientos WHERE id = $1`, establishmentID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM usuarios WHERE id = $1`, actorID)
	})

	now := time.Now().UTC().Truncate(time.Microsecond)
	lat, lng, precision := 6.2089, -75.4995, 7.0
	score := 3.5
	obsPert := "Pertinencia inicial"
	photoID := uuid.New()
	sum := sha256.Sum256([]byte("ac image"))
	hash := hex.EncodeToString(sum[:])

	var signature bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 20, 20))
	for i := 3; i < 12; i++ {
		img.Set(i, i, color.Black)
	}
	if err := png.Encode(&signature, img); err != nil {
		t.Fatal(err)
	}
	no := false
	const privateDocument = "1000006"
	payload := domain.SyncStagingPayload{
		EncuestaActor:     &domain.ActorSurvey{TipoActor: "Guía de prueba", TipoDocumento: "PA", NumeroDocumento: privateDocument, Nombre: "Persona ficticia", Respuestas: []int{1, 2, 3, 4, 5, 5, 4, 4}, ValoracionGlobal: 4, Recomendacion: 3, AutorizaDatos: true, AutorizaImagen: &no, FirmaDataURL: "data:image/png;base64," + base64.StdEncoding.EncodeToString(signature.Bytes())},
		EstablecimientoID: establishmentID, Nombre: "Inventario AC PostGIS",
		Categoria:         strings.Repeat("Categoría extendida ", 11),
		ResponsableNombre: "Responsable Privado AC", ResponsableCargo: "Dirección",
		ResponsableTelefono: "3001112233", ResponsableCorreo: "resp@ac.test",
		FormalidadEstado: "formalizado", RNTEstado: "tiene_rnt", RNT: "RNT-AC-99",
		ComunaCodigo: "90", Latitud: lat, Longitud: lng, PrecisionGPS: precision, FechaCaptura: now,
		SectorCodigo: domain.SectorSECDEP, Ruta: "Santa Elena", Subruta: "Deporte", Tipo: "Escenario",
		GPS: &domain.GPSCapture{Latitud: &lat, Longitud: &lng, PrecisionGPS: &precision, Metodo: "web_geolocation", FechaCaptura: now},
		OperacionDetalle: &domain.OperacionDetalle{
			ModalidadAtencion: "horario_fijo",
			Dias:              []domain.DiaHorario{{Dia: "domingo", Activo: true, Turnos: []domain.TurnoHorario{{Inicio: "07:00", Fin: "15:00"}}}},
			ReservaPrevia:     "no",
			TarifaTipo:        "gratuito",
		},
		ServiciosDetalle: &domain.ServiciosDetalle{
			Alimentacion: "no_ofrece", Banos: "ofrece", Parqueadero: "ofrece",
			Guianza: "sin_verificar", Transporte: "no_ofrece", Otros: "sin_verificar",
		},
		AccesibilidadDetalle: &domain.AccesibilidadDetalle{
			MovilidadReducida:  domain.AccesibilidadItem{Estado: "si"},
			Senalizacion:       domain.AccesibilidadItem{Estado: "parcial"},
			MaterialIngles:     domain.AccesibilidadItem{Estado: "no"},
			AtencionOralIngles: domain.AccesibilidadItem{Estado: "por_verificar"},
			GuianzaIngles:      domain.AccesibilidadItem{Estado: "no"},
		},
		SeguridadDetalle: &domain.SeguridadDetalle{MedidasSeguridad: "Extintor y camilla"},
		SostenibilidadDetalle: &domain.SostenibilidadDetalle{
			ManejoAmbientalResiduos: "Reciclaje", RestriccionesAplica: "no_aplica",
		},
		AcuerdosAutorizacionDetalle: &domain.AcuerdosAutorizacionDetalle{
			DisposicionParticipar: "si",
			AutorizacionDatos:     domain.AutorizacionDetalle{Estado: "aceptada", Version: "v1.0-provisional", Fecha: now.Format(time.RFC3339)},
			AutorizacionImagen:    domain.AutorizacionDetalle{Estado: "pendiente"},
		},
		Priorizacion: &domain.PrioritizationScores{
			Pertinencia: &score, Accesibilidad: &score, Sostenibilidad: &score,
			CalidadSeguridad: &score, Logistica: &score, Articulacion: &score, Promocion: &score,
		},
		PriorizacionObservaciones: &domain.PrioritizationObservations{Pertinencia: &obsPert},
		VersionFormula:            domain.PrioritizationFormulaV1,
		Fotografias:               []domain.InventoryPhotoManifest{{ID: photoID, Orden: 1, SHA256: hash, MimeType: "image/jpeg", Size: 100}},
	}
	if _, err := repo.UpsertSyncStaging(ctx, payload, &actorID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RecordStagedFile(ctx, establishmentID, domain.StagedFileInfo{
		Tipo: domain.TipoFotoInventario, ID: &photoID, StorageKey: fmt.Sprintf("integration/%s/%s.jpg", establishmentID, photoID),
		MimeType: "image/jpeg", Tamano: 100, Checksum: hash, CreadoPor: &actorID,
	}, &actorID, false); err != nil {
		t.Fatal(err)
	}
	if _, _, err := repo.CommitStagedEstablishment(ctx, establishmentID, &actorID, false); err != nil {
		t.Fatal(err)
	}

	var doc string
	var mean float64
	var signatureStored []byte
	var includesInlineSignature bool
	if err := pool.QueryRow(ctx, `SELECT datos->>'numero_documento', promedio::double precision, firma_png, datos ? 'firma_data_url' FROM encuestas_actor_privadas WHERE establecimiento_id=$1`, establishmentID).Scan(&doc, &mean, &signatureStored, &includesInlineSignature); err != nil || doc != privateDocument || mean != 3.5 || !bytes.Equal(signatureStored, signature.Bytes()) || includesInlineSignature {
		t.Fatalf("encuesta privada no persistida correctamente: %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE establecimientos SET estado='inactivo' WHERE id=$1`, establishmentID); err != nil {
		t.Fatal(err)
	}
	ownList, _, err := repo.ListCollectorInventory(ctx, actorID, 100, 0)
	if err != nil {
		t.Fatal(err)
	}
	foundInactive := false
	for _, row := range ownList {
		if row.ID == establishmentID && row.Estado == "inactivo" {
			foundInactive = true
		}
	}
	otherList, _, err := repo.ListCollectorInventory(ctx, uuid.New(), 100, 0)
	if !foundInactive || len(otherList) != 0 || err != nil {
		t.Fatalf("private own-list ownership/state failed: %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE establecimientos SET estado='activo' WHERE id=$1`, establishmentID); err != nil {
		t.Fatal(err)
	}

	metadata, err := repo.ReadCommittedActorSurvey(ctx, establishmentID)
	if err != nil || metadata.NumeroDocumento != privateDocument || metadata.Promedio != 3.5 || !metadata.TieneFirma || metadata.FirmaDataURL != "" {
		t.Fatalf("private metadata view invalid: %v", err)
	}
	storedPNG, err := repo.ReadCommittedActorSignature(ctx, establishmentID)
	if err != nil || !bytes.Equal(storedPNG, signature.Bytes()) {
		t.Fatalf("private signature view invalid: %v", err)
	}

	detail, _, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	if match, err := repo.MatchesCommittedActorSurvey(ctx, establishmentID, payload.EncuestaActor); err != nil || !match {
		t.Fatalf("exact survey retry not recognized: %v", err)
	}
	changed := *payload.EncuestaActor
	changed.Recomendacion = 5
	if match, err := repo.MatchesCommittedActorSurvey(ctx, establishmentID, &changed); err != nil || match {
		t.Fatalf("different survey must not count as committed: %v", err)
	}
	if match, err := repo.MatchesCommittedActorSurvey(ctx, uuid.New(), payload.EncuestaActor); err != nil || match {
		t.Fatalf("missing survey must not count as committed: %v", err)
	}
	public, err := repo.GetPublicByID(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	if _, repeated, err := repo.CommitStagedEstablishment(ctx, establishmentID, &actorID, false); err != nil || !repeated {
		t.Fatalf("reintento no idempotente: %v", err)
	}
	for _, projection := range []any{detail, public} {
		encoded, err := json.Marshal(projection)
		if err != nil || bytes.Contains(encoded, []byte(privateDocument)) || bytes.Contains(encoded, []byte("firma_data_url")) {
			t.Fatalf("la ficha general no debe incluir evidencia de encuesta: %v", err)
		}
	}
	if detail.CreadoPor == nil || *detail.CreadoPor != actorID {
		t.Fatalf("expected original actor preserved, got %v", detail.CreadoPor)
	}
	if detail.Ficha == nil || detail.Ficha.ResponsableNombre != "Responsable Privado AC" ||
		detail.Ficha.OperacionDetalle == nil || detail.Ficha.ServiciosDetalle == nil ||
		detail.Ficha.AccesibilidadDetalle == nil || detail.Ficha.AcuerdosAutorizacionDetalle == nil {
		t.Fatalf("structured A fields did not round-trip: %+v", detail.Ficha)
	}
	if len(detail.Priorizaciones) != 1 || detail.Priorizaciones[0].Observaciones == nil ||
		detail.Priorizaciones[0].Observaciones.Pertinencia == nil || *detail.Priorizaciones[0].Observaciones.Pertinencia != obsPert {
		t.Fatalf("prioritization observations did not round-trip: %+v", detail.Priorizaciones)
	}

	// ListAdmin should also hydrate structured Ficha & Priorizaciones symmetrically.
	list, _, err := repo.ListAdmin(ctx, domain.EstablishmentFilter{Query: detail.Codigo})
	if err != nil || len(list) != 1 || list[0].Ficha == nil || list[0].Ficha.OperacionDetalle == nil || len(list[0].Priorizaciones) != 1 {
		t.Fatalf("ListAdmin did not return symmetric structured fields: len=%d err=%v", len(list), err)
	}

	// Observation-only PATCH appends new prioritization row & audit without modifying scores.
	obsProm := "Nueva observación de promoción"
	if _, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, domain.InventoryUpdate{
		PriorizacionObservaciones: &domain.PrioritizationObservations{Pertinencia: &obsPert, Promocion: &obsProm},
	}, actorID, false); err != nil {
		t.Fatal(err)
	}
	afterObs, _, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || len(afterObs.Priorizaciones) != 2 || afterObs.Priorizaciones[1].Observaciones == nil ||
		afterObs.Priorizaciones[1].Observaciones.Promocion == nil || *afterObs.Priorizaciones[1].Observaciones.Promocion != obsProm {
		t.Fatalf("observation-only PATCH failed: %+v err=%v", afterObs, err)
	}

	for idx, write := range []func(domain.PrioritizationScores) error{
		func(scores domain.PrioritizationScores) error {
			_, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, domain.InventoryUpdate{Prioritization: &scores}, actorID, false)
			return err
		},
		func(scores domain.PrioritizationScores) error {
			_, err := repo.UpdateEstablishment(ctx, establishmentID, domain.EstablishmentUpdate{Prioritization: &scores}, actorID)
			return err
		},
	} {
		scores := afterObs.Priorizaciones[1].PrioritizationScores
		newScore := float64(idx + 1)
		scores.Pertinencia = &newScore
		if err := write(scores); err != nil {
			t.Fatalf("score-only PATCH %d failed: %v", idx, err)
		}
		detail, _, err := repo.GetAdminByID(ctx, establishmentID)
		if err != nil || len(detail.Priorizaciones) != idx+3 {
			t.Fatalf("score-only PATCH %d: unexpected history: %+v, err=%v", idx, detail, err)
		}
		latest := detail.Priorizaciones[idx+2].Observaciones
		if latest == nil || latest.Promocion == nil || *latest.Promocion != obsProm {
			t.Fatalf("score-only PATCH %d dropped observations: %+v", idx, latest)
		}
	}

	// Clearing RNT with rnt_estado=no_aplica, clearing SeguridadDetalle, and clearing all PriorizacionObservaciones works cleanly.
	emptyStr := ""
	rntNoAplica := "no_aplica"
	if _, err := repo.UpdateInventoryEstablishment(ctx, establishmentID, domain.InventoryUpdate{
		RNTEstado:                 &rntNoAplica,
		RNT:                       &emptyStr,
		SeguridadDetalle:          &domain.SeguridadDetalle{},
		PriorizacionObservaciones: &domain.PrioritizationObservations{},
	}, actorID, false); err != nil {
		t.Fatalf("Postgres clear fields PATCH failed: %v", err)
	}
	afterPgClear, _, err := repo.GetAdminByID(ctx, establishmentID)
	if err != nil || afterPgClear.Ficha.RNT != "" || afterPgClear.Ficha.SeguridadDetalle != nil ||
		len(afterPgClear.Priorizaciones) != 5 || afterPgClear.Priorizaciones[4].Observaciones != nil {
		t.Fatalf("expected cleared fields persisted in PostGIS, got %+v err=%v", afterPgClear, err)
	}
}

func TestPostgresInventoryClosureIsPrivateAndAtomic(t *testing.T) {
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
	actor, id, photo := uuid.New(), uuid.New(), uuid.New()
	_, err = pool.Exec(ctx, `
		INSERT INTO usuarios(id,email,nombre,password_hash,rol_codigo)
		VALUES ($1,$2,'Recolector ficticio','test-only','recolector')
	`, actor, actor.String()+"@integration.test")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cCtx, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		for _, table := range []string{"cierres_inventario_privados", "establecimiento_fotografias", "priorizaciones_establecimiento", "sync_staging", "trabajos_sincronizacion", "auditoria"} {
			_, _ = pool.Exec(cCtx, "DELETE FROM "+table+" WHERE establecimiento_id=$1", id)
		}
		_, _ = pool.Exec(cCtx, "DELETE FROM establecimientos WHERE id=$1", id)
		_, _ = pool.Exec(cCtx, "DELETE FROM usuarios WHERE id=$1", actor)
	}()

	var signature bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 20, 20))
	for i := 3; i < 12; i++ {
		img.Set(i, i, color.Black)
	}
	if err := png.Encode(&signature, img); err != nil {
		t.Fatal(err)
	}
	closure := domain.InventoryClosure{AutorizaDatos: true, AutorizaImagen: true, VersionTerminos: domain.TestInventoryClosureVersion,
		FirmaDataURL: "data:image/png;base64," + base64.StdEncoding.EncodeToString(signature.Bytes())}
	h := sha256.Sum256([]byte("synthetic photo"))
	hash := hex.EncodeToString(h[:])
	now := time.Now().UTC().Truncate(time.Microsecond)
	lat, lng, precision, score := 6.2089, -75.4995, 7.0, 4.0
	p := domain.SyncStagingPayload{
		EstablecimientoID: id, Nombre: "Ficha ficticia para cierre", ComunaCodigo: "90", SectorCodigo: domain.SectorSECCUL, Tipo: "Atractivo",
		CierreAutorizaciones: &closure,
		GPS:                  &domain.GPSCapture{Latitud: &lat, Longitud: &lng, PrecisionGPS: &precision, Metodo: "web_geolocation", FechaCaptura: now},
		Priorizacion: &domain.PrioritizationScores{Pertinencia: &score, Accesibilidad: &score, Sostenibilidad: &score,
			CalidadSeguridad: &score, Logistica: &score, Articulacion: &score, Promocion: &score},
		VersionFormula: domain.PrioritizationFormulaV1,
		Fotografias:    []domain.InventoryPhotoManifest{{ID: photo, Orden: 1, SHA256: hash, MimeType: "image/jpeg", Size: 100}},
	}
	if _, err := repo.UpsertSyncStaging(ctx, p, &actor, false); err != nil {
		t.Fatal(err)
	}
	if _, _, err := repo.CommitStagedEstablishment(ctx, id, &actor, false); !errors.Is(err, domain.ErrIncompleteUpload) {
		t.Fatalf("must not commit without its photo: %v", err)
	}
	if found, err := repo.HasCommittedInventorySignature(ctx, id); found || err != nil {
		t.Fatalf("signature persisted before committing all files: %v", err)
	}
	changed := p
	changed.CierreAutorizaciones = nil
	if _, err := repo.UpsertSyncStaging(ctx, changed, &actor, false); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("cannot replace staged closing evidence: %v", err)
	}
	if _, err := repo.RecordStagedFile(ctx, id, domain.StagedFileInfo{
		Tipo: domain.TipoFotoInventario, ID: &photo, StorageKey: "integration/closure/" + photo.String() + ".jpg",
		MimeType: "image/jpeg", Tamano: 100, Checksum: hash, CreadoPor: &actor,
	}, &actor, false); err != nil {
		t.Fatal(err)
	}
	est, repeat, err := repo.CommitStagedEstablishment(ctx, id, &actor, false)
	if err != nil || repeat || est.Prioritization == nil || est.Prioritization.PuntajeTotal != 80 {
		t.Fatalf("inventory did not commit with prioritization: %v", err)
	}
	if saved, err := repo.ReadCommittedInventorySignature(ctx, id); err != nil || !bytes.Equal(saved, signature.Bytes()) {
		t.Fatalf("signature did not round-trip: %v", err)
	}
	if match, err := repo.MatchesCommittedInventoryClosure(ctx, id, &closure); err != nil || !match {
		t.Fatalf("exact closure not recognized: %v", err)
	}
	if _, repeat, err := repo.CommitStagedEstablishment(ctx, id, &actor, false); err != nil || !repeat {
		t.Fatalf("commit did not remain idempotent: %v", err)
	}
	if old, err := repo.ReadCommittedActorSurvey(ctx, id); !errors.Is(err, domain.ErrNotFound) || old != nil {
		t.Fatalf("the new record must not become an Annex B survey: %v", err)
	}
}
