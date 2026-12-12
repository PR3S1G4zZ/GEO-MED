package domain

import (
	"context"
	"io"
	"time"

	"github.com/google/uuid"
)

// EstablishmentFilter defines search, territorial, and bounding-box filters.
type EstablishmentFilter struct {
	Query        string
	ComunaCodigo string
	BarrioCodigo string
	Estado       string
	BBox         *[4]float64 // [minLng, minLat, maxLng, maxLat]
	Limit        int
	Offset       int
}

// SyncStagingPayload holds validated metadata waiting for file completion & commit.
type SyncStagingPayload struct {
	EstablecimientoID uuid.UUID      `json:"establecimiento_id"`
	Nombre            string         `json:"nombre"`
	Responsable       string         `json:"responsable"`
	ComunaCodigo      string         `json:"comuna_codigo"`
	BarrioCodigo      *string        `json:"barrio_codigo"`
	Latitud           float64        `json:"latitud"`
	Longitud          float64        `json:"longitud"`
	PrecisionGPS      float64        `json:"precision_gps"`
	FechaCaptura      time.Time      `json:"fecha_captura"`
	Consentimiento    ConsentPayload `json:"consentimiento"`
	ExpectedFiles     ExpectedHashes `json:"expected_files"`
}

// ConsentPayload carries versioned acceptance metadata from device.
type ConsentPayload struct {
	Aceptado        bool      `json:"aceptado"`
	VersionTerminos string    `json:"version_terminos"`
	HashContenido   string    `json:"hash_contenido"`
	FechaAceptacion time.Time `json:"fecha_aceptacion"`
}

// ExpectedHashes stores client-computed SHA-256 digests for integrity verification.
type ExpectedHashes struct {
	FotografiaSHA256 string `json:"fotografia_sha256"`
	MiniaturaSHA256  string `json:"miniatura_sha256"`
	FirmaSHA256      string `json:"firma_sha256"`
}

// StagedFileInfo records an uploaded staged file waiting for atomic commit.
type StagedFileInfo struct {
	Tipo       string `json:"tipo"`
	StorageKey string `json:"storage_key"`
	MimeType   string `json:"mime_type"`
	Tamano     int64  `json:"tamano"`
	Checksum   string `json:"checksum"`
}

// SyncStagingRecord represents persisted staging state.
type SyncStagingRecord struct {
	EstablecimientoID uuid.UUID
	Payload           SyncStagingPayload
	UploadedFiles     map[string]StagedFileInfo
	CreadoPor         *uuid.UUID
}

// AdminMetrics summarizes operational status for the admin module.
type AdminMetrics struct {
	TotalActivos        int               `json:"total_activos"`
	TotalInactivos      int               `json:"total_inactivos"`
	Recientes7Dias      int               `json:"recientes_7_dias"`
	PendientesArcGIS    int               `json:"pendientes_arcgis"`
	ErroresSync         int               `json:"errores_sync"`
	PorTerritorio       []TerritoryMetric `json:"por_territorio"`
}

// TerritoryMetric counts establishments per comuna/corregimiento.
type TerritoryMetric struct {
	ComunaCodigo string `json:"comuna_codigo"`
	ComunaNombre string `json:"comuna_nombre"`
	Cantidad     int    `json:"cantidad"`
}

// EstablishmentUpdate defines editable administrative fields.
type EstablishmentUpdate struct {
	Nombre       *string `json:"nombre,omitempty"`
	Responsable  *string `json:"responsable,omitempty"`
	ComunaCodigo *string `json:"comuna_codigo,omitempty"`
	BarrioCodigo *string `json:"barrio_codigo,omitempty"`
	Estado       *string `json:"estado,omitempty"`
}

// GeospatialRepository abstracts persistence (PostGIS in Stage 1).
type GeospatialRepository interface {
	Ping(ctx context.Context) error
	GetCatalog(ctx context.Context) ([]ComunaCorregimiento, []Barrio, error)
	ValidateTerritory(ctx context.Context, comunaCodigo string, barrioCodigo *string) error

	ListPublic(ctx context.Context, filter EstablishmentFilter) ([]Establecimiento, int, error)
	GetPublicByID(ctx context.Context, id uuid.UUID) (*Establecimiento, error)

	ListAdmin(ctx context.Context, filter EstablishmentFilter) ([]AdminEstablecimiento, int, error)
	GetAdminByID(ctx context.Context, id uuid.UUID) (*AdminEstablecimiento, []AuditEntry, error)
	UpdateEstablishment(ctx context.Context, id uuid.UUID, patch EstablishmentUpdate, actorID uuid.UUID) (*AdminEstablecimiento, error)
	GetAdminMetrics(ctx context.Context) (AdminMetrics, error)
	ListSyncJobs(ctx context.Context, limit int) ([]SyncJob, error)
	RetrySyncJob(ctx context.Context, jobID uuid.UUID) (*SyncJob, error)

	GetByID(ctx context.Context, id uuid.UUID) (*Establecimiento, error)
	UpsertSyncStaging(ctx context.Context, payload SyncStagingPayload, actorID *uuid.UUID) (*SyncStagingRecord, error)
	RecordStagedFile(ctx context.Context, establecimientoID uuid.UUID, info StagedFileInfo) (*SyncStagingRecord, error)
	CommitStagedEstablishment(ctx context.Context, establecimientoID uuid.UUID, actorID *uuid.UUID) (*Establecimiento, bool, error)

	GetFileByID(ctx context.Context, archivoID uuid.UUID) (*Archivo, error)
}

// UserRepository abstracts user queries.
type UserRepository interface {
	FindByEmail(ctx context.Context, email string) (*User, error)
	FindByID(ctx context.Context, id uuid.UUID) (*User, error)
}

// FileStorage abstracts binary storage (local filesystem vs. S3-compatible / Supabase Storage).
type FileStorage interface {
	Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error
	Open(ctx context.Context, key string) (io.ReadCloser, error)
	Delete(ctx context.Context, key string) error
}

// FeatureExporter serializes establishments into interoperable GIS formats.
type FeatureExporter interface {
	ExportGeoJSON(establishments []Establecimiento) ([]byte, error)
	ExportEsriJSON(establishments []Establecimiento) ([]byte, error)
}

// ArcGISAddFeatureResult captures ArcGIS Online REST API addFeatures response items.
type ArcGISAddFeatureResult struct {
	ObjectID int64  `json:"objectId"`
	GlobalID string `json:"globalId,omitempty"`
	Success  bool   `json:"success"`
	Error    *struct {
		Code        int    `json:"code"`
		Description string `json:"description"`
	} `json:"error,omitempty"`
}

// ArcGISAttachmentResult captures ArcGIS Feature Service addAttachment response.
type ArcGISAttachmentResult struct {
	ObjectID int64 `json:"objectId"`
	Success  bool  `json:"success"`
}

// ArcGISClient abstracts Hosted Feature Layer and Attachment operations for Stage 2 migration.
type ArcGISClient interface {
	AddFeatures(ctx context.Context, establishments []Establecimiento) ([]ArcGISAddFeatureResult, error)
	AddAttachment(ctx context.Context, objectID int64, filename string, contentType string, r io.Reader) (*ArcGISAttachmentResult, error)
}
