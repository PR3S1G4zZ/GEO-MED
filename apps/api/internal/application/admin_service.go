package application

import (
	"context"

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
