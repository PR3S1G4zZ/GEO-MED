package arcgis

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// CodedValue represents an ArcGIS Online coded value domain entry.
type CodedValue struct {
	Name string `json:"name"`
	Code string `json:"code"`
}

// CodedValueDomain models ArcGIS Online field domain definitions.
type CodedValueDomain struct {
	Type        string       `json:"type"`
	Name        string       `json:"name"`
	CodedValues []CodedValue `json:"codedValues"`
}

// BuildCodedValueDomains constructs ArcGIS-compatible coded value domains
// from the official Medellín territorial catalog without fabricating territories.
func BuildCodedValueDomains(comunas []domain.ComunaCorregimiento, barrios []domain.Barrio) map[string]CodedValueDomain {
	comunaValues := make([]CodedValue, 0, len(comunas))
	for _, c := range comunas {
		comunaValues = append(comunaValues, CodedValue{
			Name: fmt.Sprintf("%s - %s", c.Codigo, c.Nombre),
			Code: c.Codigo,
		})
	}

	barrioValues := make([]CodedValue, 0, len(barrios))
	for _, b := range barrios {
		barrioValues = append(barrioValues, CodedValue{
			Name: fmt.Sprintf("%s (%s)", b.Nombre, b.ComunaCodigo),
			Code: b.Codigo,
		})
	}

	return map[string]CodedValueDomain{
		"COMUNA_CODIGO": {
			Type:        "codedValue",
			Name:        "DOM_COMUNA_MEDELLIN",
			CodedValues: comunaValues,
		},
		"BARRIO_CODIGO": {
			Type:        "codedValue",
			Name:        "DOM_BARRIO_MEDELLIN",
			CodedValues: barrioValues,
		},
		"ESTADO": {
			Type: "codedValue",
			Name: "DOM_ESTADO_REGISTRO",
			CodedValues: []CodedValue{
				{Name: "Activo", Code: domain.EstadoActivo},
				{Name: "Inactivo", Code: domain.EstadoInactivo},
			},
		},
	}
}

// ApplyEditsPayload models ArcGIS REST applyEdits response.
type ApplyEditsResult struct {
	AddResults    []domain.ArcGISAddFeatureResult `json:"addResults"`
	UpdateResults []domain.ArcGISAddFeatureResult `json:"updateResults"`
}

// QueryByEstablishmentUUID checks whether an establishment UUID already exists
// in the target Hosted Feature Layer to guarantee idempotency across retries.
func (c *RESTClient) QueryByEstablishmentUUID(ctx context.Context, id uuid.UUID) (*int64, error) {
	if c.featureLayerURL == "" {
		return nil, fmt.Errorf("ARCGIS_FEATURE_LAYER_URL no configurado")
	}
	params := url.Values{}
	params.Set("f", "json")
	params.Set("where", fmt.Sprintf("ESTABLECIMIENTO_UUID = '{%s}'", id.String()))
	params.Set("outFields", "OBJECTID,ESTABLECIMIENTO_UUID")
	params.Set("returnGeometry", "false")
	if c.token != "" {
		params.Set("token", c.token)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.featureLayerURL+"/query?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("arcgis query HTTP %d", resp.StatusCode)
	}
	var parsed struct {
		Features []struct {
			Attributes map[string]any `json:"attributes"`
		} `json:"features"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}
	if len(parsed.Features) == 0 {
		return nil, nil
	}
	if oidFloat, ok := parsed.Features[0].Attributes["OBJECTID"].(float64); ok {
		oid := int64(oidFloat)
		return &oid, nil
	}
	return nil, nil
}

// ApplyEdits invokes the Feature Layer applyEdits endpoint for additions or updates.
func (c *RESTClient) ApplyEdits(ctx context.Context, adds []domain.Establecimiento, updates []domain.Establecimiento) (*ApplyEditsResult, error) {
	if c.featureLayerURL == "" {
		return nil, fmt.Errorf("ARCGIS_FEATURE_LAYER_URL no configurado")
	}
	encodeFeatures := func(items []domain.Establecimiento) (string, error) {
		if len(items) == 0 {
			return "[]", nil
		}
		raw, err := c.exporter.ExportEsriJSON(items)
		if err != nil {
			return "", err
		}
		var set EsriFeatureSet
		if err := json.Unmarshal(raw, &set); err != nil {
			return "", err
		}
		b, err := json.Marshal(set.Features)
		return string(b), err
	}

	addsJSON, err := encodeFeatures(adds)
	if err != nil {
		return nil, err
	}
	updatesJSON, err := encodeFeatures(updates)
	if err != nil {
		return nil, err
	}

	form := url.Values{}
	form.Set("f", "json")
	form.Set("adds", addsJSON)
	form.Set("updates", updatesJSON)
	if c.token != "" {
		form.Set("token", c.token)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.featureLayerURL+"/applyEdits", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("arcgis applyEdits HTTP %d", resp.StatusCode)
	}
	var out ApplyEditsResult
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}

// AttachmentSpec encapsulates an attachment upload contract (public photo vs restricted signature).
type AttachmentSpec struct {
	Filename    string
	ContentType string
	Reader      io.Reader
	IsPrivate   bool
}

// ReconcileAndMigrate performs idempotent feature upsert + public attachment migration
// against an authorized Feature Layer (and routes private attachments only to private layers).
func ReconcileAndMigrate(
	ctx context.Context,
	publicLayer *RESTClient,
	privateLayer *RESTClient,
	est domain.Establecimiento,
	attachments []AttachmentSpec,
) (int64, error) {
	existingOID, err := publicLayer.QueryByEstablishmentUUID(ctx, est.ID)
	if err != nil {
		return 0, err
	}
	var objectID int64
	if existingOID != nil {
		objectID = *existingOID
	} else {
		results, err := publicLayer.AddFeatures(ctx, []domain.Establecimiento{est})
		if err != nil {
			return 0, err
		}
		if len(results) == 0 || !results[0].Success {
			return 0, fmt.Errorf("error creando entidad en ArcGIS Feature Layer")
		}
		objectID = results[0].ObjectID
	}

	for _, att := range attachments {
		target := publicLayer
		if att.IsPrivate {
			if privateLayer == nil {
				// Privacy invariant: NEVER upload private signature attachments to a public layer
				continue
			}
			target = privateLayer
		}
		res, err := target.AddAttachment(ctx, objectID, att.Filename, att.ContentType, att.Reader)
		if err != nil || !res.Success {
			return objectID, fmt.Errorf("error adjuntando %s en ArcGIS: %w", att.Filename, err)
		}
	}
	return objectID, nil
}
