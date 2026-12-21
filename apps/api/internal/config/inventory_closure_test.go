package config

import (
	"strings"
	"testing"

	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func TestInventoryClosurePolicyDefaultsOffAndTestNeverInProduction(t *testing.T) {
	t.Setenv("API_ENV", "development")
	t.Setenv("RAILWAY_ENVIRONMENT_NAME", "")
	t.Setenv("RAILWAY_ENVIRONMENT", "")
	t.Setenv("INVENTORY_CLOSURE_TEST", "")
	t.Setenv("INVENTORY_CLOSURE_TERMS_VERSION", "")
	t.Setenv("INVENTORY_CLOSURE_TERMS_TEXT", "")
	cfg, err := Load()
	if err != nil || cfg.InventoryClosure.Enabled() {
		t.Fatalf("closure must be disabled by default: %v", err)
	}
	t.Setenv("INVENTORY_CLOSURE_TEST", "true")
	cfg, err = Load()
	if err != nil || cfg.InventoryClosure.Version != domain.TestInventoryClosureVersion || cfg.InventoryClosure.Mode != "prueba" {
		t.Fatalf("explicit synthetic mode not recognized: %v", err)
	}
	t.Setenv("DATABASE_URL", "postgres://fake.invalid/test")
	t.Setenv("JWT_SECRET", strings.Repeat("x", 32))
	t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("y", 32))
	t.Setenv("RAILWAY_ENVIRONMENT_NAME", "Production")
	cfg, err = Load()
	if err != nil || cfg.InventoryClosure.Enabled() {
		t.Fatalf("synthetic mode must stay disabled in Railway Production: %v", err)
	}
	t.Setenv("API_ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://fake.invalid/test")
	t.Setenv("JWT_SECRET", strings.Repeat("x", 32))
	t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("y", 32))
	t.Setenv("RAILWAY_ENVIRONMENT_NAME", "")
	cfg, err = Load()
	if err != nil || cfg.InventoryClosure.Enabled() {
		t.Fatalf("synthetic mode must stay disabled in API production: %v", err)
	}
	t.Setenv("INVENTORY_CLOSURE_TERMS_VERSION", domain.TestInventoryClosureVersion)
	t.Setenv("INVENTORY_CLOSURE_TERMS_TEXT", "Texto institucional de ejemplo para la prueba de configuración")
	if _, err := Load(); err == nil {
		t.Fatal("the synthetic version cannot be used as official terms")
	}
	t.Setenv("INVENTORY_CLOSURE_TERMS_VERSION", "cierre-med-v2")
	cfg, err = Load()
	if err != nil || cfg.InventoryClosure.Mode != "oficial" || cfg.InventoryClosure.Version != "cierre-med-v2" {
		t.Fatalf("approved term configuration not recognized: %v", err)
	}
}
