package http_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/config"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/arcgis"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
	httptransport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
	"golang.org/x/crypto/bcrypt"
)

// memoryRepo simulates transactional PostgreSQL behavior (sequence 1001..9999,
// advisory locks, audit log, staging, and file permissions) for unit/HTTP tests.
type memoryRepo struct {
	mu           sync.Mutex
	nextCode     int
	comunas      []domain.ComunaCorregimiento
	barrios      []domain.Barrio
	users        map[string]*domain.User
	estByID      map[uuid.UUID]*domain.Establecimiento
	consents     map[uuid.UUID]*domain.Consentimiento
	files        map[uuid.UUID]*domain.Archivo
	staging      map[uuid.UUID]*domain.SyncStagingRecord
	audits       map[uuid.UUID][]domain.AuditEntry
	syncJobs     map[uuid.UUID]*domain.SyncJob
}

func newMemoryRepo(t *testing.T, startNextCode int) *memoryRepo {
	t.Helper()
	comunas, barrios, err := domain.OfficialMedellinCatalog()
	if err != nil {
		t.Fatal(err)
	}
	recHash, _ := bcrypt.GenerateFromPassword([]byte("Recolector2026!"), bcrypt.MinCost)
	admHash, _ := bcrypt.GenerateFromPassword([]byte("AdminGeo2026!"), bcrypt.MinCost)
	recID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	admID := uuid.MustParse("00000000-0000-4000-8000-000000000002")

	return &memoryRepo{
		nextCode: startNextCode,
		comunas:  comunas,
		barrios:  barrios,
		users: map[string]*domain.User{
			"recolector@medellin.local": {
				ID: recID, Email: "recolector@medellin.local", Nombre: "Recolector Test",
				PasswordHash: string(recHash), Rol: domain.RoleRecolector, Activo: true,
			},
			"admin@medellin.local": {
				ID: admID, Email: "admin@medellin.local", Nombre: "Admin Test",
				PasswordHash: string(admHash), Rol: domain.RoleAdministrador, Activo: true,
			},
		},
		estByID:  make(map[uuid.UUID]*domain.Establecimiento),
		consents: make(map[uuid.UUID]*domain.Consentimiento),
		files:    make(map[uuid.UUID]*domain.Archivo),
		staging:  make(map[uuid.UUID]*domain.SyncStagingRecord),
		audits:   make(map[uuid.UUID][]domain.AuditEntry),
		syncJobs: make(map[uuid.UUID]*domain.SyncJob),
	}
}

func (m *memoryRepo) Ping(context.Context) error { return nil }

func (m *memoryRepo) GetCatalog(context.Context) ([]domain.ComunaCorregimiento, []domain.Barrio, error) {
	return m.comunas, m.barrios, nil
}

func (m *memoryRepo) ValidateTerritory(_ context.Context, comunaCodigo string, barrioCodigo *string) error {
	return domain.ValidateTerritoryAgainstCatalog(m.comunas, m.barrios, comunaCodigo, barrioCodigo)
}

func (m *memoryRepo) FindByEmail(_ context.Context, email string) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[strings.ToLower(email)]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return u, nil
}

func (m *memoryRepo) FindByID(_ context.Context, id uuid.UUID) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, u := range m.users {
		if u.ID == id {
			return u, nil
		}
	}
	return nil, domain.ErrNotFound
}

func (m *memoryRepo) ListPublic(_ context.Context, filter domain.EstablishmentFilter) ([]domain.Establecimiento, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.Establecimiento
	for _, e := range m.estByID {
		if e.Estado != domain.EstadoActivo {
			continue
		}
		if filter.ComunaCodigo != "" && e.ComunaCodigo != filter.ComunaCodigo {
			continue
		}
		out = append(out, *e)
	}
	return out, len(out), nil
}

func (m *memoryRepo) GetPublicByID(_ context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.Estado != domain.EstadoActivo {
		return nil, domain.ErrNotFound
	}
	copyEst := *e
	copyEst.Responsable = ""
	return &copyEst, nil
}

func (m *memoryRepo) GetByID(_ context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	copyEst := *e
	return &copyEst, nil
}

func (m *memoryRepo) UpsertSyncStaging(_ context.Context, payload domain.SyncStagingPayload, actorID *uuid.UUID) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, exists := m.staging[payload.EstablecimientoID]
	if !exists {
		rec = &domain.SyncStagingRecord{
			EstablecimientoID: payload.EstablecimientoID,
			UploadedFiles:     make(map[string]domain.StagedFileInfo),
			CreadoPor:         actorID,
		}
		m.staging[payload.EstablecimientoID] = rec
	}
	rec.Payload = payload
	return rec, nil
}

func (m *memoryRepo) RecordStagedFile(_ context.Context, id uuid.UUID, info domain.StagedFileInfo) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.staging[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	rec.UploadedFiles[info.Tipo] = info
	return rec, nil
}

func (m *memoryRepo) CommitStagedEstablishment(_ context.Context, id uuid.UUID, actorID *uuid.UUID) (*domain.Establecimiento, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if existing, ok := m.estByID[id]; ok {
		copyEst := *existing
		return &copyEst, true, nil
	}
	rec, ok := m.staging[id]
	if !ok {
		return nil, false, domain.ErrNotFound
	}
	foto, okF := rec.UploadedFiles[domain.TipoFotografia]
	mini, okM := rec.UploadedFiles[domain.TipoMiniatura]
	firma, okS := rec.UploadedFiles[domain.TipoFirma]
	if !okF || !okM || !okS {
		return nil, false, domain.ErrIncompleteUpload
	}
	if m.nextCode > domain.MaxCodigoForm {
		return nil, false, domain.ErrCodeRangeExhausted
	}
	code := fmt.Sprintf("%04d", m.nextCode)
	m.nextCode++

	var comunaNom string
	for _, c := range m.comunas {
		if c.Codigo == rec.Payload.ComunaCodigo {
			comunaNom = c.Nombre
			break
		}
	}
	var barrioNom *string
	if rec.Payload.BarrioCodigo != nil {
		for _, b := range m.barrios {
			if b.Codigo == *rec.Payload.BarrioCodigo {
				n := b.Nombre
				barrioNom = &n
				break
			}
		}
	}

	addFile := func(info domain.StagedFileInfo, priv bool) uuid.UUID {
		fid := uuid.New()
		m.files[fid] = &domain.Archivo{
			ID: fid, EstablecimientoID: id, Tipo: info.Tipo,
			StorageKey: info.StorageKey, MimeType: info.MimeType,
			Tamano: info.Tamano, Checksum: info.Checksum, EsPrivado: priv,
		}
		return fid
	}
	fotoID := addFile(foto, false)
	miniID := addFile(mini, false)
	firmaID := addFile(firma, true)

	now := time.Now().UTC()
	est := &domain.Establecimiento{
		ID: id, Codigo: code, Nombre: rec.Payload.Nombre, Responsable: rec.Payload.Responsable,
		ComunaCodigo: rec.Payload.ComunaCodigo, ComunaNombre: comunaNom,
		BarrioCodigo: rec.Payload.BarrioCodigo, BarrioNombre: barrioNom,
		Longitud: rec.Payload.Longitud, Latitud: rec.Payload.Latitud, PrecisionGPS: rec.Payload.PrecisionGPS,
		FechaCaptura: rec.Payload.FechaCaptura, FechaSincronizacion: now, ActualizadoEn: now,
		CreadoPor: actorID, Estado: domain.EstadoActivo,
		FotografiaArchivoID: &fotoID, MiniaturaArchivoID: &miniID, FirmaArchivoID: &firmaID,
	}
	m.estByID[id] = est
	m.consents[id] = &domain.Consentimiento{
		ID: uuid.New(), EstablecimientoID: id, NombreFirmante: rec.Payload.Responsable,
		Aceptado: true, VersionTerminos: rec.Payload.Consentimiento.VersionTerminos,
		HashContenido: rec.Payload.Consentimiento.HashContenido, FirmaArchivoID: firmaID,
		FechaAceptacion: rec.Payload.Consentimiento.FechaAceptacion,
	}
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: actorID, Accion: "CREACION_SINCRONIZACION", CreadoEn: now,
	})
	jobID := uuid.New()
	m.syncJobs[jobID] = &domain.SyncJob{
		ID: jobID, EstablecimientoID: id, EstablecimientoCod: code, EstablecimientoNom: est.Nombre,
		Destino: "arcgis_online", Estado: "pendiente", CreadoEn: now, ActualizadoEn: now,
	}
	delete(m.staging, id)
	copyEst := *est
	return &copyEst, false, nil
}

func (m *memoryRepo) GetFileByID(_ context.Context, archivoID uuid.UUID) (*domain.Archivo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, ok := m.files[archivoID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return f, nil
}

func (m *memoryRepo) ListAdmin(_ context.Context, _ domain.EstablishmentFilter) ([]domain.AdminEstablecimiento, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.AdminEstablecimiento
	for _, e := range m.estByID {
		pub := application.ToPublicProjection(*e)
		out = append(out, domain.AdminEstablecimiento{
			PublicEstablecimiento: pub,
			Responsable:           e.Responsable,
			Consentimiento:        m.consents[e.ID],
			ActualizadoEn:         e.ActualizadoEn,
		})
	}
	return out, len(out), nil
}

func (m *memoryRepo) GetAdminByID(_ context.Context, id uuid.UUID) (*domain.AdminEstablecimiento, []domain.AuditEntry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, nil, domain.ErrNotFound
	}
	pub := application.ToPublicProjection(*e)
	return &domain.AdminEstablecimiento{
		PublicEstablecimiento: pub,
		Responsable:           e.Responsable,
		Consentimiento:        m.consents[e.ID],
		ActualizadoEn:         e.ActualizadoEn,
	}, m.audits[id], nil
}

func (m *memoryRepo) UpdateEstablishment(_ context.Context, id uuid.UUID, patch domain.EstablishmentUpdate, actorID uuid.UUID) (*domain.AdminEstablecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	if patch.Nombre != nil {
		e.Nombre = *patch.Nombre
	}
	if patch.Estado != nil {
		e.Estado = *patch.Estado
	}
	e.ActualizadoEn = time.Now().UTC()
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: &actorID, Accion: "ACTUALIZACION_ADMIN", CreadoEn: e.ActualizadoEn,
	})
	pub := application.ToPublicProjection(*e)
	return &domain.AdminEstablecimiento{
		PublicEstablecimiento: pub, Responsable: e.Responsable, Consentimiento: m.consents[id], ActualizadoEn: e.ActualizadoEn,
	}, nil
}

func (m *memoryRepo) GetAdminMetrics(context.Context) (domain.AdminMetrics, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var met domain.AdminMetrics
	for _, e := range m.estByID {
		if e.Estado == domain.EstadoActivo {
			met.TotalActivos++
		} else {
			met.TotalInactivos++
		}
	}
	met.PendientesArcGIS = len(m.syncJobs)
	return met, nil
}

func (m *memoryRepo) ListSyncJobs(context.Context, int) ([]domain.SyncJob, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SyncJob
	for _, j := range m.syncJobs {
		out = append(out, *j)
	}
	return out, nil
}

func (m *memoryRepo) RetrySyncJob(_ context.Context, jobID uuid.UUID) (*domain.SyncJob, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.syncJobs[jobID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	j.Intentos++
	j.Estado = "pendiente"
	return j, nil
}

func setupTestServer(t *testing.T, startCode int) (http.Handler, *memoryRepo) {
	t.Helper()
	repo := newMemoryRepo(t, startCode)
	store, err := storage.NewLocalStorage(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{
		JWTSecret:          "test-jwt-secret-32-chars-minimum-123",
		FileSigningSecret:  "test-file-secret-32-chars-minimum-12",
		JWTTTLHours:        2,
		MaxUploadBytes:     5 * 1024 * 1024,
		CORSAllowedOrigins: []string{"http://localhost:5173"},
	}
	auth := application.NewAuthService(repo, cfg.JWTSecret, cfg.FileSigningSecret, 2)
	syncSvc := application.NewSyncService(repo, store, cfg.MaxUploadBytes)
	estSvc := application.NewEstablishmentService(repo, auth)
	adminSvc := application.NewAdminService(repo, arcgis.NewExporter())

	router := httptransport.NewRouter(httptransport.RouterDeps{
		Config: cfg, Repo: repo, Storage: store, Auth: auth, Sync: syncSvc, Establishments: estSvc, Admin: adminSvc,
	})
	return router, repo
}

func loginAs(t *testing.T, h http.Handler, email, password string) string {
	t.Helper()
	body, _ := json.Marshal(map[string]string{"email": email, "password": password})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("login failed (%d): %s", rec.Code, rec.Body.String())
	}
	var parsed struct{ Token string `json:"token"` }
	_ = json.Unmarshal(rec.Body.Bytes(), &parsed)
	return parsed.Token
}

func shaHex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func syncOneFull(t *testing.T, h http.Handler, token string, id uuid.UUID, nombre string) (*http.Response, []byte) {
	t.Helper()
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	png := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00}
	stagingBody, _ := json.Marshal(map[string]any{
		"nombre":        nombre,
		"responsable":   "Persona Privada",
		"comuna_codigo": "90",
		"barrio_codigo": nil,
		"latitud":       6.2089,
		"longitud":      -75.4995,
		"precision_gps": 8.0,
		"fecha_captura": time.Now().UTC().Format(time.RFC3339),
		"consentimiento": map[string]any{
			"aceptado":         true,
			"version_terminos": "v1.0-provisional",
			"hash_contenido":   "hash-ok",
			"fecha_aceptacion": time.Now().UTC().Format(time.RFC3339),
		},
		"expected_files": map[string]string{
			"fotografia_sha256": shaHex(jpeg),
			"miniatura_sha256":  shaHex(jpeg),
			"firma_sha256":      shaHex(png),
		},
	})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/staging", bytes.NewReader(stagingBody))
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("staging failed (%d): %s", rec.Code, rec.Body.String())
	}

	for _, f := range []struct {
		tipo string
		data []byte
	}{
		{"fotografia", jpeg},
		{"miniatura", jpeg},
		{"firma", png},
	} {
		var buf bytes.Buffer
		w := multipart.NewWriter(&buf)
		fw, _ := w.CreateFormFile("file", f.tipo+".jpg")
		_, _ = fw.Write(f.data)
		_ = w.Close()

		fReq := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/files/"+f.tipo, &buf)
		fReq.Header.Set("Authorization", "Bearer "+token)
		fReq.Header.Set("Content-Type", w.FormDataContentType())
		fReq.Header.Set("X-File-SHA256", shaHex(f.data))
		fRec := httptest.NewRecorder()
		h.ServeHTTP(fRec, fReq)
		if fRec.Code != http.StatusOK {
			t.Fatalf("file upload %s failed (%d): %s", f.tipo, fRec.Code, fRec.Body.String())
		}
	}

	cReq := httptest.NewRequest(http.MethodPost, "/api/v1/sync/establishments/"+id.String()+"/commit", nil)
	cReq.Header.Set("Authorization", "Bearer "+token)
	cRec := httptest.NewRecorder()
	h.ServeHTTP(cRec, cReq)
	return cRec.Result(), cRec.Body.Bytes()
}

func TestEndToEndIdempotencyPrivacyRBACAndExports(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector@medellin.local", "Recolector2026!")
	admToken := loginAs(t, h, "admin@medellin.local", "AdminGeo2026!")

	id := uuid.New()
	res, raw := syncOneFull(t, h, recToken, id, "Tienda Santa Elena")
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d: %s", res.StatusCode, string(raw))
	}

	// Retry commit -> 200 idempotent, same code 1001, no duplicate
	cReq2 := httptest.NewRequest(http.MethodPost, "/api/v1/sync/establishments/"+id.String()+"/commit", nil)
	cReq2.Header.Set("Authorization", "Bearer "+recToken)
	cRec2 := httptest.NewRecorder()
	h.ServeHTTP(cRec2, cReq2)
	if cRec2.Code != http.StatusOK || !strings.Contains(cRec2.Body.String(), `"1001"`) || !strings.Contains(cRec2.Body.String(), `"idempotent":true`) {
		t.Fatalf("expected idempotent 200 with code 1001, got %d: %s", cRec2.Code, cRec2.Body.String())
	}

	// Public endpoint must NOT expose responsable or firma
	pubReq := httptest.NewRequest(http.MethodGet, "/api/v1/establishments", nil)
	pubRec := httptest.NewRecorder()
	h.ServeHTTP(pubRec, pubReq)
	if strings.Contains(pubRec.Body.String(), "Persona Privada") {
		t.Fatalf("public list leaked responsable PII!")
	}

	// Public file endpoint must DENY signature access (403)
	firmaID := repo.estByID[id].FirmaArchivoID
	sigPubReq := httptest.NewRequest(http.MethodGet, "/api/v1/files/public/"+firmaID.String(), nil)
	sigPubRec := httptest.NewRecorder()
	h.ServeHTTP(sigPubRec, sigPubReq)
	if sigPubRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for public access to signature, got %d", sigPubRec.Code)
	}

	// Private file endpoint denies anonymous (401) and recolector (403)
	sigPrivAnon := httptest.NewRequest(http.MethodGet, "/api/v1/files/private/"+firmaID.String(), nil)
	sigPrivAnonRec := httptest.NewRecorder()
	h.ServeHTTP(sigPrivAnonRec, sigPrivAnon)
	if sigPrivAnonRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous private file access, got %d", sigPrivAnonRec.Code)
	}

	sigPrivRec := httptest.NewRequest(http.MethodGet, "/api/v1/files/private/"+firmaID.String(), nil)
	sigPrivRec.Header.Set("Authorization", "Bearer "+recToken)
	sigPrivRecRec := httptest.NewRecorder()
	h.ServeHTTP(sigPrivRecRec, sigPrivRec)
	if sigPrivRecRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for recolector private signature access, got %d", sigPrivRecRec.Code)
	}

	// Recolector cannot access /admin/metrics
	admForb := httptest.NewRequest(http.MethodGet, "/api/v1/admin/metrics", nil)
	admForb.Header.Set("Authorization", "Bearer "+recToken)
	admForbRec := httptest.NewRecorder()
	h.ServeHTTP(admForbRec, admForb)
	if admForbRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for recolector on admin endpoint, got %d", admForbRec.Code)
	}

	// Admin CAN access detail + signed signature URL + GeoJSON & Esri JSON exports
	detReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	detReq.Header.Set("Authorization", "Bearer "+admToken)
	detRec := httptest.NewRecorder()
	h.ServeHTTP(detRec, detReq)
	if detRec.Code != http.StatusOK || !strings.Contains(detRec.Body.String(), "Persona Privada") {
		t.Fatalf("expected admin detail with responsable, got %d", detRec.Code)
	}
	var detParsed struct {
		Establishment struct {
			FirmaURL string `json:"firma_url"`
		} `json:"establishment"`
	}
	_ = json.Unmarshal(detRec.Body.Bytes(), &detParsed)
	if !strings.Contains(detParsed.Establishment.FirmaURL, "sig=") {
		t.Fatalf("expected signed HMAC signature URL, got %q", detParsed.Establishment.FirmaURL)
	}

	signedSigReq := httptest.NewRequest(http.MethodGet, detParsed.Establishment.FirmaURL, nil)
	signedSigRec := httptest.NewRecorder()
	h.ServeHTTP(signedSigRec, signedSigReq)
	if signedSigRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK using signed HMAC URL, got %d", signedSigRec.Code)
	}

	esriReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/export/esri-json", nil)
	esriReq.Header.Set("Authorization", "Bearer "+admToken)
	esriRec := httptest.NewRecorder()
	h.ServeHTTP(esriRec, esriReq)
	if esriRec.Code != http.StatusOK || !strings.Contains(esriRec.Body.String(), "esriGeometryPoint") {
		t.Fatalf("expected valid Esri JSON export, got %d", esriRec.Code)
	}
}

func TestConcurrentCodeAssignmentAndExhaustion(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector@medellin.local", "Recolector2026!")

	const workers = 10
	var wg sync.WaitGroup
	codes := make(chan string, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			id := uuid.New()
			res, raw := syncOneFull(t, h, recToken, id, fmt.Sprintf("Comercio %d", idx))
			if res.StatusCode != http.StatusCreated {
				t.Errorf("worker %d failed: %d %s", idx, res.StatusCode, string(raw))
				return
			}
			var parsed struct {
				Establishment struct{ Codigo string `json:"codigo"` } `json:"establishment"`
			}
			_ = json.Unmarshal(raw, &parsed)
			codes <- parsed.Establishment.Codigo
		}(i)
	}
	wg.Wait()
	close(codes)

	seen := make(map[string]bool)
	for c := range codes {
		if seen[c] {
			t.Fatalf("duplicate code assigned concurrently: %s", c)
		}
		seen[c] = true
	}
	if len(seen) != workers {
		t.Fatalf("expected %d unique codes, got %d", workers, len(seen))
	}

	// Exhaustion test starting at 9999
	hEx, _ := setupTestServer(t, 9999)
	tokEx := loginAs(t, hEx, "recolector@medellin.local", "Recolector2026!")
	r1, _ := syncOneFull(t, hEx, tokEx, uuid.New(), "Último 9999")
	if r1.StatusCode != http.StatusCreated {
		t.Fatalf("expected 9999 to succeed, got %d", r1.StatusCode)
	}
	r2, raw2 := syncOneFull(t, hEx, tokEx, uuid.New(), "Excedente 10000")
	if r2.StatusCode != http.StatusConflict || !strings.Contains(string(raw2), "CODE_RANGE_EXHAUSTED") {
		t.Fatalf("expected 409 CODE_RANGE_EXHAUSTED, got %d: %s", r2.StatusCode, string(raw2))
	}
}
