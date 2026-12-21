package http_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	transport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
	"golang.org/x/crypto/bcrypt"
)

// flakyUsers simula la base: findErr reemplaza la respuesta de FindByID.
type flakyUsers struct {
	user    *domain.User
	findErr error
}

func (f *flakyUsers) FindByEmail(_ context.Context, email string) (*domain.User, error) {
	if f.user != nil && f.user.Email == email {
		return f.user, nil
	}
	return nil, domain.ErrNotFound
}

func (f *flakyUsers) FindByID(_ context.Context, id uuid.UUID) (*domain.User, error) {
	if f.findErr != nil {
		return nil, f.findErr
	}
	if f.user != nil && f.user.ID == id {
		return f.user, nil
	}
	return nil, domain.ErrNotFound
}

func TestRequireAuthSeparatesRevokedSessionsFromRepositoryFailures(t *testing.T) {
	hash, err := bcrypt.GenerateFromPassword([]byte("Clave-de-prueba-2026"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	users := &flakyUsers{user: &domain.User{
		ID: uuid.New(), Email: "persona@example.test", Nombre: "Persona", PasswordHash: string(hash),
		SessionVersion: 1, Rol: domain.RoleRecolector, Activo: true,
	}}
	auth := application.NewAuthService(users, "test-secret-32-or-more-characters", "test-file-secret-32-characters", 1)
	token, _, err := auth.Login(context.Background(), "persona@example.test", "Clave-de-prueba-2026")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	h := transport.RequireAuth(auth)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	call := func() int {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}

	if code := call(); code != http.StatusNoContent {
		t.Fatalf("valid session: status=%d, want 204", code)
	}
	users.findErr = errors.New("conexión rechazada")
	if code := call(); code != http.StatusServiceUnavailable {
		t.Fatalf("repository failure: status=%d, want 503 so the client keeps the session", code)
	}
	users.findErr = domain.ErrNotFound
	if code := call(); code != http.StatusUnauthorized {
		t.Fatalf("deleted account: status=%d, want 401", code)
	}
	users.findErr = nil
	users.user.SessionVersion = 2
	if code := call(); code != http.StatusUnauthorized {
		t.Fatalf("revoked session: status=%d, want 401", code)
	}
}
