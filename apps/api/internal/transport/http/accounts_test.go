package http_test

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAdminCollectorAccounts(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	admin := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	collector := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	hit := func(method, path, token, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: status=%d, want=%d", method, path, w.Code, want)
		}
		return w
	}
	hit("GET", "/admin/collectors", collector, "", 403)
	hit("POST", "/admin/collectors", collector, `{"nombre":"No permitido","email":"forbidden@example.invalid"}`, 403)
	hit("POST", "/admin/collectors", admin, `{"nombre":"No permitido","email":"forbidden@example.invalid","rol":"administrador"}`, 400)
	hit("POST", "/admin/collectors", admin, `{"nombre":"Inválido","email":"no-es-correo"}`, 422)
	hit("POST", "/admin/collectors", admin, `{"nombre":"Caso duplicado","email":"RECOLECTOR.DEMO@MEDELLIN.LOCAL"}`, 409)
	const a = "/admin/collectors"
	create := hit("POST", a, admin, `{"nombre":"Recolector nuevo","email":"NUEVO@example.invalid"}`, 201)
	var response struct {
		User     struct{ ID, Email, Rol string } `json:"user"`
		Password string                          `json:"initial_password"`
	}
	if err := json.Unmarshal(create.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if response.User.ID == "" || response.User.Email != "nuevo@example.invalid" || response.User.Rol != "recolector" || len(response.Password) < 24 || create.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("missing secure collector registration")
	}
	list := hit("GET", a, admin, "", 200).Body.String()
	if strings.Contains(list, "admin.demo@") || strings.Contains(list, response.Password) || strings.Contains(list, "password") || !strings.Contains(list, response.User.ID) {
		t.Fatal("account list leaks privileged account/secret or omits collector")
	}
	exact := hit("GET", a+"?id="+response.User.ID, admin, "", 200)
	if !strings.Contains(exact.Body.String(), response.User.ID) ||
		strings.Contains(exact.Body.String(), "recolector.demo@") || strings.Contains(exact.Body.String(), "password") {
		t.Fatal("exact lookup returned the wrong account set")
	}
	hit("GET", a+"?id="+response.User.ID, collector, "", 403)
	hit("GET", a+"?id=invalid", admin, "", 400)
	for _, privateID := range []string{"00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000009999"} {
		if hidden := hit("GET", a+"?id="+privateID, admin, "", 200).Body.String(); !strings.Contains(hidden, `"items":[]`) {
			t.Fatal("exact lookup leaks non-collector account")
		}
	}
	oldToken := loginAs(t, h, response.User.Email, response.Password)
	path := a + "/" + response.User.ID
	hit("PATCH", a+"/00000000-0000-4000-8000-000000000002", admin, `{"nombre":"No permitido","email":"root@example.invalid","activo":true}`, 404)
	hit("PATCH", path, admin, `{"nombre":"Nombre actualizado","email":"nuevo@example.invalid","activo":true}`, 200)
	if !strings.Contains(hit("GET", "/auth/me", oldToken, "", 200).Body.String(), "Nombre actualizado") {
		t.Fatal("stale account name")
	}
	reset := hit("POST", path+"/reset-password", admin, "", 200)
	var resetResponse struct {
		Password string `json:"initial_password"`
	}
	if err := json.Unmarshal(reset.Body.Bytes(), &resetResponse); err != nil {
		t.Fatal(err)
	}
	if resetResponse.Password == response.Password || len(resetResponse.Password) < 24 {
		t.Fatal("reset did not generate unique credential")
	}
	hit("GET", "/auth/me", oldToken, "", 401)
	oldLogin, _ := json.Marshal(map[string]string{"email": response.User.Email, "password": response.Password})
	hit("POST", "/auth/login", "", string(oldLogin), 401)
	nextToken := loginAs(t, h, response.User.Email, resetResponse.Password)
	hit("PATCH", path, admin, `{"nombre":"Nombre actualizado","email":"nuevo@example.invalid","activo":false}`, 200)
	hit("GET", "/auth/me", nextToken, "", 401)
	hit("PATCH", path, admin, `{"nombre":"Nombre actualizado","email":"nuevo@example.invalid","activo":true}`, 200)
	hit("GET", "/auth/me", nextToken, "", 401)
}
