package http_test

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
)

type withClosingAuthorizations struct {
	http.Handler
	closure map[string]any
}

func (s withClosingAuthorizations) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/staging") {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "invalid test request", http.StatusBadRequest)
			return
		}
		body["cierre_autorizaciones"] = s.closure
		data, _ := json.Marshal(body)
		q := httptest.NewRequest(r.Method, r.URL.String(), bytes.NewReader(data))
		q.Header = r.Header.Clone()
		r = q
	}
	s.Handler.ServeHTTP(w, r)
}

func TestClosingAuthorizationCommitAndRead(t *testing.T) {
	cfg := application.InventoryClosurePolicy{Version: "prueba-cierre-v1", Text: "Solo para pruebas con datos ficticios.", Mode: "prueba"}
	h, _ := setupTestServerWithClosure(t, 1001, cfg)
	owner := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	admin := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	img := image.NewRGBA(image.Rect(0, 0, 20, 20))
	for i := 2; i < 16; i++ {
		img.SetRGBA(i, i, color.RGBA{A: 255})
	}
	var signature bytes.Buffer
	if err := png.Encode(&signature, img); err != nil {
		t.Fatal(err)
	}
	cl := map[string]any{
		"autoriza_datos": true, "autoriza_imagen": true, "version_terminos": cfg.Version,
		"firma_data_url": "data:image/png;base64," + base64.StdEncoding.EncodeToString(signature.Bytes()),
	}
	id := uuid.New()
	res, raw, _ := syncInventoryFull(t, withClosingAuthorizations{h, cl}, owner, id, "SEC-CUL", 4, 1)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("fixture create %d: %s", res.StatusCode, raw)
	}
	if strings.Contains(string(raw), "firma_data_url") || strings.Contains(string(raw), "cierre_autorizaciones") {
		t.Fatal("commit payload exposes private evidence")
	}

	path := "/api/v1/admin/establishments/" + id.String() + "/closing-signature"
	for _, tc := range []struct {
		token, path string
		want        int
	}{
		{owner, path, http.StatusForbidden}, {"", path, http.StatusUnauthorized},
		{admin, path, http.StatusOK}, {admin, path + "?summary=1", http.StatusOK},
		{admin, strings.Replace(path, id.String(), uuid.New().String(), 1), http.StatusNotFound},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		if tc.token != "" {
			req.Header.Set("Authorization", "Bearer "+tc.token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tc.want || !strings.Contains(rec.Header().Get("Cache-Control"), "no-store") {
			t.Fatalf("status %d (want %d) or cache policy: %v", rec.Code, tc.want, rec.Header())
		}
		if tc.want == http.StatusOK {
			if strings.Contains(tc.path, "?") && strings.TrimSpace(rec.Body.String()) != `{"tiene_firma":true}` {
				t.Fatal("summary should only disclose existence")
			}
			if !strings.Contains(tc.path, "?") && (!bytes.Equal(rec.Body.Bytes(), signature.Bytes()) || rec.Header().Get("Content-Type") != "image/png") {
				t.Fatal("signature content differs")
			}
		}
	}
}

func TestInventoryClosureRequiredForNewStagingWhenEnabled(t *testing.T) {
	cfg := application.InventoryClosurePolicy{Version: "prueba-cierre-v1", Text: "Solo para pruebas con datos ficticios.", Mode: "prueba"}
	h, _ := setupTestServerWithClosure(t, 1001, cfg)
	owner := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	draft := validClosingInventoryPayload()
	for _, tc := range []struct {
		name    string
		closing map[string]any
		message string
	}{
		{"sin cierre", nil, "completa las dos autorizaciones"},
		{"falta autorización de imagen", map[string]any{"autoriza_datos": true, "autoriza_imagen": false}, "se requieren ambas autorizaciones"},
		{"falta autorización de datos", map[string]any{"autoriza_datos": false, "autoriza_imagen": true}, "se requieren ambas autorizaciones"},
		{"falta firma", map[string]any{"autoriza_datos": true, "autoriza_imagen": true, "version_terminos": cfg.Version}, "se requiere el trazo"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.closing != nil {
				draft["cierre_autorizaciones"] = tc.closing
			}
			data, _ := json.Marshal(draft)
			req := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+uuid.NewString()+"/staging", bytes.NewReader(data))
			req.Header.Set("Authorization", "Bearer "+owner)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), tc.message) {
				t.Fatalf("unexpected response (%d): %s", rec.Code, rec.Body.String())
			}
			delete(draft, "cierre_autorizaciones")
		})
	}
}

func validClosingInventoryPayload() map[string]any {
	return map[string]any{
		"nombre": "Ficha nueva", "sector_codigo": "SEC-CUL", "tipo": "Atractivo", "comuna_codigo": "90",
		"gps": map[string]any{"latitud": 6.2089, "longitud": -75.4995, "precision_gps": 8,
			"metodo": "web_geolocation", "fecha_captura": "2026-12-19T17:40:00Z"},
		"fotografias": []map[string]any{{"id": uuid.New(), "orden": 1, "mime_type": "image/jpeg", "size": 6,
			"sha256": shaHex([]byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10})}},
		"priorizacion": map[string]float64{"pertinencia": 0, "accesibilidad": 4, "sostenibilidad": 4,
			"calidad_seguridad": 4, "logistica": 4, "articulacion": 4, "promocion": 4},
		"version_formula": "v1",
	}
}

func TestStagedInventoryClosureCannotBeReplacedOrOmitted(t *testing.T) {
	cfg := application.InventoryClosurePolicy{Version: "prueba-cierre-v1", Text: "Solo para pruebas con datos ficticios.", Mode: "prueba"}
	h, _ := setupTestServerWithClosure(t, 1001, cfg)
	owner := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	id := uuid.NewString()
	inventory := validClosingInventoryPayload()
	closure := func(offset int) map[string]any {
		t.Helper()
		img := image.NewRGBA(image.Rect(0, 0, 20, 20))
		for i := 2; i < 16; i++ {
			img.SetRGBA(i, i+offset, color.RGBA{A: 255})
		}
		var pngData bytes.Buffer
		if err := png.Encode(&pngData, img); err != nil {
			t.Fatal(err)
		}
		return map[string]any{
			"autoriza_datos": true, "autoriza_imagen": true, "version_terminos": cfg.Version,
			"firma_data_url": "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngData.Bytes()),
		}
	}
	check := func(name string, want int) {
		t.Helper()
		data, _ := json.Marshal(inventory)
		req := httptest.NewRequest(http.MethodPut, "/api/v1/sync/establishments/"+id+"/staging", bytes.NewReader(data))
		req.Header.Set("Authorization", "Bearer "+owner)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s: status %d (want %d): %s", name, rec.Code, want, rec.Body.String())
		}
	}
	inventory["cierre_autorizaciones"] = closure(1)
	check("new closure", http.StatusOK)
	delete(inventory, "cierre_autorizaciones")
	check("omitted closure", http.StatusConflict)
	inventory["cierre_autorizaciones"] = closure(2)
	check("different approved-version signature", http.StatusConflict)
	inventory["cierre_autorizaciones"] = closure(1)
	check("same closure retry", http.StatusOK)
}
