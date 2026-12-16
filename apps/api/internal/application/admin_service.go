package application

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type AdminService struct {
	repo     domain.GeospatialRepository
	exporter domain.FeatureExporter
}

func NewAdminService(repo domain.GeospatialRepository, exporter domain.FeatureExporter) *AdminService {
	return &AdminService{repo: repo, exporter: exporter}
}

func (s *AdminService) GetMetrics(ctx context.Context) (domain.AdminMetrics, error) {
	return s.repo.GetAdminMetrics(ctx)
}

func (s *AdminService) ListSyncJobs(ctx context.Context, limit int) ([]domain.SyncJob, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	return s.repo.ListSyncJobs(ctx, limit)
}

func (s *AdminService) RetrySyncJob(ctx context.Context, jobID uuid.UUID) (*domain.SyncJob, error) {
	return s.repo.RetrySyncJob(ctx, jobID)
}

func (s *AdminService) ExportGeoJSON(ctx context.Context, filter domain.EstablishmentFilter) ([]byte, error) {
	filter.Limit = 5000
	items, _, err := s.repo.ListPublic(ctx, filter)
	if err != nil {
		return nil, err
	}
	return s.exporter.ExportGeoJSON(items)
}

func (s *AdminService) ExportEsriJSON(ctx context.Context, filter domain.EstablishmentFilter) ([]byte, error) {
	filter.Limit = 5000
	items, _, err := s.repo.ListPublic(ctx, filter)
	if err != nil {
		return nil, err
	}
	return s.exporter.ExportEsriJSON(items)
}

// ExportInventoryJSON produces the authorized administrative GeoJSON FeatureCollection
// containing full structured Annex A fields, latest Annex C scores, weighted subtotals,
// all 7 observations, and immutable creator attribution.
func (s *AdminService) ExportInventoryJSON(ctx context.Context, filter domain.EstablishmentFilter) ([]byte, error) {
	if filter.Limit <= 0 || filter.Limit > 5000 {
		filter.Limit = 5000
	}
	items, _, err := s.repo.ListAdmin(ctx, filter)
	if err != nil {
		return nil, err
	}

	type geoPoint struct {
		Type        string     `json:"type"`
		Coordinates [2]float64 `json:"coordinates"`
	}
	type geoFeature struct {
		Type       string         `json:"type"`
		ID         string         `json:"id"`
		Geometry   geoPoint       `json:"geometry"`
		Properties map[string]any `json:"properties"`
	}
	type geoCollection struct {
		Type     string       `json:"type"`
		Features []geoFeature `json:"features"`
	}

	nullableString := func(s string) any {
		if s == "" {
			return nil
		}
		return s
	}

	features := make([]geoFeature, 0, len(items))
	for _, item := range items {
		if item.SectorCodigo == "" {
			continue
		}

		props := map[string]any{
			"establecimiento_uuid": item.ID.String(),
			"codigo":               item.Codigo,
			"nombre":               item.Nombre,
			"estado":               item.Estado,
			"sector_codigo":        item.SectorCodigo,
			"ruta":                 item.Ruta,
			"subruta":              item.Subruta,
			"tipo":                 item.Tipo,
			"comuna_codigo":        item.ComunaCodigo,
			"comuna_nombre":        item.ComunaNombre,
			"barrio_codigo":        item.BarrioCodigo,
			"barrio_nombre":        item.BarrioNombre,
			"precision_gps":        item.PrecisionGPS,
			"fecha_captura":        item.FechaCaptura.UTC().Format(time.RFC3339),
			"fecha_sincronizacion": item.FechaSincronizacion.UTC().Format(time.RFC3339),
			"actualizado_en":       item.ActualizadoEn.UTC().Format(time.RFC3339),
			"gps":                  item.GPS,
			"creado_por":           item.CreadoPor,
			"creado_por_nombre":    nullableString(item.CreadoPorNombre),
			"responsable":          nullableString(item.Responsable),
			"fotografias_count":    len(item.Fotografias),
		}

		if item.Ficha != nil {
			f := item.Ficha
			props["responsable_nombre"] = nullableString(f.ResponsableNombre)
			props["responsable_cargo"] = nullableString(f.ResponsableCargo)
			props["responsable_telefono"] = nullableString(f.ResponsableTelefono)
			props["responsable_correo"] = nullableString(f.ResponsableCorreo)
			props["formalidad_estado"] = nullableString(f.FormalidadEstado)
			props["rnt_estado"] = nullableString(f.RNTEstado)
			props["rnt"] = nullableString(f.RNT)
			props["descripcion"] = nullableString(f.Descripcion)
			props["categoria"] = nullableString(f.Categoria)
			props["direccion"] = nullableString(f.Direccion)
			props["barrio_vereda_texto"] = nullableString(f.BarrioVeredaTexto)
			props["contacto_privado"] = nullableString(f.ContactoPrivado)
			props["operacion"] = nullableString(f.Operacion)
			props["operacion_detalle"] = f.OperacionDetalle
			props["servicios"] = nullableString(f.Servicios)
			props["servicios_detalle"] = f.ServiciosDetalle
			props["accesibilidad"] = nullableString(f.Accesibilidad)
			props["accesibilidad_detalle"] = f.AccesibilidadDetalle
			props["seguridad"] = nullableString(f.Seguridad)
			props["seguridad_detalle"] = f.SeguridadDetalle
			props["sostenibilidad"] = nullableString(f.Sostenibilidad)
			props["sostenibilidad_detalle"] = f.SostenibilidadDetalle
			props["acuerdos"] = nullableString(f.Acuerdos)
			props["acuerdos_autorizacion_detalle"] = f.AcuerdosAutorizacionDetalle
		}

		if latest, ok := selectLatestEvaluation(item.Priorizaciones); ok {
			subtotals, subErr := domain.ComputePrioritizationSubtotals(latest.PrioritizationScores)
			obs := latest.Observaciones
			obsMap := map[string]any{
				"pertinencia":       nil,
				"accesibilidad":     nil,
				"sostenibilidad":    nil,
				"calidad_seguridad": nil,
				"logistica":         nil,
				"articulacion":      nil,
				"promocion":         nil,
			}
			if obs != nil {
				obsMap["pertinencia"] = obs.Pertinencia
				obsMap["accesibilidad"] = obs.Accesibilidad
				obsMap["sostenibilidad"] = obs.Sostenibilidad
				obsMap["calidad_seguridad"] = obs.CalidadSeguridad
				obsMap["logistica"] = obs.Logistica
				obsMap["articulacion"] = obs.Articulacion
				obsMap["promocion"] = obs.Promocion
			}
			prioPayload := map[string]any{
				"version_formula": latest.VersionFormula,
				"puntaje_total":   latest.PuntajeTotal,
				"clasificacion":   latest.Clasificacion,
				"puntajes":        latest.PrioritizationScores,
				"observaciones":   obsMap,
				"usuario_id":      latest.UsuarioID,
				"creado_en":       latest.CreadoEn.UTC().Format(time.RFC3339),
			}
			if subErr == nil {
				prioPayload["subtotales"] = subtotals
			}
			props["priorizacion"] = prioPayload
		} else {
			props["priorizacion"] = nil
		}

		features = append(features, geoFeature{
			Type: "Feature",
			ID:   item.ID.String(),
			Geometry: geoPoint{
				Type:        "Point",
				Coordinates: [2]float64{item.Longitud, item.Latitud},
			},
			Properties: props,
		})
	}

	return json.MarshalIndent(geoCollection{
		Type:     "FeatureCollection",
		Features: features,
	}, "", "  ")
}

func selectLatestEvaluation(evals []domain.PrioritizationEvaluation) (domain.PrioritizationEvaluation, bool) {
	if len(evals) == 0 {
		return domain.PrioritizationEvaluation{}, false
	}
	latest := evals[0]
	for _, ev := range evals[1:] {
		if ev.CreadoEn.After(latest.CreadoEn) || ev.CreadoEn.Equal(latest.CreadoEn) {
			latest = ev
		}
	}
	return latest, true
}
