package arcgis

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// RESTClient implements domain.ArcGISClient for Hosted Feature Layers (Stage 2).
// Tested against simulated servers until institutional credentials are provided.
type RESTClient struct {
	featureLayerURL string
	token           string
	httpClient      *http.Client
	exporter        *Exporter
}

func NewRESTClient(featureLayerURL, token string) *RESTClient {
	return &RESTClient{
		featureLayerURL: strings.TrimRight(featureLayerURL, "/"),
		token:           token,
		httpClient:      &http.Client{Timeout: 30 * time.Second},
		exporter:        NewExporter(),
	}
}

func (c *RESTClient) AddFeatures(ctx context.Context, establishments []domain.Establecimiento) ([]domain.ArcGISAddFeatureResult, error) {
	if c.featureLayerURL == "" {
		return nil, fmt.Errorf("ARCGIS_FEATURE_LAYER_URL no configurado")
	}
	rawSet, err := c.exporter.ExportEsriJSON(establishments)
	if err != nil {
		return nil, err
	}
	var set EsriFeatureSet
	if err := json.Unmarshal(rawSet, &set); err != nil {
		return nil, err
	}
	featuresJSON, err := json.Marshal(set.Features)
	if err != nil {
		return nil, err
	}

	form := url.Values{}
	form.Set("f", "json")
	form.Set("features", string(featuresJSON))
	if c.token != "" {
		form.Set("token", c.token)
	}

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		c.featureLayerURL+"/addFeatures",
		strings.NewReader(form.Encode()),
	)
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
		return nil, fmt.Errorf("arcgis addFeatures HTTP %d", resp.StatusCode)
	}

	var parsed struct {
		AddResults []domain.ArcGISAddFeatureResult `json:"addResults"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}
	return parsed.AddResults, nil
}

func (c *RESTClient) AddAttachment(
	ctx context.Context,
	objectID int64,
	filename string,
	contentType string,
	r io.Reader,
) (*domain.ArcGISAttachmentResult, error) {
	if c.featureLayerURL == "" {
		return nil, fmt.Errorf("ARCGIS_FEATURE_LAYER_URL no configurado")
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	_ = writer.WriteField("f", "json")
	if c.token != "" {
		_ = writer.WriteField("token", c.token)
	}
	part, err := writer.CreateFormFile("attachment", filename)
	if err != nil {
		return nil, err
	}
	if _, err := io.Copy(part, r); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}

	endpoint := fmt.Sprintf("%s/%d/addAttachment", c.featureLayerURL, objectID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, &body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if contentType != "" {
		req.Header.Set("X-Attachment-Mime", contentType)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("arcgis addAttachment HTTP %d", resp.StatusCode)
	}

	var parsed struct {
		AddAttachmentResult domain.ArcGISAttachmentResult `json:"addAttachmentResult"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}
	return &parsed.AddAttachmentResult, nil
}
