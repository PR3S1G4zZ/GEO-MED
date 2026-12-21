package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	Port                 string
	Env                  string
	DatabaseURL          string
	JWTSecret            string
	JWTTTLHours          int
	CORSAllowedOrigins   []string
	MinGPSAccuracyMeters float64
	StrictGPSAccuracy    bool
	MaxUploadBytes       int64
	StorageDriver        string
	LocalStoragePath     string
	FileSigningSecret    string
	S3Endpoint           string
	S3Bucket             string
	S3Region             string
	S3AccessKey          string
	S3SecretKey          string
	ArcGISMode           string
	ArcGISPortalURL      string
	ArcGISFeatureURL     string
	InventoryClosure     domain.InventoryClosurePolicy
}

// Load parses environment variables and validates security invariants.
func Load() (Config, error) {
	env := getEnv("API_ENV", "development")
	cfg := Config{
		Port:                 getEnv("API_PORT", "8080"),
		Env:                  env,
		DatabaseURL:          getEnv("DATABASE_URL", ""),
		JWTSecret:            getEnv("JWT_SECRET", "dev-only-jwt-secret-change-in-production-2026"),
		JWTTTLHours:          getEnvInt("JWT_TTL_HOURS", 12),
		CORSAllowedOrigins:   splitCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:4173")),
		MinGPSAccuracyMeters: getEnvFloat("MIN_GPS_ACCURACY_METERS", 50.0),
		StrictGPSAccuracy:    getEnvBool("STRICT_GPS_ACCURACY", false),
		MaxUploadBytes:       int64(getEnvInt("MAX_UPLOAD_BYTES", 10*1024*1024)),
		StorageDriver:        getEnv("STORAGE_DRIVER", "local"),
		LocalStoragePath:     getEnv("LOCAL_STORAGE_PATH", "./storage"),
		FileSigningSecret:    getEnv("FILE_SIGNING_SECRET", "dev-only-file-secret-change-in-production-2026"),
		S3Endpoint:           getEnv("S3_ENDPOINT", ""),
		S3Bucket:             getEnv("S3_BUCKET", ""),
		S3Region:             getEnv("S3_REGION", "us-east-1"),
		S3AccessKey:          getEnv("S3_ACCESS_KEY", ""),
		S3SecretKey:          getEnv("S3_SECRET_KEY", ""),
		ArcGISMode:           getEnv("ARCGIS_MODE", "disabled"),
		ArcGISPortalURL:      getEnv("ARCGIS_PORTAL_URL", ""),
		ArcGISFeatureURL:     getEnv("ARCGIS_FEATURE_LAYER_URL", ""),
	}

	railwayEnvironment := strings.ToLower(getEnv("RAILWAY_ENVIRONMENT_NAME", getEnv("RAILWAY_ENVIRONMENT", "")))
	isProduction := strings.EqualFold(env, "production") || railwayEnvironment == "production" || railwayEnvironment == "producción"
	// Cualquier entorno desplegado en Railway (Develop, staging, producción) es
	// accesible desde internet, así que también exige secretos fuertes aunque
	// API_ENV se haya quedado en "development".
	isDeployed := isProduction || railwayEnvironment != ""

	if isProduction && cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL es obligatorio en producción")
	}
	if isDeployed {
		if insecureSecret(cfg.JWTSecret) {
			return Config{}, fmt.Errorf("JWT_SECRET inválido o inseguro para un entorno desplegado")
		}
		if insecureSecret(cfg.FileSigningSecret) {
			return Config{}, fmt.Errorf("FILE_SIGNING_SECRET inválido o inseguro para un entorno desplegado")
		}
		if cfg.JWTSecret == cfg.FileSigningSecret {
			return Config{}, fmt.Errorf("JWT_SECRET y FILE_SIGNING_SECRET deben ser distintos")
		}
	}

	version, content := getEnv("INVENTORY_CLOSURE_TERMS_VERSION", ""), getEnv("INVENTORY_CLOSURE_TERMS_TEXT", "")
	if version != "" || content != "" {
		if !domain.IsInventoryClosureVersion(version) || content == "" || len(content) > 16000 ||
			strings.HasPrefix(strings.ToLower(version), "prueba") || strings.Contains(strings.ToLower(version), "provisional") {
			return Config{}, fmt.Errorf("los términos oficiales de cierre requieren texto y versión aprobados")
		}
		cfg.InventoryClosure = domain.InventoryClosurePolicy{Version: version, Text: content, Mode: "oficial"}
	} else if !isProduction && getEnvBool("INVENTORY_CLOSURE_TEST", false) {
		cfg.InventoryClosure = domain.InventoryClosurePolicy{
			Version: domain.TestInventoryClosureVersion,
			Text:    "Ejemplo de autorización de tratamiento de datos y uso de imagen. Solo para pruebas con datos y firmas ficticios; no constituye un consentimiento institucional.",
			Mode:    "prueba",
		}
	}
	return cfg, nil
}

// insecureSecret rechaza secretos cortos o con los marcadores de ejemplo del repositorio.
func insecureSecret(secret string) bool {
	return len(secret) < 32 || strings.Contains(secret, "dev-only") || strings.Contains(secret, "CAMBIAR")
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}

func getEnvFloat(key string, fallback float64) float64 {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	f, err := strconv.ParseFloat(v, 64)
	if err != nil {
		return fallback
	}
	return f
}

func getEnvBool(key string, fallback bool) bool {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}

func splitCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
