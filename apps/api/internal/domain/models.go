package domain

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Domain errors mapped cleanly to HTTP responses in the transport layer.
var (
	ErrNotFound            = errors.New("recurso no encontrado")
	ErrUnauthorized        = errors.New("no autenticado")
	ErrForbidden           = errors.New("permisos insuficientes")
	ErrValidation          = errors.New("error de validación")
	ErrInvalidTerritory    = errors.New("territorio o barrio inválido")
	ErrCodeRangeExhausted  = errors.New("rango de códigos consecutivos agotado (9999)")
	ErrIncompleteUpload    = errors.New("carga incompleta de archivos requeridos")
	ErrChecksumMismatch    = errors.New("el hash SHA-256 del archivo no coincide")
	ErrConflict            = errors.New("conflicto de estado")
)

const (
	RoleRecolector    = "recolector"
	RoleAdministrador = "administrador"

	EstadoActivo   = "activo"
	EstadoInactivo = "inactivo"

	TipoFotografia = "fotografia"
	TipoMiniatura  = "miniatura"
	TipoFirma      = "firma"

	MinCodigoForm = 1001
	MaxCodigoForm = 9999
)

var codigoPattern = regexp.MustCompile(`^[1-9][0-9]{3}$`)

// Role represents an authorization role.
type Role string

// User represents an authenticated system account.
type User struct {
	ID           uuid.UUID `json:"id"`
	Email        string    `json:"email"`
	Nombre       string    `json:"nombre"`
	PasswordHash string    `json:"-"`
	Rol          string    `json:"rol"`
	Activo       bool      `json:"activo"`
	CreadoEn     time.Time `json:"creado_en"`
}

// ComunaCorregimiento represents an official urban comuna or rural corregimiento in Medellín.
type ComunaCorregimiento struct {
	Codigo     string `json:"codigo"`
	Nombre     string `json:"nombre"`
	Tipo       string `json:"tipo"`
	Identifica string `json:"identifica"`
}

// Barrio represents an official urban neighborhood belonging to a comuna.
type Barrio struct {
	Codigo       string `json:"codigo"`
	ComunaCodigo string `json:"comuna_codigo"`
	Nombre       string `json:"nombre"`
	TipoOficial  string `json:"tipo_oficial"`
}

// Archivo represents file metadata stored outside relational JSON/columns.
type Archivo struct {
	ID                uuid.UUID `json:"id"`
	EstablecimientoID uuid.UUID `json:"establecimiento_id"`
	Tipo              string    `json:"tipo"`
	StorageKey        string    `json:"-"`
	MimeType          string    `json:"mime_type"`
	Tamano            int64     `json:"tamano"`
	Checksum          string    `json:"checksum"`
	EsPrivado         bool      `json:"es_privado"`
	FechaCreacion     time.Time `json:"fecha_creacion"`
}

// Consentimiento stores versioned copyright authorization metadata linked to a signature file.
type Consentimiento struct {
	ID                uuid.UUID `json:"id"`
	EstablecimientoID uuid.UUID `json:"establecimiento_id"`
	NombreFirmante    string    `json:"nombre_firmante"`
	Aceptado          bool      `json:"aceptado"`
	VersionTerminos   string    `json:"version_terminos"`
	HashContenido     string    `json:"hash_contenido"`
	FirmaArchivoID    uuid.UUID `json:"firma_archivo_id"`
	FechaAceptacion   time.Time `json:"fecha_aceptacion"`
}

// Establecimiento represents the canonical domain record.
// Public projections omit Responsable, Consentimiento, and Firma metadata.
type Establecimiento struct {
	ID                  uuid.UUID  `json:"id"`
	Codigo              string     `json:"codigo"`
	Nombre              string     `json:"nombre"`
	Responsable         string     `json:"responsable,omitempty"`
	ComunaCodigo        string     `json:"comuna_codigo"`
	ComunaNombre        string     `json:"comuna_nombre,omitempty"`
	BarrioCodigo        *string    `json:"barrio_codigo"`
	BarrioNombre        *string    `json:"barrio_nombre,omitempty"`
	Longitud            float64    `json:"longitud"`
	Latitud             float64    `json:"latitud"`
	PrecisionGPS        float64    `json:"precision_gps"`
	FechaCaptura        time.Time  `json:"fecha_captura"`
	FechaSincronizacion time.Time  `json:"fecha_sincronizacion"`
	CreadoPor           *uuid.UUID `json:"creado_por,omitempty"`
	ActualizadoEn       time.Time  `json:"actualizado_en"`
	Estado              string     `json:"estado"`
	ArcGISObjectID      *int64     `json:"arcgis_object_id,omitempty"`
	ArcGISGlobalID      *uuid.UUID `json:"arcgis_global_id,omitempty"`
	FotografiaArchivoID *uuid.UUID `json:"-"`
	MiniaturaArchivoID  *uuid.UUID `json:"-"`
	FirmaArchivoID      *uuid.UUID `json:"-"`
}

// PublicEstablecimiento is the safe public read projection (no PII, no signature, no consent).
type PublicEstablecimiento struct {
	ID                  uuid.UUID `json:"id"`
	Codigo              string    `json:"codigo"`
	Nombre              string    `json:"nombre"`
	ComunaCodigo        string    `json:"comuna_codigo"`
	ComunaNombre        string    `json:"comuna_nombre"`
	BarrioCodigo        *string   `json:"barrio_codigo"`
	BarrioNombre        *string   `json:"barrio_nombre"`
	Latitud             float64   `json:"latitud"`
	Longitud            float64   `json:"longitud"`
	PrecisionGPS        float64   `json:"precision_gps"`
	FechaCaptura        time.Time `json:"fecha_captura"`
	FechaSincronizacion time.Time `json:"fecha_sincronizacion"`
	Estado              string    `json:"estado"`
	FotografiaURL       *string   `json:"fotografia_url"`
	MiniaturaURL        *string   `json:"miniatura_url"`
}

// AdminEstablecimiento extends public info with restricted PII, consent, signature, and ArcGIS fields.
type AdminEstablecimiento struct {
	PublicEstablecimiento
	Responsable    string          `json:"responsable"`
	Consentimiento *Consentimiento `json:"consentimiento,omitempty"`
	FirmaURL       *string         `json:"firma_url"`
	ArcGISObjectID *int64          `json:"arcgis_object_id,omitempty"`
	ArcGISGlobalID *uuid.UUID      `json:"arcgis_global_id,omitempty"`
	ActualizadoEn  time.Time       `json:"actualizado_en"`
}

// AuditEntry logs mutations for institutional traceability.
type AuditEntry struct {
	ID                uuid.UUID  `json:"id"`
	EstablecimientoID uuid.UUID  `json:"establecimiento_id"`
	UsuarioID         *uuid.UUID `json:"usuario_id,omitempty"`
	UsuarioNombre     string     `json:"usuario_nombre,omitempty"`
	Accion            string     `json:"accion"`
	DetalleAnterior   any        `json:"detalle_anterior,omitempty"`
	DetalleNuevo      any        `json:"detalle_nuevo,omitempty"`
	CreadoEn          time.Time  `json:"creado_en"`
}

// SyncJob tracks external integration queue entries (ArcGIS Online in Stage 2).
type SyncJob struct {
	ID                uuid.UUID  `json:"id"`
	EstablecimientoID uuid.UUID  `json:"establecimiento_id"`
	EstablecimientoCod string    `json:"establecimiento_codigo,omitempty"`
	EstablecimientoNom string    `json:"establecimiento_nombre,omitempty"`
	Destino           string     `json:"destino"`
	Estado            string     `json:"estado"`
	Intentos          int        `json:"intentos"`
	UltimoError       *string    `json:"ultimo_error,omitempty"`
	ProximoReintento  *time.Time `json:"proximo_reintento,omitempty"`
	CreadoEn          time.Time  `json:"creado_en"`
	ActualizadoEn     time.Time  `json:"actualizado_en"`
}

// ValidateCoordinates enforces EPSG:4326 bounds and rejects invalid (0,0) / NaN points.
func ValidateCoordinates(lat, lng, precisionGPS float64) error {
	if math.IsNaN(lat) || math.IsInf(lat, 0) || math.IsNaN(lng) || math.IsInf(lng, 0) {
		return fmt.Errorf("%w: coordenadas numéricas inválidas", ErrValidation)
	}
	if lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		return fmt.Errorf("%w: coordenadas fuera de rango WGS84 (EPSG:4326)", ErrValidation)
	}
	if lat == 0 && lng == 0 {
		return fmt.Errorf("%w: coordenada nula (0, 0) no permitida", ErrValidation)
	}
	if math.IsNaN(precisionGPS) || math.IsInf(precisionGPS, 0) || precisionGPS < 0 {
		return fmt.Errorf("%w: precisión GPS inválida", ErrValidation)
	}
	return nil
}

// ValidateFormCode checks that an assigned code is a 4-digit string in [1001..9999].
func ValidateFormCode(code string) error {
	if !codigoPattern.MatchString(code) {
		return fmt.Errorf("%w: el código debe tener exactamente 4 dígitos", ErrValidation)
	}
	n, err := strconv.Atoi(code)
	if err != nil || n < MinCodigoForm || n > MaxCodigoForm {
		return fmt.Errorf("%w: el código debe estar entre 1001 y 9999", ErrValidation)
	}
	return nil
}

// NormalizeText trims surrounding whitespace.
func NormalizeText(s string) string {
	return strings.TrimSpace(s)
}
