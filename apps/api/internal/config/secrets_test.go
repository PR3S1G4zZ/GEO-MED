package config

import (
	"strings"
	"testing"
)

func clearDeployEnv(t *testing.T) {
	t.Helper()
	for _, key := range []string{
		"API_ENV", "RAILWAY_ENVIRONMENT_NAME", "RAILWAY_ENVIRONMENT", "DATABASE_URL",
		"JWT_SECRET", "FILE_SIGNING_SECRET", "INVENTORY_CLOSURE_TEST",
		"INVENTORY_CLOSURE_TERMS_VERSION", "INVENTORY_CLOSURE_TERMS_TEXT",
	} {
		t.Setenv(key, "")
	}
}

func TestDefaultSecretsAllowedOnlyLocally(t *testing.T) {
	clearDeployEnv(t)
	if _, err := Load(); err != nil {
		t.Fatalf("local development must start with the default secrets: %v", err)
	}
}

func TestDeployedRailwayEnvironmentsRejectWeakSecrets(t *testing.T) {
	for _, railwayEnv := range []string{"Develop", "staging", "production"} {
		t.Run(railwayEnv, func(t *testing.T) {
			clearDeployEnv(t)
			t.Setenv("RAILWAY_ENVIRONMENT_NAME", railwayEnv)
			t.Setenv("DATABASE_URL", "postgres://fake.invalid/test")
			if _, err := Load(); err == nil {
				t.Fatal("default secrets must be rejected even when API_ENV is not production")
			}
			t.Setenv("JWT_SECRET", "CAMBIAR-"+strings.Repeat("a", 32))
			t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("b", 32))
			if _, err := Load(); err == nil {
				t.Fatal("placeholder JWT_SECRET must be rejected")
			}
			t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
			t.Setenv("FILE_SIGNING_SECRET", "corto")
			if _, err := Load(); err == nil {
				t.Fatal("short FILE_SIGNING_SECRET must be rejected")
			}
			t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("a", 32))
			if _, err := Load(); err == nil {
				t.Fatal("JWT_SECRET and FILE_SIGNING_SECRET must differ")
			}
			t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("b", 32))
			if _, err := Load(); err != nil {
				t.Fatalf("strong, distinct secrets must be accepted: %v", err)
			}
		})
	}
}

func TestLegacyRailwayEnvironmentVariableAlsoCounts(t *testing.T) {
	clearDeployEnv(t)
	t.Setenv("RAILWAY_ENVIRONMENT", "staging")
	if _, err := Load(); err == nil {
		t.Fatal("RAILWAY_ENVIRONMENT must also trigger the secrets check")
	}
}

func TestProductionRequiresDatabaseURL(t *testing.T) {
	clearDeployEnv(t)
	t.Setenv("RAILWAY_ENVIRONMENT_NAME", "production")
	t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
	t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("b", 32))
	if _, err := Load(); err == nil {
		t.Fatal("production must require DATABASE_URL")
	}
}
