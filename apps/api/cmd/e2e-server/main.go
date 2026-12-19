// Command e2e-server runs the real Go HTTP API, Auth, LocalStorage, and ArcGIS Exporters
// backed by an in-memory ACID repository for automated Playwright E2E verification.
package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/config"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/arcgis"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/memory"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/storage"
	httptransport "github.com/medellin-pilot/establecimientos-api/internal/transport/http"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	if cfg.Env == "production" {
		log.Fatal("e2e-server no está permitido en producción")
	}

	tmpDir, err := os.MkdirTemp("", "geo-e2e-storage-*")
	if err != nil {
		log.Fatal(err)
	}
	defer os.RemoveAll(tmpDir)

	store, err := storage.NewLocalStorage(tmpDir)
	if err != nil {
		log.Fatal(err)
	}
	repo, err := memory.NewRepo(1001)
	if err != nil {
		log.Fatal(err)
	}

	auth := application.NewAuthService(repo, cfg.JWTSecret, cfg.FileSigningSecret, cfg.JWTTTLHours)
	syncSvc := application.NewSyncService(repo, store, cfg.MaxUploadBytes, cfg.InventoryClosure)
	estSvc := application.NewEstablishmentService(repo, auth)
	adminSvc := application.NewAdminService(repo, arcgis.NewExporter())

	router := httptransport.NewRouter(httptransport.RouterDeps{
		Config:         cfg,
		Repo:           repo,
		Storage:        store,
		Auth:           auth,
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
	}

	log.Printf("GeoEstablecimientos E2E server listening on :%s", cfg.Port)
	log.Fatal(srv.ListenAndServe())
}
