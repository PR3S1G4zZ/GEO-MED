package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestCollectorInventoryMineIncludesInactiveOwnRowsOnly(t *testing.T) {
	h, _ := setupTestServer(t, 1001)
	owner := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	admin := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	ownActive, ownInactive, others := uuid.New(), uuid.New(), uuid.New()
	for _, fixture := range []struct {
		id    uuid.UUID
		token string
	}{{ownActive, owner}, {ownInactive, owner}, {others, admin}} {
		res, _, _ := syncInventoryFull(t, h, fixture.token, fixture.id, "SEC-CUL", 4, 1)
		if res.StatusCode != http.StatusCreated {
			t.Fatalf("fixture commit %d", res.StatusCode)
		}
	}
	q := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/establishments/"+ownInactive.String(), strings.NewReader(`{"estado":"inactivo"}`))
	q.Header.Set("Authorization", "Bearer "+admin)
	x := httptest.NewRecorder()
	h.ServeHTTP(x, q)
	if x.Code != http.StatusOK {
		t.Fatalf("inactive fixture failed: %d %s", x.Code, x.Body.String())
	}

	get := func(path, token string, want int) *httptest.ResponseRecorder {
		q := httptest.NewRequest(http.MethodGet, "/api/v1"+path, nil)
		if token != "" {
			q.Header.Set("Authorization", "Bearer "+token)
		}
		r := httptest.NewRecorder()
		h.ServeHTTP(r, q)
		if r.Code != want {
			t.Fatalf("get %s returned %d, expected %d: %s", path, r.Code, want, r.Body.String())
		}
		return r
	}
	get("/inventory/mine", "", http.StatusUnauthorized)
	get("/inventory/mine", admin, http.StatusForbidden)
	get("/inventory/mine?limit=0", owner, http.StatusBadRequest)
	get("/inventory/mine?offset=-1", owner, http.StatusBadRequest)
	get("/establishments/"+ownInactive.String()+"/public", "", http.StatusNotFound)
	seen := map[string]string{}
	for i, offset := range []string{"0", "1"} {
		r := get("/inventory/mine?limit=1&offset="+offset+"&owner_id="+others.String(), owner, http.StatusOK)
		if !strings.Contains(r.Header().Get("Cache-Control"), "no-store") {
			t.Fatal("private list cacheable")
		}
		var page struct {
			Items []map[string]any
			Next  *int `json:"next_offset"`
		}
		if err := json.Unmarshal(r.Body.Bytes(), &page); err != nil || len(page.Items) != 1 || (i == 0 && (page.Next == nil || *page.Next != 1)) || (i == 1 && page.Next != nil) {
			t.Fatalf("wrong pagination: %s", r.Body.String())
		}
		row := page.Items[0]
		seen[row["id"].(string)] = row["estado"].(string)
		for k := range row {
			switch k {
			case "id", "codigo", "nombre", "estado", "sector_codigo", "fecha_captura":
			default:
				t.Fatalf("unexpected list field %s", k)
			}
		}
	}
	if len(seen) != 2 || seen[ownActive.String()] != "activo" || seen[ownInactive.String()] != "inactivo" {
		t.Fatalf("wrong owner/state projection: %v", seen)
	}
	const collectorID = "00000000-0000-4000-8000-000000000001"
	accountsPath := "/admin/users/" + collectorID + "/establishments"
	get(accountsPath, "", http.StatusUnauthorized)
	get(accountsPath, owner, http.StatusForbidden)
	get(accountsPath+"?limit=101", admin, http.StatusBadRequest)
	get("/admin/users/not-a-uuid/establishments", admin, http.StatusBadRequest)
	get("/admin/users/"+uuid.NewString()+"/establishments", admin, http.StatusNotFound)
	get("/admin/users/00000000-0000-4000-8000-000000000002/establishments", admin, http.StatusNotFound)
	activityPath := "/admin/users/" + collectorID + "/activity"
	get(activityPath, "", http.StatusUnauthorized)
	get(activityPath, owner, http.StatusForbidden)
	get(activityPath+"?limit=0", admin, http.StatusBadRequest)
	get("/admin/users/"+uuid.NewString()+"/activity", admin, http.StatusNotFound)
	if r := get(activityPath, admin, http.StatusOK); !strings.Contains(r.Body.String(), `"items":[]`) {
		t.Fatalf("activity must serialize an empty list: %s", r.Body.String())
	}
	endpoints := []string{"0", "1", "2"}
	seen = map[string]string{}
	for i, offset := range endpoints {
		r := get(accountsPath+"?limit=1&offset="+offset, admin, http.StatusOK)
		var page struct {
			Items []map[string]any
			Total int
		}
		if err := json.Unmarshal(r.Body.Bytes(), &page); err != nil || page.Total != 2 || page.Items == nil || i < 2 && len(page.Items) != 1 || i == 2 && len(page.Items) != 0 {
			t.Fatalf("invalid admin page %d: %s", i, r.Body.String())
		}
		if r.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("admin list cacheable")
		}
		for _, row := range page.Items {
			seen[row["id"].(string)] = row["estado"].(string)
			for k := range row {
				switch k {
				case "id", "codigo", "nombre", "estado", "sector_codigo", "fecha_captura":
				default:
					t.Fatalf("unexpected admin list field %s", k)
				}
			}
		}
	}
	if len(seen) != 2 || seen[ownActive.String()] != "activo" || seen[ownInactive.String()] != "inactivo" {
		t.Fatalf("invalid admin owner selection: %v", seen)
	}

}
