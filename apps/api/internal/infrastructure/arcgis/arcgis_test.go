package arcgis

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func sampleEstablishment() domain.Establecimiento {
	barrioCod := "1419"
	barrioNom := "Manila"
	return domain.Establecimiento{
		ID:           uuid.MustParse("11111111-1111-4111-8111-111111111111"),
		Codigo:       "1001",
		Nombre:       "Café Mirador",
		Responsable:  "Persona Privada Secreta",
		ComunaCodigo: "14",
		ComunaNombre: "El Poblado",
		BarrioCodigo: &barrioCod,
		BarrioNombre: &barrioNom,
		Longitud:     -75.5712,
		Latitud:      6.2104,
		PrecisionGPS: 7.5,
		FechaCaptura: time.Date(2026, 12, 12, 15, 0, 0, 0, time.UTC),
		Estado:       domain.EstadoActivo,
	}
}

func TestExportGeoJSONAndEsriJSON(t *testing.T) {
	exp := NewExporter()
	est := sampleEstablishment()

	geoRaw, err := exp.ExportGeoJSON([]domain.Establecimiento{est})
	if err != nil {
		t.Fatalf("geojson export failed: %v", err)
	}
	if strings.Contains(string(geoRaw), "Persona Privada Secreta") {
		t.Fatalf("public GeoJSON export must never leak responsable PII")
	}

	var geo GeoJSONFeatureCollection
	if err := json.Unmarshal(geoRaw, &geo); err != nil {
		t.Fatal(err)
	}
	if geo.Type != "FeatureCollection" || len(geo.Features) != 1 {
		t.Fatalf("unexpected geojson structure")
	}
	coords := geo.Features[0].Geometry.Coordinates
	if coords[0] != -75.5712 || coords[1] != 6.2104 {
		t.Fatalf("expected [lng, lat] order [-75.5712, 6.2104], got %v", coords)
	}

	esriRaw, err := exp.ExportEsriJSON([]domain.Establecimiento{est})
	if err != nil {
		t.Fatalf("esri json export failed: %v", err)
	}
	var set EsriFeatureSet
	if err := json.Unmarshal(esriRaw, &set); err != nil {
		t.Fatal(err)
	}
	if set.GeometryType != "esriGeometryPoint" || set.SpatialReference.WKID != 4326 {
		t.Fatalf("unexpected Esri geometryType/wkid: %s / %d", set.GeometryType, set.SpatialReference.WKID)
	}
	if set.Features[0].Geometry.X != -75.5712 || set.Features[0].Geometry.Y != 6.2104 {
		t.Fatalf("expected X=lng, Y=lat, got %+v", set.Features[0].Geometry)
	}
	if set.Features[0].Attributes["CODIGO_FORMULARIO"] != "1001" {
		t.Fatalf("missing CODIGO_FORMULARIO")
	}
}

func TestRESTClientSimulatedFeatureService(t *testing.T) {
	var hitAddFeatures, hitAddAttachment bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/addFeatures"):
			hitAddFeatures = true
			_ = r.ParseForm()
			if r.FormValue("features") == "" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"addResults": []map[string]any{
					{"objectId": 42, "globalId": "{11111111-1111-4111-8111-111111111111}", "success": true},
				},
			})
		case strings.HasSuffix(r.URL.Path, "/42/addAttachment"):
			hitAddAttachment = true
			if err := r.ParseMultipartForm(1024 * 1024); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_, _, err := r.FormFile("attachment")
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"addAttachmentResult": map[string]any{"objectId": 99, "success": true},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewRESTClient(srv.URL+"/FeatureServer/0", "mock-token")
	res, err := client.AddFeatures(context.Background(), []domain.Establecimiento{sampleEstablishment()})
	if err != nil {
		t.Fatalf("AddFeatures failed: %v", err)
	}
	if len(res) != 1 || !res[0].Success || res[0].ObjectID != 42 {
		t.Fatalf("unexpected AddFeatures response: %+v", res)
	}

	attRes, err := client.AddAttachment(context.Background(), 42, "fotografia.jpg", "image/jpeg", strings.NewReader("jpegbytes"))
	if err != nil {
		t.Fatalf("AddAttachment failed: %v", err)
	}
	if !attRes.Success || attRes.ObjectID != 99 {
		t.Fatalf("unexpected AddAttachment response: %+v", attRes)
	}
	if !hitAddFeatures || !hitAddAttachment {
		t.Fatalf("expected both endpoints called")
	}
}

func TestCodedDomainsAndIdempotentReconcileMigration(t *testing.T) {
	comunas, barrios, err := domain.OfficialMedellinCatalog()
	if err != nil {
		t.Fatal(err)
	}
	domains := BuildCodedValueDomains(comunas, barrios)
	if len(domains["COMUNA_CODIGO"].CodedValues) != 21 || len(domains["BARRIO_CODIGO"].CodedValues) != 249 {
		t.Fatalf("unexpected coded value domain counts")
	}

	var queryCount, addCount, attachCount int
	var uploadedFiles []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/query"):
			queryCount++
			if queryCount == 1 {
				_ = json.NewEncoder(w).Encode(map[string]any{"features": []any{}})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"features": []map[string]any{
					{"attributes": map[string]any{"OBJECTID": 77}},
				},
			})
		case strings.HasSuffix(r.URL.Path, "/addFeatures"):
			addCount++
			_ = json.NewEncoder(w).Encode(map[string]any{
				"addResults": []map[string]any{{"objectId": 77, "success": true}},
			})
		case strings.HasSuffix(r.URL.Path, "/77/addAttachment"):
			attachCount++
			_ = r.ParseMultipartForm(1024 * 1024)
			_, hdr, _ := r.FormFile("attachment")
			if hdr != nil {
				uploadedFiles = append(uploadedFiles, hdr.Filename)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"addAttachmentResult": map[string]any{"objectId": 500 + attachCount, "success": true},
			})
		case strings.HasSuffix(r.URL.Path, "/applyEdits"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"addResults":    []map[string]any{{"objectId": 88, "success": true}},
				"updateResults": []any{},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	pubClient := NewRESTClient(srv.URL+"/PublicLayer/0", "tok")
	est := sampleEstablishment()

	oid1, err := ReconcileAndMigrate(context.Background(), pubClient, nil, est, []AttachmentSpec{
		{Filename: "fotografia.jpg", ContentType: "image/jpeg", Reader: strings.NewReader("jpg"), IsPrivate: false},
		{Filename: "firma.png", ContentType: "image/png", Reader: strings.NewReader("png"), IsPrivate: true},
	})
	if err != nil || oid1 != 77 {
		t.Fatalf("first migration failed: oid=%d err=%v", oid1, err)
	}
	if addCount != 1 || len(uploadedFiles) != 1 || uploadedFiles[0] != "fotografia.jpg" {
		t.Fatalf("expected only public fotografia.jpg uploaded when privateLayer=nil, got %v", uploadedFiles)
	}

	// Second run reconciles via UUID query without calling addFeatures again
	oid2, err := ReconcileAndMigrate(context.Background(), pubClient, nil, est, nil)
	if err != nil || oid2 != 77 || addCount != 1 {
		t.Fatalf("idempotent reconcile failed: oid=%d addCount=%d err=%v", oid2, addCount, err)
	}

	editsRes, err := pubClient.ApplyEdits(context.Background(), []domain.Establecimiento{est}, nil)
	if err != nil || len(editsRes.AddResults) != 1 || editsRes.AddResults[0].ObjectID != 88 {
		t.Fatalf("applyEdits failed: %+v err=%v", editsRes, err)
	}
}
