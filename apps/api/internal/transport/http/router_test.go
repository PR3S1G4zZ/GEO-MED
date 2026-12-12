package http_test

import (
	"bytes"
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
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/arcgis"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/memory"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
	httptransport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
)

func setupTestServer(t *testing.T, startCode int) (http.Handler, *memory.Repo) {
	t.Helper()
	repo, err := memory.NewRepo(startCode)
	if err != nil {
		t.Fatal(err)
	}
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
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	admToken := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")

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
	est, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	firmaID := est.FirmaArchivoID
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
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")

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
	tokEx := loginAs(t, hEx, "recolector.demo@medellin.local", "Recolector2026!")
	r1, _ := syncOneFull(t, hEx, tokEx, uuid.New(), "Último 9999")
	if r1.StatusCode != http.StatusCreated {
		t.Fatalf("expected 9999 to succeed, got %d", r1.StatusCode)
	}
	r2, raw2 := syncOneFull(t, hEx, tokEx, uuid.New(), "Excedente 10000")
	if r2.StatusCode != http.StatusConflict || !strings.Contains(string(raw2), "CODE_RANGE_EXHAUSTED") {
		t.Fatalf("expected 409 CODE_RANGE_EXHAUSTED, got %d: %s", r2.StatusCode, string(raw2))
	}
}
