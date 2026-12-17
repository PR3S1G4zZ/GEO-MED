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

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/config"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/arcgis"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/memory"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
	httptransport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
)

func setupTestServer(t *testing.T, startCode int, actorSurveyTest ...bool) (http.Handler, *memory.Repo) {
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
	if len(actorSurveyTest) > 0 {
		cfg.ActorSurveyTest = actorSurveyTest[0]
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
	var parsed struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &parsed)
	return parsed.Token
}

func signedTestToken(t *testing.T, userID uuid.UUID, role string) string {
	t.Helper()
	claims := application.AuthClaims{
		UserID: userID,
		Email:  "test@example.invalid",
		Nombre: "Test User",
		Rol:    role,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID.String(),
			IssuedAt:  jwt.NewNumericDate(time.Now().UTC()),
			ExpiresAt: jwt.NewNumericDate(time.Now().UTC().Add(time.Hour)),
		},
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte("test-jwt-secret-32-chars-minimum-123"))
	if err != nil {
		t.Fatal(err)
	}
	return token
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

func syncInventoryFull(t *testing.T, h http.Handler, token string, id uuid.UUID, sector string, score float64, photoCount int) (*http.Response, []byte, []uuid.UUID) {
	t.Helper()
	if photoCount < 1 || photoCount > 5 {
		t.Fatalf("invalid test photo count %d", photoCount)
	}
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	photoIDs := make([]uuid.UUID, photoCount)
	photos := make([]map[string]any, photoCount)
	for i := range photoIDs {
		photoIDs[i] = uuid.New()
		photos[i] = map[string]any{
			"id": photoIDs[i], "orden": i + 1, "sha256": shaHex(jpeg),
			"mime_type": "image/jpeg", "size": len(jpeg),
		}
	}
	prioritization := map[string]float64{
		"pertinencia": score, "accesibilidad": score, "sostenibilidad": score,
		"calidad_seguridad": score, "logistica": score, "articulacion": score, "promocion": score,
	}
	stagingBody, err := json.Marshal(map[string]any{
		"nombre": "Inventario privado", "sector_codigo": sector, "tipo": "Atractivo",
		"comuna_codigo": "90", "barrio_codigo": nil,
		"gps": map[string]any{
			"latitud": 6.2089, "longitud": -75.4995, "precision_gps": 8.0,
			"metodo": "web_geolocation", "fecha_captura": time.Now().UTC().Format(time.RFC3339Nano),
		},
		"priorizacion": prioritization, "version_formula": "v1", "fotografias": photos,
		"direccion": "Dirección privada de prueba", "contacto_privado": "contacto reservado de prueba",
	})
	if err != nil {
		t.Fatal(err)
	}
	stageReq := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/staging", bytes.NewReader(stagingBody))
	stageReq.Header.Set("Authorization", "Bearer "+token)
	stageRec := httptest.NewRecorder()
	h.ServeHTTP(stageRec, stageReq)
	if stageRec.Code != http.StatusOK {
		t.Fatalf("inventory staging failed (%d): %s", stageRec.Code, stageRec.Body.String())
	}
	var stageResult struct {
		MissingPhotos []string `json:"missing_photos"`
	}
	if err := json.Unmarshal(stageRec.Body.Bytes(), &stageResult); err != nil {
		t.Fatal(err)
	}
	if len(stageResult.MissingPhotos) != photoCount {
		t.Fatalf("expected %d missing photo IDs, got %v", photoCount, stageResult.MissingPhotos)
	}
	for _, photoID := range photoIDs {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		file, err := writer.CreateFormFile("file", "evidence.jpg")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write(jpeg); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		uploadReq := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/files/fotografias/"+photoID.String(), &body)
		uploadReq.Header.Set("Authorization", "Bearer "+token)
		uploadReq.Header.Set("Content-Type", writer.FormDataContentType())
		uploadReq.Header.Set("X-File-SHA256", shaHex(jpeg))
		uploadRec := httptest.NewRecorder()
		h.ServeHTTP(uploadRec, uploadReq)
		if uploadRec.Code != http.StatusOK {
			t.Fatalf("inventory photo upload failed (%d): %s", uploadRec.Code, uploadRec.Body.String())
		}
		var uploadResult map[string]json.RawMessage
		if err := json.Unmarshal(uploadRec.Body.Bytes(), &uploadResult); err != nil {
			t.Fatal(err)
		}
		var uploadedID uuid.UUID
		if err := json.Unmarshal(uploadResult["id"], &uploadedID); err != nil || uploadedID != photoID {
			t.Fatalf("upload response should echo the stable photo UUID: %s", uploadRec.Body.String())
		}
		if _, leaked := uploadResult["storage_key"]; leaked {
			t.Fatalf("inventory upload exposed internal storage key: %s", uploadRec.Body.String())
		}
	}
	commitReq := httptest.NewRequest(http.MethodPost, "/api/v1/sync/establishments/"+id.String()+"/commit", nil)
	commitReq.Header.Set("Authorization", "Bearer "+token)
	commitRec := httptest.NewRecorder()
	h.ServeHTTP(commitRec, commitReq)
	return commitRec.Result(), commitRec.Body.Bytes(), photoIDs
}

func putInventoryPhoto(t *testing.T, h http.Handler, token string, establishmentID, photoID uuid.UUID, replacePhotoID *uuid.UUID, data []byte) (*httptest.ResponseRecorder, map[string]json.RawMessage) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	file, err := writer.CreateFormFile("file", "inventory.jpg")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPut, "/api/v1/inventory/"+establishmentID.String()+"/photos/"+photoID.String(), &body)
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("X-File-SHA256", shaHex(data))
	if replacePhotoID != nil {
		req.Header.Set("X-Replace-Photo-ID", replacePhotoID.String())
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	parsed := make(map[string]json.RawMessage)
	if rec.Code == http.StatusOK {
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatal(err)
		}
	}
	return rec, parsed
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
				Establishment struct {
					Codigo string `json:"codigo"`
				} `json:"establishment"`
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

func TestInventorySyncScoringPhotosPrivacyAndAdminPermissions(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	adminToken := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	id := uuid.New()
	res, raw, photoIDs := syncInventoryFull(t, h, recToken, id, "DEP", 3.5, 2)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("inventory commit failed (%d): %s", res.StatusCode, string(raw))
	}
	var committed struct {
		Establishment struct {
			Codigo         string `json:"codigo"`
			SectorCodigo   string `json:"sector_codigo"`
			Prioritization struct {
				PuntajeTotal  float64 `json:"puntaje_total"`
				Clasificacion string  `json:"clasificacion"`
			} `json:"priorizacion"`
			Fotografias []struct {
				ID        uuid.UUID `json:"id"`
				EsPrivado bool      `json:"es_privado"`
				URL       *string   `json:"download_url"`
			} `json:"fotografias"`
		} `json:"establishment"`
	}
	if err := json.Unmarshal(raw, &committed); err != nil {
		t.Fatal(err)
	}
	if committed.Establishment.Codigo != "DEP-001" || committed.Establishment.SectorCodigo != "DEP" {
		t.Fatalf("expected sector-prefixed code and sector, got %s %s", committed.Establishment.Codigo, committed.Establishment.SectorCodigo)
	}
	if committed.Establishment.Prioritization.PuntajeTotal != 70 || committed.Establishment.Prioritization.Clasificacion != "incluida" {
		t.Fatalf("unexpected server prioritization result: %+v", committed.Establishment.Prioritization)
	}
	if len(committed.Establishment.Fotografias) != 2 || committed.Establishment.Fotografias[0].ID != photoIDs[0] || committed.Establishment.Fotografias[0].EsPrivado || !committed.Establishment.Fotografias[1].EsPrivado {
		t.Fatalf("expected a public cover and a private second photo, got %+v", committed.Establishment.Fotografias)
	}

	stored, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if stored.CreadoPor == nil || *stored.CreadoPor != uuid.MustParse("00000000-0000-4000-8000-000000000001") {
		t.Fatalf("expected immutable JWT creator, got %v", stored.CreadoPor)
	}

	// Repeating the same commit UUID returns the original code and no duplicate.
	retryReq := httptest.NewRequest(http.MethodPost, "/api/v1/sync/establishments/"+id.String()+"/commit", nil)
	retryReq.Header.Set("Authorization", "Bearer "+recToken)
	retryRec := httptest.NewRecorder()
	h.ServeHTTP(retryRec, retryReq)
	if retryRec.Code != http.StatusOK || !strings.Contains(retryRec.Body.String(), `"idempotent":true`) || !strings.Contains(retryRec.Body.String(), `"DEP-001"`) {
		t.Fatalf("expected idempotent retry with same code, got %d: %s", retryRec.Code, retryRec.Body.String())
	}

	// New inventory fields and contact never appear in public list/detail or the public file route.
	for _, path := range []string{"/api/v1/establishments", "/api/v1/establishments/" + id.String() + "/public"} {
		publicReq := httptest.NewRequest(http.MethodGet, path, nil)
		publicRec := httptest.NewRecorder()
		h.ServeHTTP(publicRec, publicReq)
		if publicRec.Code != http.StatusOK || strings.Contains(publicRec.Body.String(), "contacto reservado") || strings.Contains(publicRec.Body.String(), "Dirección privada") || strings.Contains(publicRec.Body.String(), "fotografias") {
			t.Fatalf("public response leaked private inventory fields (%d): %s", publicRec.Code, publicRec.Body.String())
		}
	}
	// Solo la portada se publica, con una URL propia y sin exponer la galería.
	var publicList struct {
		Items []struct {
			ID           uuid.UUID `json:"id"`
			MiniaturaURL *string   `json:"miniatura_url"`
		} `json:"items"`
	}
	listRec := httptest.NewRecorder()
	h.ServeHTTP(listRec, httptest.NewRequest(http.MethodGet, "/api/v1/establishments", nil))
	if err := json.Unmarshal(listRec.Body.Bytes(), &publicList); err != nil {
		t.Fatal(err)
	}
	coverPath := "/api/v1/establishments/" + id.String() + "/cover/" + photoIDs[0].String()
	if len(publicList.Items) != 1 || publicList.Items[0].MiniaturaURL == nil || *publicList.Items[0].MiniaturaURL != coverPath {
		t.Fatalf("public list should expose only the cover URL, got %s", listRec.Body.String())
	}
	coverRec := httptest.NewRecorder()
	h.ServeHTTP(coverRec, httptest.NewRequest(http.MethodGet, coverPath, nil))
	if coverRec.Code != http.StatusOK || coverRec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("anonymous visitors should read the cover, got %d %v", coverRec.Code, coverRec.Header())
	}
	secondRec := httptest.NewRecorder()
	h.ServeHTTP(secondRec, httptest.NewRequest(http.MethodGet, "/api/v1/establishments/"+id.String()+"/cover/"+photoIDs[1].String(), nil))
	if secondRec.Code != http.StatusNotFound {
		t.Fatalf("a non-cover photo must stay private, got %d", secondRec.Code)
	}
	publicPhotoReq := httptest.NewRequest(http.MethodGet, "/api/v1/files/public/"+photoIDs[0].String(), nil)
	publicPhotoRec := httptest.NewRecorder()
	h.ServeHTTP(publicPhotoRec, publicPhotoReq)
	if publicPhotoRec.Code != http.StatusNotFound {
		t.Fatalf("inventory evidence must not be reachable as a public file, got %d", publicPhotoRec.Code)
	}

	privatePath := "/api/v1/admin/establishments/" + id.String() + "/photos/" + photoIDs[0].String()
	for _, tc := range []struct {
		name  string
		token string
		want  int
	}{{"anonymous", "", http.StatusUnauthorized}, {"collector", recToken, http.StatusForbidden}} {
		t.Run("photo permission "+tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, privatePath, nil)
			if tc.token != "" {
				req.Header.Set("Authorization", "Bearer "+tc.token)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("expected %d, got %d: %s", tc.want, rec.Code, rec.Body.String())
			}
		})
	}
	adminPhotoReq := httptest.NewRequest(http.MethodGet, privatePath, nil)
	adminPhotoReq.Header.Set("Authorization", "Bearer "+adminToken)
	adminPhotoRec := httptest.NewRecorder()
	h.ServeHTTP(adminPhotoRec, adminPhotoReq)
	if adminPhotoRec.Code != http.StatusOK || !strings.Contains(strings.ToLower(adminPhotoRec.Header().Get("Cache-Control")), "no-store") {
		t.Fatalf("admin photo access should be private/no-store, got %d %v", adminPhotoRec.Code, adminPhotoRec.Header())
	}

	adminDetailReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	adminDetailReq.Header.Set("Authorization", "Bearer "+adminToken)
	adminDetailRec := httptest.NewRecorder()
	h.ServeHTTP(adminDetailRec, adminDetailReq)
	if adminDetailRec.Code != http.StatusOK || !strings.Contains(adminDetailRec.Body.String(), "contacto reservado") || !strings.Contains(adminDetailRec.Body.String(), "priorizaciones") || !strings.Contains(adminDetailRec.Body.String(), "/photos/"+photoIDs[0].String()) {
		t.Fatalf("admin detail should include private ficha, history, and protected photo URL, got %d: %s", adminDetailRec.Code, adminDetailRec.Body.String())
	}

	// Re-scoring appends history under the admin actor but never changes the original creator.
	patchBody, _ := json.Marshal(map[string]any{"priorizacion": map[string]float64{
		"pertinencia": 0, "accesibilidad": 0, "sostenibilidad": 0,
		"calidad_seguridad": 0, "logistica": 0, "articulacion": 0, "promocion": 0,
	}})
	patchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/establishments/"+id.String(), bytes.NewReader(patchBody))
	patchReq.Header.Set("Authorization", "Bearer "+adminToken)
	patchRec := httptest.NewRecorder()
	h.ServeHTTP(patchRec, patchReq)
	if patchRec.Code != http.StatusOK || !strings.Contains(patchRec.Body.String(), `"clasificacion":"solo_inventario"`) {
		t.Fatalf("zero-score admin evaluation should succeed and classify inventory-only, got %d: %s", patchRec.Code, patchRec.Body.String())
	}
	updated, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if updated.CreadoPor == nil || *updated.CreadoPor != *stored.CreadoPor {
		t.Fatalf("admin edit changed original creator: before %v after %v", stored.CreadoPor, updated.CreadoPor)
	}
	adminAfterEditReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	adminAfterEditReq.Header.Set("Authorization", "Bearer "+adminToken)
	adminAfterEditRec := httptest.NewRecorder()
	h.ServeHTTP(adminAfterEditRec, adminAfterEditReq)
	if strings.Count(adminAfterEditRec.Body.String(), `"version_formula":"v1"`) != 2 {
		t.Fatalf("expected original and appended scoring history, got %s", adminAfterEditRec.Body.String())
	}
}

func TestConcurrentSectorCodesDoNotConsumeLegacySequence(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	const workers = 4
	var wg sync.WaitGroup
	codes := make(chan string, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			res, raw, _ := syncInventoryFull(t, h, recToken, uuid.New(), "SEC-CUL", 0, 1)
			if res.StatusCode != http.StatusCreated {
				t.Errorf("sector worker %d failed: %d %s", idx, res.StatusCode, string(raw))
				return
			}
			var parsed struct {
				Establishment struct {
					Codigo string `json:"codigo"`
				} `json:"establishment"`
			}
			if err := json.Unmarshal(raw, &parsed); err != nil {
				t.Errorf("decode sector worker %d: %v", idx, err)
				return
			}
			codes <- parsed.Establishment.Codigo
		}(i)
	}
	wg.Wait()
	close(codes)
	seen := make(map[string]bool)
	for code := range codes {
		if seen[code] {
			t.Fatalf("duplicate sector code assigned concurrently: %s", code)
		}
		seen[code] = true
	}
	for i := 1; i <= workers; i++ {
		want := fmt.Sprintf("SEC-CUL-%03d", i)
		if !seen[want] {
			t.Fatalf("missing sequential code %s; got %v", want, seen)
		}
	}
	legacy, raw := syncOneFull(t, h, recToken, uuid.New(), "Legacy protocol")
	if legacy.StatusCode != http.StatusCreated || !strings.Contains(string(raw), `"1001"`) {
		t.Fatalf("sector sequence should not consume legacy code sequence, got %d: %s", legacy.StatusCode, string(raw))
	}
}

func TestInventoryOwnerAdminEditsAndPhotoTransactions(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	ownerToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	adminToken := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	adminAccount, err := repo.FindByEmail(context.Background(), "admin.demo@medellin.local")
	if err != nil {
		t.Fatal(err)
	}
	otherAccount, err := repo.CreateCollector(context.Background(), adminAccount.ID, domain.User{Email: "other@example.invalid", Nombre: "Otra cuenta"})
	if err != nil {
		t.Fatal(err)
	}
	otherCollector := signedTestToken(t, otherAccount.ID, "recolector")
	id := uuid.New()
	committed, raw, photoIDs := syncInventoryFull(t, h, ownerToken, id, "SEC-CUL", 3.5, 5)
	if committed.StatusCode != http.StatusCreated {
		t.Fatalf("initial inventory commit failed (%d): %s", committed.StatusCode, raw)
	}

	request := func(method, path, token string, body []byte) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, bytes.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		if len(body) > 0 {
			req.Header.Set("Content-Type", "application/json")
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	base := "/api/v1/inventory/" + id.String()
	ownerDetail := request(http.MethodGet, base, ownerToken, nil)
	if ownerDetail.Code != http.StatusOK || !strings.Contains(ownerDetail.Body.String(), "contacto reservado de prueba") {
		t.Fatalf("owner should receive private inventory detail, got %d: %s", ownerDetail.Code, ownerDetail.Body.String())
	}
	if forbidden := request(http.MethodGet, base, otherCollector, nil); forbidden.Code != http.StatusForbidden {
		t.Fatalf("unrelated collector should be denied inventory detail, got %d: %s", forbidden.Code, forbidden.Body.String())
	}

	// A collector can read committed inventory but cannot mutate it even as the creator.
	if rec := request(http.MethodPatch, base, ownerToken, []byte(`{"nombre":"No autorizado"}`)); rec.Code != http.StatusForbidden {
		t.Fatalf("collector must not edit committed inventory, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := request(http.MethodPut, base+"/photos/order", ownerToken, []byte(`{"photo_ids":[]}`)); rec.Code != http.StatusForbidden {
		t.Fatalf("collector must not reorder committed photos, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := request(http.MethodDelete, base+"/photos/"+photoIDs[0].String(), ownerToken, nil); rec.Code != http.StatusForbidden {
		t.Fatalf("collector must not delete a committed photo, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec, _ := putInventoryPhoto(t, h, ownerToken, id, uuid.New(), &photoIDs[0], []byte{0xFF, 0xD8, 0xFF}); rec.Code != http.StatusForbidden {
		t.Fatalf("collector must not upload or replace committed photos, got %d: %s", rec.Code, rec.Body.String())
	}

	// Route and subroute define the assigned classification and stay immutable after numbering.
	routePatch, _ := json.Marshal(map[string]string{"ruta": "ruta diferente"})
	if rec := request(http.MethodPatch, base, adminToken, routePatch); rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "CLASSIFICATION_IMMUTABLE") {
		t.Fatalf("numbered inventory route should be immutable, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := request(http.MethodPatch, base, adminToken, []byte(`{"sector_codigo":"DEP"}`)); rec.Code != http.StatusBadRequest {
		t.Fatalf("PATCH must reject attempts to change sector, got %d: %s", rec.Code, rec.Body.String())
	}

	// An administrator can edit another person's inventory; the creator remains unchanged and the editor is audited.
	zeroScores, _ := json.Marshal(map[string]any{
		"nombre":          "Ficha ajustada por administración",
		"version_formula": "v1",
		"priorizacion": map[string]float64{
			"pertinencia": 0, "accesibilidad": 0, "sostenibilidad": 0,
			"calidad_seguridad": 0, "logistica": 0, "articulacion": 0, "promocion": 0,
		},
	})
	adminPatch := request(http.MethodPatch, base, adminToken, zeroScores)
	if adminPatch.Code != http.StatusOK || !strings.Contains(adminPatch.Body.String(), "solo_inventario") {
		t.Fatalf("admin should update and rescore inventory, got %d: %s", adminPatch.Code, adminPatch.Body.String())
	}
	stored, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	ownerID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	adminID := uuid.MustParse("00000000-0000-4000-8000-000000000002")
	if stored.CreadoPor == nil || *stored.CreadoPor != ownerID || stored.Codigo != "SEC-CUL-001" {
		t.Fatalf("admin edit changed immutable creator or code: creator=%v code=%s", stored.CreadoPor, stored.Codigo)
	}
	adminDetail, auditBeforeRetry, err := repo.GetAdminByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if adminDetail.CreadoPor == nil || *adminDetail.CreadoPor != ownerID || adminDetail.CreadoPorNombre != "Recolector Piloto" {
		t.Fatalf("private detail should preserve the original creator ID and display name: %+v", adminDetail)
	}
	if len(adminDetail.Priorizaciones) != 2 || adminDetail.Priorizaciones[1].UsuarioID == nil || *adminDetail.Priorizaciones[1].UsuarioID != adminID {
		t.Fatalf("rescoring should append an evaluation attributed to the admin, got %+v", adminDetail.Priorizaciones)
	}
	if retry := request(http.MethodPatch, base, adminToken, zeroScores); retry.Code != http.StatusOK {
		t.Fatalf("repeating the same PATCH should succeed idempotently, got %d: %s", retry.Code, retry.Body.String())
	}
	adminDetailAfterRetry, auditAfterRetry, err := repo.GetAdminByID(t.Context(), id)
	if err != nil || len(adminDetailAfterRetry.Priorizaciones) != len(adminDetail.Priorizaciones) || len(auditAfterRetry) != len(auditBeforeRetry) {
		t.Fatalf("repeating an identical PATCH must not duplicate score history or audit: history=%d/%d audit=%d/%d err=%v",
			len(adminDetail.Priorizaciones), len(adminDetailAfterRetry.Priorizaciones), len(auditBeforeRetry), len(auditAfterRetry), err)
	}

	// The fixture is intentionally inactive: editing its gallery must not publish it.
	if rec := request(http.MethodPatch, "/api/v1/admin/establishments/"+id.String(), adminToken, []byte(`{"estado":"inactivo"}`)); rec.Code != http.StatusOK {
		t.Fatalf("failed to set the disposable fixture inactive, got %d: %s", rec.Code, rec.Body.String())
	}
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	upload := func(photoID uuid.UUID, replaceID *uuid.UUID, data []byte) *httptest.ResponseRecorder {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		file, err := writer.CreateFormFile("file", "inventory.jpg")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write(data); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPut, base+"/photos/"+photoID.String(), &body)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		req.Header.Set("X-File-SHA256", shaHex(data))
		if replaceID != nil {
			req.Header.Set("X-Replace-Photo-ID", replaceID.String())
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}

	newPhotoID := uuid.New()
	replacement := upload(newPhotoID, &photoIDs[0], jpeg)
	if replacement.Code != http.StatusOK {
		t.Fatalf("admin replacement upload failed (%d): %s", replacement.Code, replacement.Body.String())
	}
	var newPhoto struct {
		ID    uuid.UUID `json:"id"`
		Orden int       `json:"orden"`
	}
	if err := json.Unmarshal(replacement.Body.Bytes(), &newPhoto); err != nil || newPhoto.ID != newPhotoID || newPhoto.Orden != 1 {
		t.Fatalf("replacement should return its stable UUID in the old slot: %+v %v", newPhoto, err)
	}
	if retry := upload(newPhotoID, &photoIDs[0], jpeg); retry.Code != http.StatusOK {
		t.Fatalf("same UUID/checksum replacement retry should be idempotent, got %d: %s", retry.Code, retry.Body.String())
	}

	oldPhoto := request(http.MethodGet, base+"/photos/"+photoIDs[0].String(), ownerToken, nil)
	if oldPhoto.Code != http.StatusNotFound {
		t.Fatalf("replaced photo should no longer be active, got %d", oldPhoto.Code)
	}
	privatePhoto := request(http.MethodGet, base+"/photos/"+newPhotoID.String(), ownerToken, nil)
	if privatePhoto.Code != http.StatusOK || !strings.Contains(strings.ToLower(privatePhoto.Header().Get("Cache-Control")), "no-store") {
		t.Fatalf("owner photo endpoint should serve private no-store content, got %d %v", privatePhoto.Code, privatePhoto.Header())
	}
	if denied := request(http.MethodGet, base+"/photos/"+newPhotoID.String(), otherCollector, nil); denied.Code != http.StatusForbidden {
		t.Fatalf("other collector should not access private photo, got %d", denied.Code)
	}

	// A failed image validation leaves the original active photo set intact.
	badReplacement := upload(uuid.New(), &photoIDs[1], []byte("not an image"))
	if badReplacement.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid replacement should fail validation, got %d: %s", badReplacement.Code, badReplacement.Body.String())
	}
	active, err := repo.ListInventoryPhotos(t.Context(), id)
	if err != nil || len(active) != 5 {
		t.Fatalf("failed replacement must preserve all prior active evidence, count=%d err=%v", len(active), err)
	}

	// Reorder requires the complete current ID set, and the new first photo becomes the cover.
	order := append([]uuid.UUID(nil), photoIDs[1:]...)
	order = append(order, newPhotoID)
	orderBody, _ := json.Marshal(map[string]any{"photo_ids": order})
	reordered := request(http.MethodPut, base+"/photos/order", adminToken, orderBody)
	if reordered.Code != http.StatusOK {
		t.Fatalf("photo reorder failed (%d): %s", reordered.Code, reordered.Body.String())
	}
	var ordered struct {
		Photos []struct {
			ID    uuid.UUID `json:"id"`
			Orden int       `json:"orden"`
		} `json:"fotografias"`
	}
	if err := json.Unmarshal(reordered.Body.Bytes(), &ordered); err != nil || len(ordered.Photos) != 5 || ordered.Photos[0].ID != order[0] || ordered.Photos[0].Orden != 1 {
		t.Fatalf("reorder response should reflect the requested cover order: %+v err=%v", ordered.Photos, err)
	}
	_, photoAuditBeforeRetry, err := repo.GetAdminByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	retryOrder := request(http.MethodPut, base+"/photos/order", adminToken, orderBody)
	if retryOrder.Code != http.StatusOK {
		t.Fatalf("repeated photo order should be idempotent, got %d: %s", retryOrder.Code, retryOrder.Body.String())
	}
	_, photoAuditAfterRetry, err := repo.GetAdminByID(t.Context(), id)
	if err != nil || len(photoAuditAfterRetry) != len(photoAuditBeforeRetry) {
		t.Fatalf("repeated photo order should not duplicate audit entries: before=%d after=%d err=%v", len(photoAuditBeforeRetry), len(photoAuditAfterRetry), err)
	}

	_, photoAuditBeforeDelete, err := repo.GetAdminByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	deleteReq := request(http.MethodDelete, base+"/photos/"+order[0].String(), adminToken, nil)
	if deleteReq.Code != http.StatusNoContent {
		t.Fatalf("admin should delete a photo while others remain, got %d: %s", deleteReq.Code, deleteReq.Body.String())
	}
	_, photoAuditAfterDelete, err := repo.GetAdminByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	deletedRetry := request(http.MethodDelete, base+"/photos/"+order[0].String(), adminToken, nil)
	if deletedRetry.Code != http.StatusNoContent {
		t.Fatalf("repeated photo deletion should be idempotent, got %d: %s", deletedRetry.Code, deletedRetry.Body.String())
	}
	_, photoAuditAfterDeleteRetry, err := repo.GetAdminByID(t.Context(), id)
	if err != nil || len(photoAuditAfterDeleteRetry) != len(photoAuditAfterDelete) || len(photoAuditAfterDelete) != len(photoAuditBeforeDelete)+1 {
		t.Fatalf("repeated photo deletion must not duplicate its audit: before=%d after delete=%d after retry=%d err=%v",
			len(photoAuditBeforeDelete), len(photoAuditAfterDelete), len(photoAuditAfterDeleteRetry), err)
	}
	active, err = repo.ListInventoryPhotos(t.Context(), id)
	if err != nil || len(active) != 4 {
		t.Fatalf("deleting a photo should preserve and compact the remaining gallery: count=%d err=%v", len(active), err)
	}
	for i, photo := range active {
		if photo.Orden != i+1 {
			t.Fatalf("gallery order must remain consecutive after deletion: %+v", active)
		}
	}
	for len(active) > 1 {
		if err := repo.DeleteInventoryPhoto(t.Context(), id, active[0].ID, adminID, true); err != nil {
			t.Fatal(err)
		}
		active, err = repo.ListInventoryPhotos(t.Context(), id)
		if err != nil {
			t.Fatal(err)
		}
	}
	lastDelete := request(http.MethodDelete, base+"/photos/"+active[0].ID.String(), adminToken, nil)
	if lastDelete.Code != http.StatusConflict || !strings.Contains(lastDelete.Body.String(), "LAST_PHOTO") {
		t.Fatalf("deleting the last photo should be rejected, got %d: %s", lastDelete.Code, lastDelete.Body.String())
	}
	final, err := repo.GetByID(t.Context(), id)
	if err != nil || final.Estado != "inactivo" {
		t.Fatalf("gallery changes must preserve inactive status: record=%+v err=%v", final, err)
	}

}

func TestInventoryAdminCanEditAndMaintainPrivatePhotoHistory(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	adminToken := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	id := uuid.New()
	committed, raw, photoIDs := syncInventoryFull(t, h, recToken, id, "SEC-SOC", 2.5, 2)
	if committed.StatusCode != http.StatusCreated {
		t.Fatalf("inventory commit failed (%d): %s", committed.StatusCode, string(raw))
	}
	original, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}

	getReq := httptest.NewRequest(http.MethodGet, "/api/v1/inventory/"+id.String(), nil)
	getReq.Header.Set("Authorization", "Bearer "+recToken)
	getRec := httptest.NewRecorder()
	h.ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusOK || !strings.Contains(getRec.Body.String(), "contacto reservado") {
		t.Fatalf("owner should read private inventory detail, got %d: %s", getRec.Code, getRec.Body.String())
	}

	patchBody, _ := json.Marshal(map[string]any{
		"nombre": "Ficha actualizada", "operacion": "Abierto con reserva",
		"priorizacion": map[string]float64{
			"pertinencia": 2.75, "accesibilidad": 2.75, "sostenibilidad": 2.75,
			"calidad_seguridad": 2.75, "logistica": 2.75, "articulacion": 2.75, "promocion": 2.75,
		},
	})
	patchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(patchBody))
	patchReq.Header.Set("Authorization", "Bearer "+adminToken)
	patchRec := httptest.NewRecorder()
	h.ServeHTTP(patchRec, patchReq)
	if patchRec.Code != http.StatusOK || !strings.Contains(patchRec.Body.String(), "Ficha actualizada") {
		t.Fatalf("admin metadata/scoring update failed (%d): %s", patchRec.Code, patchRec.Body.String())
	}
	updated, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if updated.CreadoPor == nil || original.CreadoPor == nil || *updated.CreadoPor != *original.CreadoPor {
		t.Fatalf("editing inventory changed its original creator")
	}

	immutableBody := []byte(`{"ruta":"Otra ruta"}`)
	immutableReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(immutableBody))
	immutableReq.Header.Set("Authorization", "Bearer "+adminToken)
	immutableRec := httptest.NewRecorder()
	h.ServeHTTP(immutableRec, immutableReq)
	if immutableRec.Code != http.StatusConflict || !strings.Contains(immutableRec.Body.String(), "CLASSIFICATION_IMMUTABLE") {
		t.Fatalf("assigned route should remain immutable, got %d: %s", immutableRec.Code, immutableRec.Body.String())
	}

	photoBytes := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	replacementID := uuid.New()
	replaceRec, replaceBody := putInventoryPhoto(t, h, adminToken, id, replacementID, &photoIDs[1], photoBytes)
	if replaceRec.Code != http.StatusOK || len(replaceBody) == 0 || string(replaceBody["id"]) == "" {
		t.Fatalf("photo replacement failed (%d): %s", replaceRec.Code, replaceRec.Body.String())
	}
	// Replaying the same photo UUID/checksum is idempotent and keeps one active item.
	retryRec, _ := putInventoryPhoto(t, h, adminToken, id, replacementID, nil, photoBytes)
	if retryRec.Code != http.StatusOK {
		t.Fatalf("same photo UUID retry failed (%d): %s", retryRec.Code, retryRec.Body.String())
	}

	thirdID := uuid.New()
	addRec, _ := putInventoryPhoto(t, h, adminToken, id, thirdID, nil, photoBytes)
	if addRec.Code != http.StatusOK {
		t.Fatalf("adding photo failed (%d): %s", addRec.Code, addRec.Body.String())
	}

	photoReq := httptest.NewRequest(http.MethodGet, "/api/v1/inventory/"+id.String()+"/photos/"+replacementID.String(), nil)
	photoReq.Header.Set("Authorization", "Bearer "+recToken)
	photoRec := httptest.NewRecorder()
	h.ServeHTTP(photoRec, photoReq)
	if photoRec.Code != http.StatusOK || !strings.Contains(photoRec.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("owner photo read should remain private, got %d %v", photoRec.Code, photoRec.Header())
	}
	adminPhotoReq := httptest.NewRequest(http.MethodGet, "/api/v1/inventory/"+id.String()+"/photos/"+replacementID.String(), nil)
	adminPhotoReq.Header.Set("Authorization", "Bearer "+adminToken)
	adminPhotoRec := httptest.NewRecorder()
	h.ServeHTTP(adminPhotoRec, adminPhotoReq)
	if adminPhotoRec.Code != http.StatusOK {
		t.Fatalf("administrator should read protected inventory photo, got %d: %s", adminPhotoRec.Code, adminPhotoRec.Body.String())
	}

	orderBody, _ := json.Marshal(map[string]any{"photo_ids": []uuid.UUID{thirdID, replacementID, photoIDs[0]}})
	orderReq := httptest.NewRequest(http.MethodPut, "/api/v1/inventory/"+id.String()+"/photos/order", bytes.NewReader(orderBody))
	orderReq.Header.Set("Authorization", "Bearer "+adminToken)
	orderRec := httptest.NewRecorder()
	h.ServeHTTP(orderRec, orderReq)
	if orderRec.Code != http.StatusOK || !strings.Contains(orderRec.Body.String(), thirdID.String()) {
		t.Fatalf("photo reorder failed (%d): %s", orderRec.Code, orderRec.Body.String())
	}

	deleteReq := httptest.NewRequest(http.MethodDelete, "/api/v1/inventory/"+id.String()+"/photos/"+photoIDs[0].String(), nil)
	deleteReq.Header.Set("Authorization", "Bearer "+adminToken)
	deleteRec := httptest.NewRecorder()
	h.ServeHTTP(deleteRec, deleteReq)
	if deleteRec.Code != http.StatusNoContent {
		t.Fatalf("photo soft-delete failed (%d): %s", deleteRec.Code, deleteRec.Body.String())
	}
	deleteSecondReq := httptest.NewRequest(http.MethodDelete, "/api/v1/inventory/"+id.String()+"/photos/"+thirdID.String(), nil)
	deleteSecondReq.Header.Set("Authorization", "Bearer "+adminToken)
	deleteSecondRec := httptest.NewRecorder()
	h.ServeHTTP(deleteSecondRec, deleteSecondReq)
	if deleteSecondRec.Code != http.StatusNoContent {
		t.Fatalf("second photo soft-delete failed (%d): %s", deleteSecondRec.Code, deleteSecondRec.Body.String())
	}
	deleteLastReq := httptest.NewRequest(http.MethodDelete, "/api/v1/inventory/"+id.String()+"/photos/"+replacementID.String(), nil)
	deleteLastReq.Header.Set("Authorization", "Bearer "+adminToken)
	deleteLastRec := httptest.NewRecorder()
	h.ServeHTTP(deleteLastRec, deleteLastReq)
	if deleteLastRec.Code != http.StatusConflict || !strings.Contains(deleteLastRec.Body.String(), "LAST_PHOTO") {
		t.Fatalf("the last active photo must be retained, got %d: %s", deleteLastRec.Code, deleteLastRec.Body.String())
	}
}

func TestInventoryFichaACRoundTripPrivacyValidationAndAuthorizedExport(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	recToken := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	adminToken := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")

	// Legacy record without structured A/C fields must keep NULL / omitted values.
	legacyID := uuid.New()
	legRes, legRaw := syncOneFull(t, h, recToken, legacyID, "Comercio Legado")
	if legRes.StatusCode != http.StatusCreated {
		t.Fatalf("legacy sync failed (%d): %s", legRes.StatusCode, string(legRaw))
	}

	// Structured inventory ficha with tampered client score/classification (must be ignored!).
	id := uuid.New()
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	photoID := uuid.New()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	stagingBody, _ := json.Marshal(map[string]any{
		"nombre":               "Finca Agroecológica Santa Elena",
		"sector_codigo":        "SEC-CUL",
		"ruta":                 "Santa Elena",
		"subruta":              "Cultura",
		"tipo":                 "Atractivo",
		"comuna_codigo":        "90",
		"barrio_codigo":        nil,
		"barrio_vereda_texto":  "Vereda El Plan",
		"direccion":            "Camino real km 4",
		"responsable_nombre":   "Encargada Externa Privada",
		"responsable_cargo":    "Directora Operativa",
		"responsable_telefono": "3000000000",
		"responsable_correo":   "encargada@ejemplo.invalid",
		"formalidad_estado":    "organizacion_comunitaria",
		"rnt_estado":           "no_aplica",
		"rnt":                  "",
		"puntaje_total":        99.9,
		"clasificacion":        "incluida",
		"gps": map[string]any{
			"latitud": 6.2089, "longitud": -75.4995, "precision_gps": 6.5,
			"metodo": "web_geolocation", "fecha_captura": now,
		},
		"operacion_detalle": map[string]any{
			"modalidad_atencion": "horario_fijo",
			"dias": []map[string]any{
				{"dia": "sabado", "activo": true, "turnos": []map[string]string{{"inicio": "08:00", "fin": "12:00"}, {"inicio": "13:00", "fin": "17:00"}}},
			},
			"reserva_previa": "si",
			"reserva_canal":  "WhatsApp institucional",
			"tarifa_tipo":    "con_costo",
			"tarifa_detalle": "Incluye recorrido guiado",
		},
		"servicios_detalle": map[string]any{
			"alimentacion": "ofrece", "banos": "ofrece", "parqueadero": "sin_verificar",
			"guianza": "ofrece", "transporte": "no_ofrece", "otros": "sin_verificar",
		},
		"accesibilidad_detalle": map[string]any{
			"movilidad_reducida":   map[string]string{"estado": "parcial", "observacion": "Sendero en placa huella"},
			"senalizacion":         map[string]string{"estado": "si"},
			"material_ingles":      map[string]string{"estado": "si"},
			"atencion_oral_ingles": map[string]string{"estado": "bajo_reserva"},
			"guianza_ingles":       map[string]string{"estado": "no", "observacion": "Solo español por ahora"},
		},
		"seguridad_detalle": map[string]any{
			"medidas_seguridad": "Botiquín y punto de encuentro",
		},
		"sostenibilidad_detalle": map[string]any{
			"manejo_ambiental_residuos": "Compostaje y separación en fuente",
			"restricciones_aplica":      "aplica",
			"restricciones_detalle":     "Zona de reserva forestal",
		},
		"acuerdos_autorizacion_detalle": map[string]any{
			"disposicion_participar": "si",
			"acuerdos_notas":         "Solicita confirmación con 48h",
			"autorizacion_datos":     map[string]string{"estado": "aceptada", "alcance": "inventario", "version": "v1.0-provisional", "fecha": "2026-12-15T10:00:00Z"},
			"autorizacion_imagen":    map[string]string{"estado": "pendiente"},
		},
		"priorizacion": map[string]any{
			// 2.4975*20 + 2.5*80 = 249.95 / 5 = 49.99 -> solo_inventario
			"pertinencia": 2.4975, "accesibilidad": 2.5, "sostenibilidad": 2.5,
			"calidad_seguridad": 2.5, "logistica": 2.5, "articulacion": 2.5, "promocion": 2.5,
			"puntaje_total": 99.9,
		},
		"priorizacion_observaciones": map[string]any{
			"pertinencia":   "Alto valor cultural",
			"accesibilidad": "Acceso veredal empinado",
		},
		"version_formula": "v1",
		"fotografias": []map[string]any{
			{"id": photoID, "orden": 1, "sha256": shaHex(jpeg), "mime_type": "image/jpeg", "size": len(jpeg)},
		},
	})

	stageReq := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/staging", bytes.NewReader(stagingBody))
	stageReq.Header.Set("Authorization", "Bearer "+recToken)
	stageRec := httptest.NewRecorder()
	h.ServeHTTP(stageRec, stageReq)
	if stageRec.Code != http.StatusOK {
		t.Fatalf("AC staging failed (%d): %s", stageRec.Code, stageRec.Body.String())
	}
	var stageResp struct {
		Priorizacion struct {
			PuntajeTotal  float64 `json:"puntaje_total"`
			Clasificacion string  `json:"clasificacion"`
		} `json:"priorizacion_resultado"`
	}
	if err := json.Unmarshal(stageRec.Body.Bytes(), &stageResp); err != nil {
		t.Fatal(err)
	}
	if stageResp.Priorizacion.PuntajeTotal < 49.989 || stageResp.Priorizacion.PuntajeTotal > 49.991 || stageResp.Priorizacion.Clasificacion != "solo_inventario" {
		t.Fatalf("expected authoritative 49.99 solo_inventario ignoring tampered client score, got %+v", stageResp.Priorizacion)
	}

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, _ := mw.CreateFormFile("file", "photo.jpg")
	_, _ = fw.Write(jpeg)
	_ = mw.Close()
	upReq := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id.String()+"/files/fotografias/"+photoID.String(), &buf)
	upReq.Header.Set("Authorization", "Bearer "+recToken)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upReq.Header.Set("X-File-SHA256", shaHex(jpeg))
	upRec := httptest.NewRecorder()
	h.ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusOK {
		t.Fatalf("photo upload failed (%d): %s", upRec.Code, upRec.Body.String())
	}

	comReq := httptest.NewRequest(http.MethodPost, "/api/v1/sync/establishments/"+id.String()+"/commit", nil)
	comReq.Header.Set("Authorization", "Bearer "+recToken)
	comRec := httptest.NewRecorder()
	h.ServeHTTP(comRec, comReq)
	if comRec.Code != http.StatusCreated {
		t.Fatalf("commit failed (%d): %s", comRec.Code, comRec.Body.String())
	}

	// Verify public endpoints never leak private contact, structured A/C, or observations.
	for _, path := range []string{"/api/v1/establishments", "/api/v1/establishments/" + id.String() + "/public"} {
		pubReq := httptest.NewRequest(http.MethodGet, path, nil)
		pubRec := httptest.NewRecorder()
		h.ServeHTTP(pubRec, pubReq)
		body := pubRec.Body.String()
		for _, secret := range []string{
			"Encargada Externa Privada", "Directora Operativa", "3000000000", "encargada@ejemplo.invalid",
			"Camino real km 4", "Alto valor cultural", "operacion_detalle", "priorizacion", "creado_por",
		} {
			if strings.Contains(body, secret) {
				t.Fatalf("public endpoint %s leaked %q: %s", path, secret, body)
			}
		}
	}

	// Verify author is preserved as recolector even though responsable_nombre was set.
	stored, err := repo.GetByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	recUserID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	if stored.CreadoPor == nil || *stored.CreadoPor != recUserID {
		t.Fatalf("expected CreadoPor=%v even with responsable_nombre set, got %v", recUserID, stored.CreadoPor)
	}

	// Verify GET /inventory/{id} round-trips structured fields & observations.
	invReq := httptest.NewRequest(http.MethodGet, "/api/v1/inventory/"+id.String(), nil)
	invReq.Header.Set("Authorization", "Bearer "+recToken)
	invRec := httptest.NewRecorder()
	h.ServeHTTP(invRec, invReq)
	if invRec.Code != http.StatusOK {
		t.Fatalf("GET /inventory/{id} failed (%d): %s", invRec.Code, invRec.Body.String())
	}
	for _, needle := range []string{
		"Encargada Externa Privada", "Directora Operativa", "encargada@ejemplo.invalid",
		"organizacion_comunitaria", "no_aplica", "horario_fijo", "bajo_reserva",
		"Alto valor cultural", "Acceso veredal empinado",
	} {
		if !strings.Contains(invRec.Body.String(), needle) {
			t.Fatalf("GET /inventory/{id} missing %q: %s", needle, invRec.Body.String())
		}
	}

	// Verify observation-only PATCH appends prioritization history without changing scores!
	obsOnlyBody, _ := json.Marshal(map[string]any{
		"priorizacion_observaciones": map[string]string{
			"pertinencia": "Alto valor cultural actualizado",
			"promocion":   "Requiere señalética digital",
		},
	})
	obsPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(obsOnlyBody))
	obsPatchReq.Header.Set("Authorization", "Bearer "+adminToken)
	obsPatchRec := httptest.NewRecorder()
	h.ServeHTTP(obsPatchRec, obsPatchReq)
	if obsPatchRec.Code != http.StatusOK {
		t.Fatalf("observation-only PATCH failed (%d): %s", obsPatchRec.Code, obsPatchRec.Body.String())
	}
	admDetReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	admDetReq.Header.Set("Authorization", "Bearer "+adminToken)
	admDetRec := httptest.NewRecorder()
	h.ServeHTTP(admDetRec, admDetReq)
	if admDetRec.Code != http.StatusOK {
		t.Fatalf("GET /admin/establishments/{id} failed: %d", admDetRec.Code)
	}
	var admDet struct {
		Establishment struct {
			Priorizaciones []struct {
				PuntajeTotal  float64           `json:"puntaje_total"`
				Observaciones map[string]string `json:"observaciones"`
			} `json:"priorizaciones"`
		} `json:"establishment"`
	}
	if err := json.Unmarshal(admDetRec.Body.Bytes(), &admDet); err != nil {
		t.Fatal(err)
	}
	if len(admDet.Establishment.Priorizaciones) != 2 || admDet.Establishment.Priorizaciones[1].Observaciones["promocion"] != "Requiere señalética digital" {
		t.Fatalf("expected observation-only PATCH to append 2nd prioritization row, got %+v", admDet.Establishment.Priorizaciones)
	}

	// A score-only PATCH must keep the previous observations, through both routes.
	for idx, route := range []struct{ path, token string }{
		{"/api/v1/inventory/", adminToken},
		{"/api/v1/admin/establishments/", adminToken},
	} {
		scoresBody, _ := json.Marshal(map[string]any{"priorizacion": map[string]int{
			"pertinencia": idx + 1, "accesibilidad": 4, "sostenibilidad": 4, "calidad_seguridad": 4,
			"logistica": 4, "articulacion": 4, "promocion": 4,
		}})
		req := httptest.NewRequest(http.MethodPatch, route.path+id.String(), bytes.NewReader(scoresBody))
		req.Header.Set("Authorization", "Bearer "+route.token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("score-only PATCH %s failed (%d): %s", route.path, rec.Code, rec.Body.String())
		}
		rec = httptest.NewRecorder()
		h.ServeHTTP(rec, admDetReq)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET after score-only PATCH %s failed (%d)", route.path, rec.Code)
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &admDet); err != nil {
			t.Fatal(err)
		}
		history := admDet.Establishment.Priorizaciones
		if len(history) != idx+3 || history[len(history)-1].Observaciones["promocion"] != "Requiere señalética digital" {
			t.Fatalf("score-only PATCH %s lost observations: %+v", route.path, history)
		}
	}

	// Verify invalid PATCH (e.g., overlapping shifts or RNT with no_aplica) is rejected with 422.
	badPatch, _ := json.Marshal(map[string]any{
		"rnt_estado": "no_aplica",
		"rnt":        "99999",
	})
	badPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(badPatch))
	badPatchReq.Header.Set("Authorization", "Bearer "+adminToken)
	badPatchRec := httptest.NewRecorder()
	h.ServeHTTP(badPatchRec, badPatchReq)
	if badPatchRec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 on invalid RNT PATCH, got %d: %s", badPatchRec.Code, badPatchRec.Body.String())
	}

	// Verify authorized export RBAC & payload contents, while legacy ArcGIS exports stay unchanged.
	anonExp := httptest.NewRequest(http.MethodGet, "/api/v1/admin/export/inventory", nil)
	anonExpRec := httptest.NewRecorder()
	h.ServeHTTP(anonExpRec, anonExp)
	if anonExpRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous /admin/export/inventory, got %d", anonExpRec.Code)
	}
	recExp := httptest.NewRequest(http.MethodGet, "/api/v1/admin/export/inventory", nil)
	recExp.Header.Set("Authorization", "Bearer "+recToken)
	recExpRec := httptest.NewRecorder()
	h.ServeHTTP(recExpRec, recExp)
	if recExpRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for recolector /admin/export/inventory, got %d", recExpRec.Code)
	}
	admExp := httptest.NewRequest(http.MethodGet, "/api/v1/admin/export/inventory", nil)
	admExp.Header.Set("Authorization", "Bearer "+adminToken)
	admExpRec := httptest.NewRecorder()
	h.ServeHTTP(admExpRec, admExp)
	if admExpRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin /admin/export/inventory, got %d: %s", admExpRec.Code, admExpRec.Body.String())
	}
	expBody := admExpRec.Body.String()
	for _, want := range []string{
		"FeatureCollection", "Encargada Externa Privada", "Recolector Piloto",
		"Alto valor cultural actualizado", "Requiere señalética digital", "subtotales",
		"operacion_detalle", "servicios_detalle", "accesibilidad_detalle", "acuerdos_autorizacion_detalle",
	} {
		if !strings.Contains(expBody, want) {
			t.Fatalf("authorized inventory export missing %q: %s", want, expBody)
		}
	}

	// Verify /admin/export/geojson stays public-safe for ArcGIS!
	arcExp := httptest.NewRequest(http.MethodGet, "/api/v1/admin/export/geojson", nil)
	arcExp.Header.Set("Authorization", "Bearer "+adminToken)
	arcExpRec := httptest.NewRecorder()
	h.ServeHTTP(arcExpRec, arcExp)
	if arcExpRec.Code != http.StatusOK || strings.Contains(arcExpRec.Body.String(), "Encargada Externa Privada") || strings.Contains(arcExpRec.Body.String(), "Requiere señalética digital") {
		t.Fatalf("ArcGIS /admin/export/geojson should stay unchanged and public-safe, got %d: %s", arcExpRec.Code, arcExpRec.Body.String())
	}

	// Historical/minimal records lacking structured fields keep null/omitted values (never coerced to "no" or false)
	// and legacy records stay excluded from /admin/export/inventory.
	minimalID := uuid.New()
	minRes, minRaw, _ := syncInventoryFull(t, h, recToken, minimalID, "DEP", 3.5, 1)
	if minRes.StatusCode != http.StatusCreated {
		t.Fatalf("minimal inventory sync failed (%d): %s", minRes.StatusCode, string(minRaw))
	}
	minAdminReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+minimalID.String(), nil)
	minAdminReq.Header.Set("Authorization", "Bearer "+adminToken)
	minAdminRec := httptest.NewRecorder()
	h.ServeHTTP(minAdminRec, minAdminReq)
	if minAdminRec.Code != http.StatusOK {
		t.Fatalf("GET /admin/establishments minimal failed: %d", minAdminRec.Code)
	}
	for _, unexpected := range []string{"operacion_detalle", "servicios_detalle", "accesibilidad_detalle", "formalidad_estado", "rnt_estado", `"observaciones"`} {
		if strings.Contains(minAdminRec.Body.String(), unexpected) {
			t.Fatalf("minimal record without structured fields unexpectedly populated %s: %s", unexpected, minAdminRec.Body.String())
		}
	}
	if strings.Contains(expBody, legacyID.String()) {
		t.Fatalf("legacy record %s should not appear in /admin/export/inventory", legacyID)
	}

	// Verify PATCH can clear nullable fields (urban barrio -> 90/null, tiene_rnt -> no_aplica/null,
	// descripcion: null, seguridad_detalle: null, and priorizacion_observaciones: {}).
	setClearTarget, _ := json.Marshal(map[string]any{
		"comuna_codigo": "14",
		"barrio_codigo": "1414",
		"descripcion":   "Descripción temporal previa",
		"rnt_estado":    "tiene_rnt",
		"rnt":           "RNT-9988",
	})
	setReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(setClearTarget))
	setReq.Header.Set("Authorization", "Bearer "+adminToken)
	setRec := httptest.NewRecorder()
	h.ServeHTTP(setRec, setReq)
	if setRec.Code != http.StatusOK {
		t.Fatalf("pre-clear setup PATCH failed (%d): %s", setRec.Code, setRec.Body.String())
	}

	clearPatch, _ := json.Marshal(map[string]any{
		"comuna_codigo":              "90",
		"barrio_codigo":              nil,
		"descripcion":                nil,
		"rnt_estado":                 "no_aplica",
		"rnt":                        nil,
		"seguridad_detalle":          nil,
		"priorizacion_observaciones": map[string]any{},
	})
	clearReq := httptest.NewRequest(http.MethodPatch, "/api/v1/inventory/"+id.String(), bytes.NewReader(clearPatch))
	clearReq.Header.Set("Authorization", "Bearer "+adminToken)
	clearRec := httptest.NewRecorder()
	h.ServeHTTP(clearRec, clearReq)
	if clearRec.Code != http.StatusOK {
		t.Fatalf("clearing nullable fields PATCH failed (%d): %s", clearRec.Code, clearRec.Body.String())
	}
	afterClearReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	afterClearReq.Header.Set("Authorization", "Bearer "+adminToken)
	afterClearRec := httptest.NewRecorder()
	h.ServeHTTP(afterClearRec, afterClearReq)
	if afterClearRec.Code != http.StatusOK {
		t.Fatalf("GET after clear failed (%d)", afterClearRec.Code)
	}
	var afterClear struct {
		Establishment struct {
			ComunaCodigo string  `json:"comuna_codigo"`
			BarrioCodigo *string `json:"barrio_codigo"`
			Ficha        struct {
				Descripcion      string `json:"descripcion"`
				RNTEstado        string `json:"rnt_estado"`
				RNT              string `json:"rnt"`
				SeguridadDetalle any    `json:"seguridad_detalle"`
			} `json:"ficha"`
			Priorizaciones []struct {
				Observaciones map[string]string `json:"observaciones"`
			} `json:"priorizaciones"`
		} `json:"establishment"`
	}
	if err := json.Unmarshal(afterClearRec.Body.Bytes(), &afterClear); err != nil {
		t.Fatal(err)
	}
	if afterClear.Establishment.ComunaCodigo != "90" || afterClear.Establishment.BarrioCodigo != nil ||
		afterClear.Establishment.Ficha.RNT != "" || afterClear.Establishment.Ficha.Descripcion != "" ||
		afterClear.Establishment.Ficha.SeguridadDetalle != nil {
		t.Fatalf("expected cleared fields on GET, got %+v", afterClear.Establishment)
	}
	if len(afterClear.Establishment.Priorizaciones) != 5 || len(afterClear.Establishment.Priorizaciones[4].Observaciones) != 0 {
		t.Fatalf("expected 5th prioritization row with cleared observations, got %+v", afterClear.Establishment.Priorizaciones)
	}

	// Verify admin PATCH can clear observations with explicit JSON null.
	setAdmObsBody, _ := json.Marshal(map[string]any{
		"priorizacion_observaciones": map[string]string{"pertinencia": "Nota admin temporal"},
	})
	setAdmReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/establishments/"+id.String(), bytes.NewReader(setAdmObsBody))
	setAdmReq.Header.Set("Authorization", "Bearer "+adminToken)
	setAdmRec := httptest.NewRecorder()
	h.ServeHTTP(setAdmRec, setAdmReq)
	if setAdmRec.Code != http.StatusOK {
		t.Fatalf("admin set observation failed (%d): %s", setAdmRec.Code, setAdmRec.Body.String())
	}
	clrAdmBody, _ := json.Marshal(map[string]any{
		"priorizacion_observaciones": nil,
	})
	clrAdmReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/establishments/"+id.String(), bytes.NewReader(clrAdmBody))
	clrAdmReq.Header.Set("Authorization", "Bearer "+adminToken)
	clrAdmRec := httptest.NewRecorder()
	h.ServeHTTP(clrAdmRec, clrAdmReq)
	if clrAdmRec.Code != http.StatusOK {
		t.Fatalf("admin clear observation failed (%d): %s", clrAdmRec.Code, clrAdmRec.Body.String())
	}
	afterAdmClearReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/establishments/"+id.String(), nil)
	afterAdmClearReq.Header.Set("Authorization", "Bearer "+adminToken)
	afterAdmClearRec := httptest.NewRecorder()
	h.ServeHTTP(afterAdmClearRec, afterAdmClearReq)
	if err := json.Unmarshal(afterAdmClearRec.Body.Bytes(), &afterClear); err != nil {
		t.Fatal(err)
	}
	lastObs := afterClear.Establishment.Priorizaciones[len(afterClear.Establishment.Priorizaciones)-1].Observaciones
	if len(afterClear.Establishment.Priorizaciones) != 7 || len(lastObs) != 0 {
		t.Fatalf("expected admin PATCH null to append 7th row clearing observations, got %+v", afterClear.Establishment.Priorizaciones)
	}
}

func TestActorSurveyTestGate(t *testing.T) {
	for _, tc := range []struct {
		label    string
		enabled  bool
		document string
		status   int
	}{
		{"default off", false, "QA-000999", http.StatusForbidden},
		{"real document denied", true, "123456789", http.StatusForbidden},
		{"only synthetic reaches validation", true, "QA-000999", http.StatusUnprocessableEntity},
	} {
		t.Run(tc.label, func(t *testing.T) {
			h, _ := setupTestServer(t, 1001, tc.enabled)
			tok := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
			payload, _ := json.Marshal(map[string]any{"encuesta_actor": map[string]any{"numero_documento": tc.document}})
			req := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+uuid.NewString()+"/staging", bytes.NewReader(payload))
			req.Header.Set("Authorization", "Bearer "+tok)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.status || strings.Contains(rec.Body.String(), tc.document) {
				t.Fatalf("gate status=%d, expected=%d", rec.Code, tc.status)
			}
		})
	}
}
