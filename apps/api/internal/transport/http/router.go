package http

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/config"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

const provisionalTermsText = "TEXTO PROVISIONAL DE DESARROLLO (sujeto a aprobación jurídica institucional): " +
	"En calidad de persona responsable o autorizada del establecimiento caracterizado, " +
	"autorizo el registro georreferenciado de la ubicación, la toma fotográfica exterior " +
	"del establecimiento y su uso con fines exclusivamente institucionales de inventario, " +
	"planeación territorial y consulta geográfica en Medellín y el corregimiento de Santa Elena. " +
	"La firma manuscrita capturada en pantalla constituye evidencia gráfica de aceptación y no " +
	"constituye por sí sola una firma digital certificada."

// RouterDeps groups injected application services and adapters.
type RouterDeps struct {
	Config         config.Config
	Repo           domain.GeospatialRepository
	Storage        domain.FileStorage
	Auth           *application.AuthService
	Sync           *application.SyncService
	Establishments *application.EstablishmentService
	Admin          *application.AdminService
}

// NewRouter builds the complete REST API router.
func NewRouter(deps RouterDeps) http.Handler {
	r := chi.NewRouter()
	limiter := NewRateLimiter(25, 60)
	guard := NewLoginGuard()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(SecurityHeaders)
	r.Use(limiter.Middleware)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   deps.Config.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-File-SHA256", "X-Replace-Photo-ID"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "establecimientos-api"})
		})

		api.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
			if deps.Repo == nil {
				writeError(w, http.StatusServiceUnavailable, "DB_NOT_READY", "Repositorio no inicializado")
				return
			}
			if err := deps.Repo.Ping(r.Context()); err != nil {
				writeError(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Base de datos no disponible")
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"status": "ready"})
		})

		api.Post("/auth/login", handleLogin(deps.Auth, guard))

		api.Get("/catalogs/territories", handleGetTerritories(deps.Repo))
		api.Get("/catalogs/consent-terms/current", handleCurrentTerms)
		api.Get("/catalogs/inventory-closure/current", handleCurrentInventoryClosure(deps.Config.InventoryClosure))
		api.With(actorSurveyNoStore, RequireAuth(deps.Auth), RequireRole(domain.RoleAdministrador)).
			Get("/admin/establishments/{id}/closing-signature", handleReadInventoryClosingSignature(deps.Repo))

		api.Group(func(surveyGroup chi.Router) {
			// Anexo B (encuesta del actor) is administrator-only until its second phase is defined.
			surveyGroup.Use(actorSurveyNoStore, RequireAuth(deps.Auth), RequireRole(domain.RoleAdministrador))
			surveyGroup.Get("/inventory/{id}/actor-survey", handleReadActorSurvey(deps.Repo, false))
			surveyGroup.Get("/inventory/{id}/actor-survey/signature", handleReadActorSurvey(deps.Repo, true))
		})
		api.Group(func(myInventory chi.Router) {
			myInventory.Use(actorSurveyNoStore, RequireAuth(deps.Auth), RequireRole(domain.RoleRecolector))
			myInventory.Get("/inventory/mine", handleCollectorInventory(deps.Repo))
		})

		// Public exploration endpoints (strictly omit responsable, consent, signature)
		api.Get("/establishments", handleListPublic(deps.Establishments))
		api.Get("/establishments/{id}/public", handleGetPublic(deps.Establishments))
		api.Get("/establishments/{id}/cover/{photoId}", handleGetPublicCover(deps.Repo, deps.Storage))
		api.Get("/files/public/{archivoId}", handleGetPublicFile(deps.Repo, deps.Storage))

		// Signed or administrator-authenticated private signature download
		api.Get("/files/private/{archivoId}", handleGetPrivateFile(deps.Auth, deps.Repo, deps.Storage))

		// Authenticated routes (Recolector + Administrador)
		api.Group(func(authGroup chi.Router) {
			authGroup.Use(RequireAuth(deps.Auth))

			authGroup.Get("/auth/me", func(w http.ResponseWriter, r *http.Request) {
				claims := ClaimsFromContext(r.Context())
				writeJSON(w, http.StatusOK, map[string]any{
					"id":     claims.UserID,
					"email":  claims.Email,
					"nombre": claims.Nombre,
					"rol":    claims.Rol,
				})
			})

			authGroup.Post("/auth/password", handleChangePassword(deps.Auth, guard))

			// Sync endpoints
			authGroup.With(RequireRole(domain.RoleRecolector, domain.RoleAdministrador)).Put(
				"/sync/establishments/{id}/staging",
				handleUpsertStaging(deps.Sync),
			)
			authGroup.With(RequireRole(domain.RoleRecolector, domain.RoleAdministrador)).Put(
				"/sync/establishments/{id}/files/{tipo}",
				handleUploadStagedFile(deps.Sync, deps.Config.MaxUploadBytes),
			)
			authGroup.With(RequireRole(domain.RoleRecolector, domain.RoleAdministrador)).Put(
				"/sync/establishments/{id}/files/fotografias/{photoId}",
				handleUploadStagedInventoryPhoto(deps.Sync, deps.Config.MaxUploadBytes),
			)
			authGroup.With(RequireRole(domain.RoleRecolector, domain.RoleAdministrador)).Post(
				"/sync/establishments/{id}/commit",
				handleCommitStaging(deps.Sync),
			)

			// Owners can inspect their committed inventory. Only administrators can change it.
			inventoryGroup := authGroup.With(RequireRole(domain.RoleRecolector, domain.RoleAdministrador))
			inventoryGroup.Get("/inventory/{id}", handleInventoryDetail(deps.Establishments))
			adminInventoryGroup := authGroup.With(RequireRole(domain.RoleAdministrador))
			adminInventoryGroup.Patch("/inventory/{id}", handleInventoryPatch(deps.Establishments))
			adminInventoryGroup.Put("/inventory/{id}/photos/order", handleInventoryPhotoReorder(deps.Establishments))
			adminInventoryGroup.Put("/inventory/{id}/photos/{photoId}", handleUploadInventoryPhoto(deps.Sync, deps.Config.MaxUploadBytes))
			adminInventoryGroup.Delete("/inventory/{id}/photos/{photoId}", handleDeleteInventoryPhoto(deps.Establishments))
			inventoryGroup.Get("/inventory/{id}/photos/{photoId}", handleGetInventoryPhoto(deps.Repo, deps.Storage))

			// Strict Administrator-only routes
			authGroup.Route("/admin", func(adminGroup chi.Router) {
				adminGroup.Use(RequireRole(domain.RoleAdministrador))
				if accounts, ok := deps.Repo.(domain.CollectorAccountRepository); ok {
					collectorAccounts := application.NewCollectorAccounts(accounts)
					registerCollectorAccounts(adminGroup, collectorAccounts)
					adminGroup.Get("/users/{id}/establishments", handleAdminCollectorInventory(deps.Repo, collectorAccounts))
					adminGroup.Get("/users/{id}/activity", handleAdminCollectorActivity(deps.Repo, collectorAccounts))
				}
				adminGroup.Get("/metrics", handleAdminMetrics(deps.Admin))
				adminGroup.Get("/establishments", handleAdminList(deps.Establishments))
				adminGroup.Get("/establishments/{id}", handleAdminDetail(deps.Establishments))
				adminGroup.Get("/establishments/{id}/photos/{photoId}", handleAdminGetInventoryPhoto(deps.Repo, deps.Storage))
				adminGroup.Patch("/establishments/{id}", handleAdminPatch(deps.Establishments))
				adminGroup.Get("/arcgis/jobs", handleAdminListJobs(deps.Admin))
				adminGroup.Post("/arcgis/jobs/{jobId}/retry", handleAdminRetryJob(deps.Admin))
				adminGroup.Get("/export/geojson", handleExportGeoJSON(deps.Admin))
				adminGroup.Get("/export/esri-json", handleExportEsriJSON(deps.Admin))
				adminGroup.Get("/export/inventory", handleExportInventoryJSON(deps.Admin))
			})
		})
	})

	return r
}

func handleLogin(auth *application.AuthService, guard *LoginGuard) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Cuerpo de solicitud inválido")
			return
		}
		ip := clientIP(r)
		if wait, blocked := guard.Blocked(ip, req.Email); blocked {
			writeTooManyAttempts(w, wait)
			return
		}
		if !validLoginShape(req.Email, req.Password) {
			guard.Fail(ip, req.Email)
			writeError(w, http.StatusBadRequest, "INVALID_CREDENTIALS_FORMAT", "Revisa el formato del correo y de la contraseña")
			return
		}
		token, user, err := auth.Login(r.Context(), req.Email, req.Password)
		if err != nil {
			if errors.Is(err, domain.ErrUnauthorized) {
				guard.Fail(ip, req.Email)
			}
			mapDomainError(w, err)
			return
		}
		guard.Succeed(req.Email)
		writeJSON(w, http.StatusOK, map[string]any{
			"token": token,
			"user":  user,
		})
	}
}

func handleChangePassword(auth *application.AuthService, guard *LoginGuard) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Current string `json:"actual"`
			Next    string `json:"nueva"`
		}
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Cuerpo de solicitud inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		ip, key := clientIP(r), "clave:"+claims.UserID.String()
		if wait, blocked := guard.Blocked(ip, key); blocked {
			writeTooManyAttempts(w, wait)
			return
		}
		token, user, err := auth.ChangePassword(r.Context(), claims.UserID, req.Current, req.Next)
		if errors.Is(err, application.ErrWrongPassword) {
			guard.Fail(ip, key)
			writeError(w, http.StatusUnprocessableEntity, "WRONG_PASSWORD", err.Error())
			return
		}
		if err != nil {
			mapDomainError(w, err)
			return
		}
		guard.Succeed(key)
		writeJSON(w, http.StatusOK, map[string]any{"token": token, "user": user})
	}
}

// clientIP devuelve la IP que dejó middleware.RealIP. Solo es confiable si el
// proxy delantero descarta True-Client-IP y fija X-Real-IP (ver nginx.conf).
func clientIP(r *http.Request) string {
	if ip, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return ip
	}
	return r.RemoteAddr
}

func validLoginShape(email, password string) bool {
	email = strings.TrimSpace(email)
	return email != "" && len(email) <= 254 && password != "" && len(password) <= 128 &&
		!strings.ContainsFunc(email, unicode.IsControl)
}

func writeTooManyAttempts(w http.ResponseWriter, wait time.Duration) {
	minutes := int(math.Ceil(wait.Minutes()))
	if minutes < 1 {
		minutes = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	writeError(w, http.StatusTooManyRequests, "TOO_MANY_ATTEMPTS",
		fmt.Sprintf("Demasiados intentos fallidos. Intenta de nuevo en %d min.", minutes))
}

func handleGetTerritories(repo domain.GeospatialRepository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if repo != nil {
			comunas, barrios, err := repo.GetCatalog(r.Context())
			if err == nil && len(comunas) > 0 {
				writeJSON(w, http.StatusOK, map[string]any{
					"comunas_corregimientos": comunas,
					"barrios":                barrios,
				})
				return
			}
		}
		comunas, barrios, err := domain.OfficialMedellinCatalog()
		if err != nil {
			writeError(w, http.StatusInternalServerError, "CATALOG_ERROR", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"comunas_corregimientos": comunas,
			"barrios":                barrios,
		})
	}
}

func handleCurrentTerms(w http.ResponseWriter, _ *http.Request) {
	sum := sha256.Sum256([]byte(provisionalTermsText))
	writeJSON(w, http.StatusOK, map[string]any{
		"version":        "v1.0-provisional",
		"is_provisional": true,
		"text":           provisionalTermsText,
		"hash_contenido": hex.EncodeToString(sum[:]),
	})
}

func handleListPublic(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		filter, err := parseFilter(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_FILTER", err.Error())
			return
		}
		items, total, err := svc.ListPublic(r.Context(), filter)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": total})
	}
}

func handleGetPublic(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		item, err := svc.GetPublicByID(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, item)
	}
}

func handleUpsertStaging(syncSvc *application.SyncService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		var payload domain.SyncStagingPayload
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256*1024)).Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Payload inválido")
			return
		}
		payload.EstablecimientoID = id
		claims := ClaimsFromContext(r.Context())
		var actorID *uuid.UUID
		if claims != nil {
			actorID = &claims.UserID
		}
		res, err := syncSvc.UpsertStaging(r.Context(), payload, actorID, claims.Rol)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, res)
	}
}

func handleUploadStagedFile(syncSvc *application.SyncService, maxBytes int64) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		tipo := chi.URLParam(r, "tipo")
		expectedSHA := strings.TrimSpace(r.Header.Get("X-File-SHA256"))

		r.Body = http.MaxBytesReader(w, r.Body, maxBytes+1024*1024)
		if err := r.ParseMultipartForm(maxBytes + 512*1024); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_MULTIPART", "Archivo demasiado grande o formulario inválido")
			return
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			writeError(w, http.StatusBadRequest, "FILE_REQUIRED", "Campo 'file' obligatorio")
			return
		}
		defer file.Close()

		claims := ClaimsFromContext(r.Context())
		var actorID *uuid.UUID
		if claims != nil {
			actorID = &claims.UserID
		}
		info, err := syncSvc.UploadStagedFile(r.Context(), id, tipo, expectedSHA, actorID, claims.Rol, file)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		response := map[string]any{
			"tipo": info.Tipo, "mime_type": info.MimeType,
			"tamano": info.Tamano, "checksum": info.Checksum,
		}
		if info.ID != nil {
			response["id"] = info.ID
		}
		writeJSON(w, http.StatusOK, response)
	}
}

func handleUploadStagedInventoryPhoto(syncSvc *application.SyncService, maxBytes int64) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		establishmentID, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		expectedSHA := strings.TrimSpace(r.Header.Get("X-File-SHA256"))
		if expectedSHA == "" {
			writeError(w, http.StatusBadRequest, "CHECKSUM_REQUIRED", "X-File-SHA256 obligatorio")
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, maxBytes+1024*1024)
		if err := r.ParseMultipartForm(maxBytes + 512*1024); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_MULTIPART", "Archivo demasiado grande o formulario inválido")
			return
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			writeError(w, http.StatusBadRequest, "FILE_REQUIRED", "Campo 'file' obligatorio")
			return
		}
		defer file.Close()

		claims := ClaimsFromContext(r.Context())
		var actorID *uuid.UUID
		if claims != nil {
			actorID = &claims.UserID
		}
		info, err := syncSvc.UploadStagedInventoryPhoto(r.Context(), establishmentID, photoID, expectedSHA, actorID, claims.Rol, file)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"tipo": info.Tipo, "id": info.ID, "mime_type": info.MimeType,
			"tamano": info.Tamano, "checksum": info.Checksum,
		})
	}
}

func handleCommitStaging(syncSvc *application.SyncService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		var actorID *uuid.UUID
		if claims != nil {
			actorID = &claims.UserID
		}
		est, idempotent, err := syncSvc.Commit(r.Context(), id, actorID, claims.Rol)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		status := http.StatusCreated
		if idempotent {
			status = http.StatusOK
		}
		writeJSON(w, status, map[string]any{
			"establishment": est,
			"idempotent":    idempotent,
		})
	}
}

func handleInventoryDetail(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		item, err := svc.GetInventoryByID(r.Context(), id, &claims.UserID, claims.Rol)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"establishment": item})
	}
}

func handleInventoryPatch(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		var patch domain.InventoryUpdate
		decoder := json.NewDecoder(io.LimitReader(r.Body, 128*1024))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&patch); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Payload de edición inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		item, err := svc.UpdateInventory(r.Context(), id, patch, &claims.UserID, claims.Rol)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"establishment": item})
	}
}

func handleUploadInventoryPhoto(syncSvc *application.SyncService, maxBytes int64) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		expectedSHA := strings.TrimSpace(r.Header.Get("X-File-SHA256"))
		if expectedSHA == "" {
			writeError(w, http.StatusBadRequest, "CHECKSUM_REQUIRED", "X-File-SHA256 obligatorio")
			return
		}
		var replacePhotoID *uuid.UUID
		if raw := strings.TrimSpace(r.Header.Get("X-Replace-Photo-ID")); raw != "" {
			parsed, err := uuid.Parse(raw)
			if err != nil {
				writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía a reemplazar inválido")
				return
			}
			replacePhotoID = &parsed
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxBytes+1024*1024)
		if err := r.ParseMultipartForm(maxBytes + 512*1024); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_MULTIPART", "Archivo demasiado grande o formulario inválido")
			return
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			writeError(w, http.StatusBadRequest, "FILE_REQUIRED", "Campo 'file' obligatorio")
			return
		}
		defer file.Close()
		claims := ClaimsFromContext(r.Context())
		photo, err := syncSvc.UploadInventoryPhoto(r.Context(), id, photoID, replacePhotoID, expectedSHA, &claims.UserID, claims.Rol, file)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, photo)
	}
}

func handleDeleteInventoryPhoto(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		if err := svc.DeleteInventoryPhoto(r.Context(), id, photoID, &claims.UserID, claims.Rol); err != nil {
			mapDomainError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func handleInventoryPhotoReorder(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		var payload struct {
			PhotoIDs []uuid.UUID `json:"photo_ids"`
		}
		decoder := json.NewDecoder(io.LimitReader(r.Body, 16*1024))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Orden de fotografías inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		photos, err := svc.ReorderInventoryPhotos(r.Context(), id, payload.PhotoIDs, &claims.UserID, claims.Rol)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"fotografias": photos})
	}
}

func handleGetInventoryPhoto(repo domain.GeospatialRepository, store domain.FileStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		if err := repo.CanManageEstablishment(r.Context(), id, &claims.UserID, claims.Rol == domain.RoleAdministrador); err != nil {
			mapDomainError(w, err)
			return
		}
		photo, err := repo.GetInventoryPhoto(r.Context(), id, photoID)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		reader, err := store.Open(r.Context(), photo.StorageKey)
		if err != nil {
			writeError(w, http.StatusNotFound, "FILE_NOT_FOUND", "Archivo no disponible en almacenamiento")
			return
		}
		defer reader.Close()
		w.Header().Set("Content-Type", photo.MimeType)
		w.Header().Set("Content-Length", strconv.FormatInt(photo.Size, 10))
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("Content-Disposition", "inline")
		w.WriteHeader(http.StatusOK)
		_, _ = io.Copy(w, reader)
	}
}

func handleGetPublicFile(repo domain.GeospatialRepository, store domain.FileStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "archivoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "ID inválido")
			return
		}
		f, err := repo.GetFileByID(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		if f.EsPrivado || f.Tipo == domain.TipoFirma {
			writeError(w, http.StatusForbidden, "PRIVATE_FILE", "La evidencia de firma es privada y no puede consultarse públicamente")
			return
		}
		streamFile(w, r, store, f)
	}
}

func handleGetPublicCover(repo domain.GeospatialRepository, store domain.FileStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		// Solo los establecimientos activos exponen su portada.
		if _, err := repo.GetPublicByID(r.Context(), id); err != nil {
			mapDomainError(w, err)
			return
		}
		photo, err := repo.GetInventoryPhoto(r.Context(), id, photoID)
		if err == nil && photo.EsPrivado {
			err = domain.ErrNotFound
		}
		if err != nil {
			mapDomainError(w, err)
			return
		}
		streamFile(w, r, store, &domain.Archivo{StorageKey: photo.StorageKey, MimeType: photo.MimeType})
	}
}
func handleGetPrivateFile(auth *application.AuthService, repo domain.GeospatialRepository, store domain.FileStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "archivoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "ID inválido")
			return
		}

		authorized := false
		exp := r.URL.Query().Get("exp")
		sig := r.URL.Query().Get("sig")
		if exp != "" && sig != "" && auth.VerifyPrivateFileSignature(id, exp, sig) {
			authorized = true
		} else if header := r.Header.Get("Authorization"); strings.HasPrefix(header, "Bearer ") {
			claims, err := auth.VerifyActiveToken(r.Context(), strings.TrimSpace(strings.TrimPrefix(header, "Bearer ")))
			if err != nil {
				writeError(w, http.StatusUnauthorized, "INVALID_TOKEN", "Autenticación requerida")
				return
			}
			if claims.Rol != domain.RoleAdministrador {
				writeError(w, http.StatusForbidden, "FORBIDDEN", "Solo personal administrador puede acceder a firmas privadas")
				return
			}
			authorized = true
		}

		if !authorized {
			writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Acceso restringido a usuarios autorizados o URL firmada válida")
			return
		}

		f, err := repo.GetFileByID(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		streamFile(w, r, store, f)
	}
}

func handleAdminGetInventoryPhoto(repo domain.GeospatialRepository, store domain.FileStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		establishmentID, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador UUID inválido")
			return
		}
		photoID, err := uuid.Parse(chi.URLParam(r, "photoId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "Identificador de fotografía inválido")
			return
		}
		photo, err := repo.GetInventoryPhoto(r.Context(), establishmentID, photoID)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		reader, err := store.Open(r.Context(), photo.StorageKey)
		if err != nil {
			writeError(w, http.StatusNotFound, "FILE_NOT_FOUND", "Archivo no disponible en almacenamiento")
			return
		}
		defer reader.Close()
		w.Header().Set("Content-Type", photo.MimeType)
		w.Header().Set("Cache-Control", "private, no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = io.Copy(w, reader)
	}
}

func streamFile(w http.ResponseWriter, r *http.Request, store domain.FileStorage, f *domain.Archivo) {
	rc, err := store.Open(r.Context(), f.StorageKey)
	if err != nil {
		writeError(w, http.StatusNotFound, "FILE_NOT_FOUND", "Archivo no disponible en almacenamiento")
		return
	}
	defer rc.Close()

	w.Header().Set("Content-Type", f.MimeType)
	if f.EsPrivado {
		w.Header().Set("Cache-Control", "private, no-store")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=86400")
	}
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, rc)
}

func handleAdminMetrics(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		m, err := svc.GetMetrics(r.Context())
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, m)
	}
}

func handleAdminList(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		filter, err := parseFilter(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_FILTER", err.Error())
			return
		}
		items, total, err := svc.ListAdmin(r.Context(), filter)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": total})
	}
}

func handleAdminDetail(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "UUID inválido")
			return
		}
		item, audit, err := svc.GetAdminByID(r.Context(), id)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"establishment": item,
			"audit":         audit,
		})
	}
}

func handleAdminPatch(svc *application.EstablishmentService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "UUID inválido")
			return
		}
		var patch domain.EstablishmentUpdate
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&patch); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_JSON", "Cuerpo inválido")
			return
		}
		claims := ClaimsFromContext(r.Context())
		updated, err := svc.UpdateAdmin(r.Context(), id, patch, claims.UserID)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, updated)
	}
}

func handleAdminListJobs(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		jobs, err := svc.ListSyncJobs(r.Context(), 100)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": jobs})
	}
}

func handleAdminRetryJob(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		jobID, err := uuid.Parse(chi.URLParam(r, "jobId"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_UUID", "UUID inválido")
			return
		}
		job, err := svc.RetrySyncJob(r.Context(), jobID)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, job)
	}
}

func handleExportGeoJSON(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		filter, err := parseFilter(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_FILTER", err.Error())
			return
		}
		data, err := svc.ExportGeoJSON(r.Context(), filter)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/geo+json; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="establecimientos-medellin.geojson"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	}
}

func handleExportEsriJSON(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		filter, err := parseFilter(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_FILTER", err.Error())
			return
		}
		data, err := svc.ExportEsriJSON(r.Context(), filter)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="establecimientos-medellin.esri.json"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	}
}

func handleExportInventoryJSON(svc *application.AdminService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		filter, err := parseFilter(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_FILTER", err.Error())
			return
		}
		data, err := svc.ExportInventoryJSON(r.Context(), filter)
		if err != nil {
			mapDomainError(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/geo+json; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="inventario-autorizado-medellin.geojson"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	}
}

func parseFilter(r *http.Request) (domain.EstablishmentFilter, error) {
	q := r.URL.Query()
	filter := domain.EstablishmentFilter{
		Query:        strings.TrimSpace(q.Get("q")),
		ComunaCodigo: strings.TrimSpace(q.Get("comuna")),
		BarrioCodigo: strings.TrimSpace(q.Get("barrio")),
		Estado:       strings.TrimSpace(q.Get("estado")),
	}
	if lim := q.Get("limit"); lim != "" {
		n, err := strconv.Atoi(lim)
		if err != nil {
			return filter, errors.New("limit inválido")
		}
		filter.Limit = n
	}
	if off := q.Get("offset"); off != "" {
		n, err := strconv.Atoi(off)
		if err != nil || n < 0 {
			return filter, errors.New("offset inválido")
		}
		filter.Offset = n
	}
	if bboxStr := strings.TrimSpace(q.Get("bbox")); bboxStr != "" {
		parts := strings.Split(bboxStr, ",")
		if len(parts) != 4 {
			return filter, errors.New("bbox debe tener 4 valores: minLng,minLat,maxLng,maxLat")
		}
		var box [4]float64
		for i, p := range parts {
			v, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
			if err != nil {
				return filter, errors.New("bbox contiene coordenadas inválidas")
			}
			box[i] = v
		}
		filter.BBox = &box
	}
	return filter, nil
}

func mapDomainError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrUnauthorized):
		writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", err.Error())
	case errors.Is(err, domain.ErrForbidden):
		writeError(w, http.StatusForbidden, "FORBIDDEN", err.Error())
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, http.StatusNotFound, "NOT_FOUND", err.Error())
	case errors.Is(err, domain.ErrLastPhoto):
		writeError(w, http.StatusConflict, "LAST_PHOTO", err.Error())
	case errors.Is(err, domain.ErrPhotoLimit):
		writeError(w, http.StatusConflict, "PHOTO_LIMIT", err.Error())
	case errors.Is(err, domain.ErrImmutableClass):
		writeError(w, http.StatusConflict, "CLASSIFICATION_IMMUTABLE", err.Error())
	case errors.Is(err, domain.ErrConflict):
		writeError(w, http.StatusConflict, "CONFLICT", err.Error())
	case errors.Is(err, domain.ErrCodeRangeExhausted):
		writeError(w, http.StatusConflict, "CODE_RANGE_EXHAUSTED", err.Error())
	case errors.Is(err, domain.ErrIncompleteUpload):
		writeError(w, http.StatusConflict, "INCOMPLETE_UPLOAD", err.Error())
	case errors.Is(err, domain.ErrChecksumMismatch):
		writeError(w, http.StatusUnprocessableEntity, "CHECKSUM_MISMATCH", err.Error())
	case errors.Is(err, domain.ErrInvalidTerritory), errors.Is(err, domain.ErrValidation):
		writeError(w, http.StatusUnprocessableEntity, "VALIDATION_ERROR", err.Error())
	default:
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Error interno del servidor")
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]any{
		"code":  code,
		"error": msg,
	})
}
