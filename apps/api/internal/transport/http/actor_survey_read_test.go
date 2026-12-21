package http_test

import (
	"bytes"
	"context"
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
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type withActorSurvey struct {
	http.Handler
	survey domain.ActorSurvey
}

func (s withActorSurvey) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/staging") {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, "invalid test request", http.StatusBadRequest)
			return
		}
		body["encuesta_actor"] = s.survey
		data, _ := json.Marshal(body)
		q := httptest.NewRequest(r.Method, r.URL.String(), bytes.NewReader(data))
		q.Header = r.Header.Clone()
		r = q
	}
	s.Handler.ServeHTTP(w, r)
}

func TestCommittedActorSurveyReadOnlyEvidence(t *testing.T) {
	h, repo := setupTestServer(t, 1001)
	owner := loginAs(t, h, "recolector.demo@medellin.local", "Recolector2026!")
	admin := loginAs(t, h, "admin.demo@medellin.local", "AdminGeo2026!")
	otherID := uuid.New()
	// The account-management implementation additionally checks persisted session accounts.
	// Exercise record-level authorization with a real second collector when available.
	if creator, ok := any(repo).(interface {
		CreateCollector(context.Context, uuid.UUID, domain.User) (*domain.User, error)
	}); ok {
		actor, err := repo.FindByEmail(t.Context(), "admin.demo@medellin.local")
		if err != nil {
			t.Fatal(err)
		}
		account, err := creator.CreateCollector(t.Context(), actor.ID, domain.User{Email: "other-survey@example.invalid", Nombre: "Otra cuenta"})
		if err != nil {
			t.Fatal(err)
		}
		otherID = account.ID
	}
	other := signedTestToken(t, otherID, domain.RoleRecolector)
	img := image.NewRGBA(image.Rect(0, 0, 20, 20))
	for i := 2; i < 16; i++ {
		img.SetRGBA(i, i, color.RGBA{A: 255})
	}
	var signature bytes.Buffer
	if err := png.Encode(&signature, img); err != nil {
		t.Fatal(err)
	}
	no := false
	survey := domain.ActorSurvey{
		TipoActor: "Guía", TipoDocumento: "PA", NumeroDocumento: "1000123",
		Nombre: "Persona Ficticia QA", Respuestas: []int{1, 2, 3, 4, 5, 5, 4, 4},
		ValoracionGlobal: 4, Recomendacion: 3, AutorizaDatos: true, AutorizaImagen: &no,
		FirmaDataURL: "data:image/png;base64," + base64.StdEncoding.EncodeToString(signature.Bytes()),
	}
	id := uuid.New()
	res, raw, _ := syncInventoryFull(t, withActorSurvey{h, survey}, owner, id, "SEC-CUL", 4, 1)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("fixture create %d: %s", res.StatusCode, raw)
	}

	get := func(path, token string) *httptest.ResponseRecorder {
		q := httptest.NewRequest(http.MethodGet, "/api/v1"+path, nil)
		if token != "" {
			q.Header.Set("Authorization", "Bearer "+token)
		}
		out := httptest.NewRecorder()
		h.ServeHTTP(out, q)
		return out
	}
	path := "/inventory/" + id.String() + "/actor-survey"
	for _, tc := range []struct {
		role, tok string
		want      int
	}{
		{"owner collector", owner, http.StatusForbidden}, {"admin", admin, http.StatusOK},
		{"other collector", other, http.StatusForbidden}, {"public", "", http.StatusUnauthorized},
	} {
		t.Run(tc.role, func(t *testing.T) {
			for _, sub := range []string{"", "/signature"} {
				r := get(path+sub, tc.tok)
				if r.Code != tc.want {
					t.Fatalf("%q status=%d want=%d body=%s", sub, r.Code, tc.want, r.Body.String())
				}
				if !strings.Contains(r.Header().Get("Cache-Control"), "no-store") {
					t.Fatal("requires a no-store response")
				}
				if tc.want != http.StatusOK {
					if strings.Contains(r.Body.String(), survey.NumeroDocumento) || bytes.Equal(r.Body.Bytes(), signature.Bytes()) {
						t.Fatalf("unauthorized body contains evidence")
					}
					continue
				}
				if sub == "/signature" {
					if r.Header().Get("Content-Type") != "image/png" || !bytes.Equal(r.Body.Bytes(), signature.Bytes()) {
						t.Fatal("authorized signature differs")
					}
					continue
				}
				if !strings.Contains(r.Body.String(), survey.NumeroDocumento) || !strings.Contains(r.Body.String(), `"promedio":3.5`) || !strings.Contains(r.Body.String(), `"tiene_firma":true`) || strings.Contains(r.Body.String(), "firma_data_url") {
					t.Fatal("metadata differs or inlines signature")
				}
			}
		})
	}
	summary := get(path+"?summary=1", admin)
	if summary.Code != http.StatusOK || strings.TrimSpace(summary.Body.String()) != `{"tiene_firma":true}` ||
		!strings.Contains(summary.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("signature summary must contain only the confirmation bit and be private")
	}
	if otherSummary := get(path+"?summary=1", other); otherSummary.Code != http.StatusForbidden {
		t.Fatal("another collector must not see signature status")
	}

	for _, ordinary := range []struct{ path, token string }{
		{"/establishments/" + id.String() + "/public", ""}, {"/admin/establishments/" + id.String(), admin},
		{"/inventory/" + id.String(), owner},
	} {
		r := get(ordinary.path, ordinary.token)
		if r.Code != http.StatusOK || strings.Contains(r.Body.String(), survey.NumeroDocumento) {
			t.Fatalf("route %s leaks survey or failed: %d", ordinary.path, r.Code)
		}
	}
}
