package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/config"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/arcgis"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/postgres"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
	httptransport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	if cfg.DatabaseURL == "" {
		log.Fatalf("DATABASE_URL es requerido para iniciar la API")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	cancel()
	if err != nil {
		log.Fatalf("database pool error: %v", err)
	}
	defer pool.Close()

	var fileStore domain.FileStorage
	switch cfg.StorageDriver {
	case "s3":
		fileStore = storage.NewS3CompatibleStorage(
			cfg.S3Endpoint,
			cfg.S3Bucket,
			cfg.S3Region,
			cfg.S3AccessKey,
			cfg.S3SecretKey,
		)
	default:
		fileStore, err = storage.NewLocalStorage(cfg.LocalStoragePath)
		if err != nil {
			log.Fatalf("local storage error: %v", err)
		}
	}

	repo := postgres.NewRepository(pool)
	authSvc := application.NewAuthService(repo, cfg.JWTSecret, cfg.FileSigningSecret, cfg.JWTTTLHours)
	syncSvc := application.NewSyncService(repo, fileStore, cfg.MaxUploadBytes, cfg.InventoryClosure)
	estSvc := application.NewEstablishmentService(repo, authSvc)
	exporter := arcgis.NewExporter()
	adminSvc := application.NewAdminService(repo, exporter)

	router := httptransport.NewRouter(httptransport.RouterDeps{
		Config:         cfg,
		Repo:           repo,
		Storage:        fileStore,
		Auth:           authSvc,
		Sync:           syncSvc,
		Establishments: estSvc,
		Admin:          adminSvc,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("GeoEstablecimientos API listening on :%s (env=%s, storage=%s)", cfg.Port, cfg.Env, cfg.StorageDriver)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server failed: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
