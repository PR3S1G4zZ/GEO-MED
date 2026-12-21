package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func postJSON(h http.Handler, path, token, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/api/v1"+path, strings.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestLoginLocksAccountAfterRepeatedFailures(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	bad := `{"email":"recolector.demo@medellin.local","password":"incorrecta"}`
	for i := 0; i < 5; i++ {
		if w := postJSON(h, "/auth/login", "", bad); w.Code != 401 {
			t.Fatalf("intento %d: status=%d, want 401", i, w.Code)
		}
	}
	good := `{"email":"recolector.demo@medellin.local","password":"Recolector2026!"}`
	w := postJSON(h, "/auth/login", "", good)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("la cuenta debía bloquearse aun con clave correcta: status=%d retry=%q", w.Code, w.Header().Get("Retry-After"))
	}
	if w := postJSON(h, "/auth/login", "", `{"email":"admin.demo@medellin.local","password":"AdminGeo2026!"}`); w.Code != 200 {
		t.Fatalf("otra cuenta no debía verse afectada: %d", w.Code)
	}
}

func TestLoginRejectsMalformedCredentials(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	for name, body := range map[string]string{
		"correo vacío":        `{"email":"   ","password":"x"}`,
		"clave vacía":         `{"email":"a@b.co","password":""}`,
		"correo larguísimo":   `{"email":"` + strings.Repeat("a", 300) + `@b.co","password":"x"}`,
		"clave larguísima":    `{"email":"a@b.co","password":"` + strings.Repeat("p", 200) + `"}`,
		"carácter de control": `{"email":"a\u0000@b.co","password":"x"}`,
	} {
		if w := postJSON(h, "/auth/login", "", body); w.Code != 400 {
			t.Errorf("%s: status=%d, want 400", name, w.Code)
		}
	}
	if w := postJSON(h, "/auth/login", "", `{"email":"a@b.co","password":"x","rol":"administrador"}`); w.Code != 400 {
		t.Errorf("campos desconocidos: status=%d, want 400", w.Code)
	}
	// Texto con comillas o espacios es válido como dato: nunca llega a una consulta como código.
	if w := postJSON(h, "/auth/login", "", `{"email":"x' OR '1'='1","password":"' OR 1=1 --"}`); w.Code != 401 {
		t.Errorf("cadena tipo SQL: status=%d, want 401", w.Code)
	}
}

func TestChangeOwnPassword(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	old := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	change := func(token, body string) *httptest.ResponseRecorder { return postJSON(h, "/auth/password", token, body) }

	if w := change("", `{"actual":"a","nueva":"UnaClaveNueva2026"}`); w.Code != 401 {
		t.Fatalf("sin sesión: %d", w.Code)
	}
	if w := change(old, `{"actual":"equivocada","nueva":"UnaClaveNueva2026"}`); w.Code != 422 {
		t.Fatalf("clave actual incorrecta: %d", w.Code)
	}
	if w := change(old, `{"actual":"Recolector2026!","nueva":"corta"}`); w.Code != 422 {
		t.Fatalf("clave nueva corta: %d", w.Code)
	}
	if w := change(old, `{"actual":"Recolector2026!","nueva":"Recolector2026!"}`); w.Code != 422 {
		t.Fatalf("clave nueva igual a la actual: %d", w.Code)
	}

	w := change(old, `{"actual":"Recolector2026!","nueva":"UnaClaveNueva2026"}`)
	if w.Code != 200 {
		t.Fatalf("cambio válido: %d %s", w.Code, w.Body.String())
	}
	var res struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	if res.Token == "" {
		t.Fatal("debía devolver un token nuevo")
	}
	get := func(token string) int {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		return rec.Code
	}
	if get(old) != 401 {
		t.Error("el token anterior debía quedar invalidado")
	}
	if get(res.Token) != 200 {
		t.Error("el token nuevo debía funcionar")
	}
	if w := postJSON(h, "/auth/login", "", `{"email":"recolector.demo@medellin.local","password":"Recolector2026!"}`); w.Code != 401 {
		t.Errorf("la clave anterior ya no debía servir: %d", w.Code)
	}
	if w := postJSON(h, "/auth/login", "", `{"email":"recolector.demo@medellin.local","password":"UnaClaveNueva2026"}`); w.Code != 200 {
		t.Errorf("la clave nueva debía servir: %d", w.Code)
	}
}
