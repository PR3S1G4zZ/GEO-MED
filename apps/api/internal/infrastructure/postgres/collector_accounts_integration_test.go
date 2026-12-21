//go:build integration

package postgres_test

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/postgres"
)

func TestPostgresCollectorAccountsAuditAndRevocation(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("TEST_DATABASE_URL debe configurarse")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	repo := postgres.NewRepository(pool)
	svc := application.NewCollectorAccounts(repo)
	auth := application.NewAuthService(repo, "test-secret-32-or-more-characters", "test-file-secret-32-characters", 1)
	suffix := uuid.NewString()
	adminID := uuid.New()
	_, err = pool.Exec(ctx, `INSERT INTO usuarios(id,email,nombre,password_hash,rol_codigo) VALUES($1,$2,'Admin QA','not-a-password','administrador')`, adminID, "admin-"+suffix+"@example.invalid")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		_, _ = pool.Exec(cleanup, `DELETE FROM auditoria_usuarios WHERE administrador_id=$1`, adminID)
		_, _ = pool.Exec(cleanup, `DELETE FROM usuarios WHERE id=$1 OR email=$2`, adminID, "recolector-"+suffix+"@example.invalid")
	}()
	email := "recolector-" + suffix + "@example.invalid"
	collector, password, err := svc.Create(ctx, adminID, "Recolector QA", email)
	if err != nil || collector.Rol != domain.RoleRecolector {
		t.Fatalf("create failed: %v", err)
	}
	if collector.PasswordHash != "" {
		t.Fatal("create includes hash")
	}
	if _, _, err := svc.Create(ctx, adminID, "Correo duplicado", strings.ToUpper(email)); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("duplicate: %v", err)
	}
	if _, err := svc.Update(ctx, adminID, adminID, "No permitido", email, false); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("modified admin: %v", err)
	}
	token, _, err := auth.Login(ctx, email, password)
	if err != nil {
		t.Fatal(err)
	}
	_, newPassword, err := svc.Reset(ctx, adminID, collector.ID)
	if err != nil || newPassword == password {
		t.Fatalf("reset failed: %v", err)
	}
	if _, err := auth.VerifyActiveToken(ctx, token); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatalf("old token valid: %v", err)
	}
	current, _, err := auth.Login(ctx, email, newPassword)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = svc.Update(ctx, adminID, collector.ID, "Recolector QA", email, false); err != nil {
		t.Fatal(err)
	}
	if _, err = svc.Update(ctx, adminID, collector.ID, "Recolector QA", email, true); err != nil {
		t.Fatal(err)
	}
	if _, err := auth.VerifyActiveToken(ctx, current); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatalf("reactivation resurrected a token: %v", err)
	}
	var mutations int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM auditoria_usuarios WHERE usuario_id=$1 AND administrador_id=$2`, collector.ID, adminID).Scan(&mutations); err != nil || mutations != 4 {
		t.Fatalf("expected audit per mutation; got %d: %v", mutations, err)
	}
}
