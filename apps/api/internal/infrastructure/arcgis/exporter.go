package arcgis

import (
	"encoding/json"
	"time"

	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// Exporter produces valid RFC 7946 GeoJSON and ArcGIS Online compatible Esri JSON FeatureSets.
// Public exports intentionally omit personal responsable & signature fields.
type Exporter struct{}

func NewExporter() *Exporter {
	return &Exporter{}
}

type GeoJSONFeatureCollection struct {
	Type     string           `json:"type"`
	Features []GeoJSONFeature `json:"features"`
}

type GeoJSONFeature struct {
	Type       string         `json:"type"`
	ID         string         `json:"id"`
	Geometry   GeoJSONPoint   `json:"geometry"`
	Properties map[string]any `json:"properties"`
}

type GeoJSONPoint struct {
	Type        string     `json:"type"`
	Coordinates [2]float64 `json:"coordinates"` // [longitude, latitude] per RFC 7946 & EPSG:4326
}

func (e *Exporter) ExportGeoJSON(establishments []domain.Establecimiento) ([]byte, error) {
	features := make([]GeoJSONFeature, 0, len(establishments))
	for _, est := range establishments {
		features = append(features, GeoJSONFeature{
			Type: "Feature",
			ID:   est.ID.String(),
			Geometry: GeoJSONPoint{
				Type:        "Point",
				Coordinates: [2]float64{est.Longitud, est.Latitud},
			},
			Properties: map[string]any{
				"establecimiento_uuid": est.ID.String(),
				"codigo":               est.Codigo,
				"nombre":               est.Nombre,
				"comuna_codigo":        est.ComunaCodigo,
				"comuna_nombre":        est.ComunaNombre,
				"barrio_codigo":        est.BarrioCodigo,
				"barrio_nombre":        est.BarrioNombre,
				"precision_gps":        est.PrecisionGPS,
				"fecha_captura":        est.FechaCaptura.UTC().Format(time.RFC3339),
				"estado":               est.Estado,
			},
		})
	}
	return json.MarshalIndent(GeoJSONFeatureCollection{
		Type:     "FeatureCollection",
		Features: features,
	}, "", "  ")
}

type EsriFeatureSet struct {
	GeometryType     string               `json:"geometryType"`
	SpatialReference EsriSpatialReference `json:"spatialReference"`
	Fields           []EsriField          `json:"fields"`
	Features         []EsriFeature        `json:"features"`
}

type EsriSpatialReference struct {
	WKID       int `json:"wkid"`
	LatestWKID int `json:"latestWkid"`
}

type EsriField struct {
	Name   string `json:"name"`
	Type   string `json:"type"`
	Alias  string `json:"alias"`
	Length int    `json:"length,omitempty"`
}

type EsriFeature struct {
	Geometry   EsriPoint      `json:"geometry"`
	Attributes map[string]any `json:"attributes"`
}

type EsriPoint struct {
	X                float64              `json:"x"`
	Y                float64              `json:"y"`
	SpatialReference EsriSpatialReference `json:"spatialReference"`
}

var defaultEsriFields = []EsriField{
	{Name: "OBJECTID", Type: "esriFieldTypeOID", Alias: "ObjectID"},
	{Name: "ESTABLECIMIENTO_UUID", Type: "esriFieldTypeGUID", Alias: "Identificador UUID", Length: 38},
	{Name: "CODIGO_FORMULARIO", Type: "esriFieldTypeString", Alias: "Código Formulario", Length: 4},
	{Name: "NOMBRE_ESTABLECIMIENTO", Type: "esriFieldTypeString", Alias: "Nombre", Length: 255},
	{Name: "COMUNA_CODIGO", Type: "esriFieldTypeString", Alias: "Código Comuna/Corregimiento", Length: 16},
	{Name: "COMUNA_NOMBRE", Type: "esriFieldTypeString", Alias: "Comuna o Corregimiento", Length: 150},
	{Name: "BARRIO_CODIGO", Type: "esriFieldTypeString", Alias: "Código Barrio", Length: 16},
	{Name: "BARRIO_NOMBRE", Type: "esriFieldTypeString", Alias: "Barrio", Length: 150},
	{Name: "PRECISION_GPS_M", Type: "esriFieldTypeDouble", Alias: "Precisión GPS (m)"},
	{Name: "FECHA_CAPTURA", Type: "esriFieldTypeDate", Alias: "Fecha de Captura"},
	{Name: "ESTADO", Type: "esriFieldTypeString", Alias: "Estado", Length: 32},
}

func (e *Exporter) ExportEsriJSON(establishments []domain.Establecimiento) ([]byte, error) {
	sr := EsriSpatialReference{WKID: 4326, LatestWKID: 4326}
	features := make([]EsriFeature, 0, len(establishments))
	for i, est := range establishments {
		var oid any = i + 1
		if est.ArcGISObjectID != nil {
			oid = *est.ArcGISObjectID
		}
		var barrioCod any
		if est.BarrioCodigo != nil {
			barrioCod = *est.BarrioCodigo
		}
		var barrioNom any
		if est.BarrioNombre != nil {
			barrioNom = *est.BarrioNombre
		}

		features = append(features, EsriFeature{
			Geometry: EsriPoint{
				X:                est.Longitud,
				Y:                est.Latitud,
				SpatialReference: sr,
			},
			Attributes: map[string]any{
				"OBJECTID":               oid,
				"ESTABLECIMIENTO_UUID":   "{" + est.ID.String() + "}",
				"CODIGO_FORMULARIO":      est.Codigo,
				"NOMBRE_ESTABLECIMIENTO": est.Nombre,
				"COMUNA_CODIGO":          est.ComunaCodigo,
				"COMUNA_NOMBRE":          est.ComunaNombre,
				"BARRIO_CODIGO":          barrioCod,
				"BARRIO_NOMBRE":          barrioNom,
				"PRECISION_GPS_M":        est.PrecisionGPS,
				"FECHA_CAPTURA":          est.FechaCaptura.UTC().UnixMilli(),
				"ESTADO":                 est.Estado,
			},
		})
	}

	return json.MarshalIndent(EsriFeatureSet{
		GeometryType:     "esriGeometryPoint",
		SpatialReference: sr,
		Fields:           defaultEsriFields,
		Features:         features,
	}, "", "  ")
}
