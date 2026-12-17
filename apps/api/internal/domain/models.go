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
	ErrNotFound           = errors.New("recurso no encontrado")
	ErrUnauthorized       = errors.New("no autenticado")
	ErrForbidden          = errors.New("permisos insuficientes")
	ErrValidation         = errors.New("error de validación")
	ErrInvalidTerritory   = errors.New("territorio o barrio inválido")
	ErrCodeRangeExhausted = errors.New("rango de códigos consecutivos agotado (9999)")
	ErrIncompleteUpload   = errors.New("carga incompleta de archivos requeridos")
	ErrChecksumMismatch   = errors.New("el hash SHA-256 del archivo no coincide")
	ErrConflict           = errors.New("conflicto de estado")
	ErrLastPhoto          = errors.New("el establecimiento debe conservar al menos una fotografía")
	ErrPhotoLimit         = errors.New("la galería admite máximo cinco fotografías")
	ErrImmutableClass     = errors.New("ruta y subruta no se pueden cambiar después de asignar el código")
)

const (
	RoleRecolector    = "recolector"
	RoleAdministrador = "administrador"

	EstadoActivo   = "activo"
	EstadoInactivo = "inactivo"

	TipoFotografia     = "fotografia"
	TipoMiniatura      = "miniatura"
	TipoFirma          = "firma"
	TipoFotoInventario = "fotografia_inventario"

	SectorDEP    = "DEP"
	SectorSECCUL = "SEC-CUL"
	SectorSECSOC = "SEC-SOC"
	SectorSECDEP = "SEC-DEP"

	PrioritizationFormulaV1     = "v1"
	PrioritizationIncluded      = "incluida"
	PrioritizationComplementary = "complementaria"
	PrioritizationInventoryOnly = "solo_inventario"

	MinCodigoForm = 1001
	MaxCodigoForm = 9999
)

var codigoPattern = regexp.MustCompile(`^[1-9][0-9]{3}$`)

// Role represents an authorization role.
type Role string

// User represents an authenticated system account.
type User struct {
	ID             uuid.UUID `json:"id"`
	Email          string    `json:"email"`
	Nombre         string    `json:"nombre"`
	PasswordHash   string    `json:"-"`
	SessionVersion int64     `json:"-"`
	Rol            string    `json:"rol"`
	Activo         bool      `json:"activo"`
	CreadoEn       time.Time `json:"creado_en"`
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
	ID                  uuid.UUID             `json:"id"`
	Codigo              string                `json:"codigo"`
	Nombre              string                `json:"nombre"`
	Responsable         string                `json:"responsable,omitempty"`
	ComunaCodigo        string                `json:"comuna_codigo"`
	ComunaNombre        string                `json:"comuna_nombre,omitempty"`
	BarrioCodigo        *string               `json:"barrio_codigo"`
	BarrioNombre        *string               `json:"barrio_nombre,omitempty"`
	Longitud            float64               `json:"longitud"`
	Latitud             float64               `json:"latitud"`
	PrecisionGPS        float64               `json:"precision_gps"`
	FechaCaptura        time.Time             `json:"fecha_captura"`
	FechaSincronizacion time.Time             `json:"fecha_sincronizacion"`
	CreadoPor           *uuid.UUID            `json:"creado_por,omitempty"`
	ActualizadoEn       time.Time             `json:"actualizado_en"`
	Estado              string                `json:"estado"`
	ArcGISObjectID      *int64                `json:"arcgis_object_id,omitempty"`
	ArcGISGlobalID      *uuid.UUID            `json:"arcgis_global_id,omitempty"`
	SectorCodigo        string                `json:"sector_codigo,omitempty"`
	Tipo                string                `json:"-"`
	Ruta                string                `json:"-"`
	Subruta             string                `json:"-"`
	GPS                 *GPSCapture           `json:"-"`
	Ficha               *FichaInventario      `json:"-"`
	Prioritization      *PrioritizationResult `json:"-"`
	FotografiaArchivoID *uuid.UUID            `json:"-"`
	MiniaturaArchivoID  *uuid.UUID            `json:"-"`
	PortadaFotoID       *uuid.UUID            `json:"-"`
	FirmaArchivoID      *uuid.UUID            `json:"-"`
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
	SectorCodigo        string    `json:"sector_codigo,omitempty"`
	Tipo                string    `json:"tipo,omitempty"`
	Ruta                string    `json:"ruta,omitempty"`
	Subruta             string    `json:"subruta,omitempty"`
}

// AdminEstablecimiento extends public info with restricted PII, consent, signature, and ArcGIS fields.
type AdminEstablecimiento struct {
	PublicEstablecimiento
	CreadoPor       *uuid.UUID                 `json:"creado_por,omitempty"`
	CreadoPorNombre string                     `json:"creado_por_nombre,omitempty"`
	SectorCodigo    string                     `json:"sector_codigo,omitempty"`
	GPS             *GPSCapture                `json:"gps,omitempty"`
	Ficha           *FichaInventario           `json:"ficha,omitempty"`
	Priorizaciones  []PrioritizationEvaluation `json:"priorizaciones,omitempty"`
	Fotografias     []InventoryPhoto           `json:"fotografias,omitempty"`
	Responsable     string                     `json:"responsable"`
	Consentimiento  *Consentimiento            `json:"consentimiento,omitempty"`
	FirmaURL        *string                    `json:"firma_url"`
	ArcGISObjectID  *int64                     `json:"arcgis_object_id,omitempty"`
	ArcGISGlobalID  *uuid.UUID                 `json:"arcgis_global_id,omitempty"`
	ActualizadoEn   time.Time                  `json:"actualizado_en"`
}

// GPSCapture records an actual browser geolocation result. A nil GPSCapture
// is valid for local drafts, but final inventory synchronization requires it.
type GPSCapture struct {
	Latitud      *float64  `json:"latitud"`
	Longitud     *float64  `json:"longitud"`
	PrecisionGPS *float64  `json:"precision_gps"`
	Metodo       string    `json:"metodo"`
	FechaCaptura time.Time `json:"fecha_captura"`
}

// FichaInventario contains private and operational fields visible only in
// administrator and owner projections. Names remain strings until official catalogs exist.
type FichaInventario struct {
	Ruta                        string                       `json:"ruta,omitempty"`
	Subruta                     string                       `json:"subruta,omitempty"`
	Tipo                        string                       `json:"tipo"`
	Descripcion                 string                       `json:"descripcion,omitempty"`
	Categoria                   string                       `json:"categoria,omitempty"`
	Direccion                   string                       `json:"direccion,omitempty"`
	BarrioVeredaTexto           string                       `json:"barrio_vereda_texto,omitempty"`
	ContactoPrivado             string                       `json:"contacto_privado,omitempty"`
	ResponsableNombre           string                       `json:"responsable_nombre,omitempty"`
	ResponsableCargo            string                       `json:"responsable_cargo,omitempty"`
	ResponsableTelefono         string                       `json:"responsable_telefono,omitempty"`
	ResponsableCorreo           string                       `json:"responsable_correo,omitempty"`
	FormalidadEstado            string                       `json:"formalidad_estado,omitempty"`
	RNTEstado                   string                       `json:"rnt_estado,omitempty"`
	RNT                         string                       `json:"rnt,omitempty"`
	Operacion                   string                       `json:"operacion,omitempty"`
	OperacionDetalle            *OperacionDetalle            `json:"operacion_detalle,omitempty"`
	Servicios                   string                       `json:"servicios,omitempty"`
	ServiciosDetalle            *ServiciosDetalle            `json:"servicios_detalle,omitempty"`
	Accesibilidad               string                       `json:"accesibilidad,omitempty"`
	AccesibilidadDetalle        *AccesibilidadDetalle        `json:"accesibilidad_detalle,omitempty"`
	Seguridad                   string                       `json:"seguridad,omitempty"`
	SeguridadDetalle            *SeguridadDetalle            `json:"seguridad_detalle,omitempty"`
	Sostenibilidad              string                       `json:"sostenibilidad,omitempty"`
	SostenibilidadDetalle       *SostenibilidadDetalle       `json:"sostenibilidad_detalle,omitempty"`
	Acuerdos                    string                       `json:"acuerdos,omitempty"`
	AcuerdosAutorizacionDetalle *AcuerdosAutorizacionDetalle `json:"acuerdos_autorizacion_detalle,omitempty"`
}

// PrioritizationScores is an input rubric. Pointer fields distinguish an
// omitted score from a valid zero score.
type PrioritizationScores struct {
	Pertinencia      *float64 `json:"pertinencia"`
	Accesibilidad    *float64 `json:"accesibilidad"`
	Sostenibilidad   *float64 `json:"sostenibilidad"`
	CalidadSeguridad *float64 `json:"calidad_seguridad"`
	Logistica        *float64 `json:"logistica"`
	Articulacion     *float64 `json:"articulacion"`
	Promocion        *float64 `json:"promocion"`
}

// PrioritizationResult is computed by the server using the immutable formula version.
type PrioritizationResult struct {
	VersionFormula string  `json:"version_formula"`
	PuntajeTotal   float64 `json:"puntaje_total"`
	Clasificacion  string  `json:"clasificacion"`
}

// PrioritizationEvaluation is an append-only historical evaluation.
type PrioritizationEvaluation struct {
	ID                uuid.UUID `json:"id"`
	EstablecimientoID uuid.UUID `json:"establecimiento_id"`
	PrioritizationScores
	PrioritizationResult
	Observaciones *PrioritizationObservations `json:"observaciones,omitempty"`
	UsuarioID     *uuid.UUID                  `json:"usuario_id,omitempty"`
	CreadoEn      time.Time                   `json:"creado_en"`
}

// InventoryPhotoManifest describes a client-generated, stable photo identity
// and its expected checksum while the establishment is staged.
type InventoryPhotoManifest struct {
	ID       uuid.UUID `json:"id"`
	Orden    int       `json:"orden"`
	SHA256   string    `json:"sha256"`
	MimeType string    `json:"mime_type,omitempty"`
	Size     int64     `json:"size,omitempty"`
}

// InventoryPhoto is an immutable photo in the inventory gallery. DownloadURL
// is populated only for administrator projections; StorageKey is never serialized.
type InventoryPhoto struct {
	ID                uuid.UUID  `json:"id"`
	EstablecimientoID uuid.UUID  `json:"establecimiento_id,omitempty"`
	Orden             int        `json:"orden"`
	MimeType          string     `json:"mime_type"`
	Size              int64      `json:"size"`
	SHA256            string     `json:"sha256"`
	EsPrivado         bool       `json:"es_privado"`
	DownloadURL       *string    `json:"download_url,omitempty"`
	StorageKey        string     `json:"-"`
	CreadoPor         *uuid.UUID `json:"creado_por,omitempty"`
	FechaCreacion     time.Time  `json:"fecha_creacion"`
	EliminadaEn       *time.Time `json:"eliminada_en,omitempty"`
	EliminadaPor      *uuid.UUID `json:"eliminada_por,omitempty"`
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
	ID                 uuid.UUID  `json:"id"`
	EstablecimientoID  uuid.UUID  `json:"establecimiento_id"`
	EstablecimientoCod string     `json:"establecimiento_codigo,omitempty"`
	EstablecimientoNom string     `json:"establecimiento_nombre,omitempty"`
	Destino            string     `json:"destino"`
	Estado             string     `json:"estado"`
	Intentos           int        `json:"intentos"`
	UltimoError        *string    `json:"ultimo_error,omitempty"`
	ProximoReintento   *time.Time `json:"proximo_reintento,omitempty"`
	CreadoEn           time.Time  `json:"creado_en"`
	ActualizadoEn      time.Time  `json:"actualizado_en"`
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

func ValidateSectorCode(code string) error {
	switch code {
	case SectorDEP, SectorSECCUL, SectorSECSOC, SectorSECDEP:
		return nil
	default:
		return fmt.Errorf("%w: sector_codigo inválido", ErrValidation)
	}
}

// ComputePrioritization validates the full rubric and returns the exact
// unrounded weighted value on a 0..100 scale. Each criterion is 0..5 and the
// weights sum to 100; division by 5 normalizes the maximum to 100.
func ComputePrioritization(scores PrioritizationScores, version string) (PrioritizationResult, error) {
	if version != PrioritizationFormulaV1 {
		return PrioritizationResult{}, fmt.Errorf("%w: versión de fórmula de priorización desconocida", ErrValidation)
	}
	weighted := 0.0
	items := []struct {
		name   string
		value  *float64
		weight float64
	}{
		{"pertinencia", scores.Pertinencia, 20},
		{"accesibilidad", scores.Accesibilidad, 15},
		{"sostenibilidad", scores.Sostenibilidad, 15},
		{"calidad_seguridad", scores.CalidadSeguridad, 15},
		{"logistica", scores.Logistica, 15},
		{"articulacion", scores.Articulacion, 10},
		{"promocion", scores.Promocion, 10},
	}
	for _, item := range items {
		if item.value == nil {
			return PrioritizationResult{}, fmt.Errorf("%w: falta el criterio %s", ErrValidation, item.name)
		}
		v := *item.value
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > 5 {
			return PrioritizationResult{}, fmt.Errorf("%w: el criterio %s debe estar entre 0 y 5", ErrValidation, item.name)
		}
		weighted += v * item.weight
	}
	total := weighted / 5
	classification := PrioritizationInventoryOnly
	if total >= 70 {
		classification = PrioritizationIncluded
	} else if total >= 50 {
		classification = PrioritizationComplementary
	}
	return PrioritizationResult{
		VersionFormula: version,
		PuntajeTotal:   total,
		Clasificacion:  classification,
	}, nil
}

// NormalizeText trims surrounding whitespace.
func NormalizeText(s string) string {
	return strings.TrimSpace(s)
}
