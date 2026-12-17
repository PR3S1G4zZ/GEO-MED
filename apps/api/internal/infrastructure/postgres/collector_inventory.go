package postgres

import (
	"context"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (r *Repository) ListCollectorInventory(ctx context.Context, actor uuid.UUID, limit, offset int) ([]domain.CollectorInventoryRow, bool, error) {
	result, err := r.pool.Query(ctx, `
		SELECT id, codigo, nombre, estado, COALESCE(sector_codigo, ''), fecha_captura
		FROM establecimientos WHERE creado_por = $1
		ORDER BY fecha_captura DESC, id DESC LIMIT $2 OFFSET $3
	`, actor, limit+1, offset)
	if err != nil {
		return nil, false, err
	}
	defer result.Close()
	items := make([]domain.CollectorInventoryRow, 0, limit+1)
	for result.Next() {
		var item domain.CollectorInventoryRow
		if err := result.Scan(&item.ID, &item.Codigo, &item.Nombre, &item.Estado, &item.Sector, &item.Fecha); err != nil {
			return nil, false, err
		}
		items = append(items, item)
	}
	if err := result.Err(); err != nil {
		return nil, false, err
	}
	if len(items) > limit {
		return items[:limit], true, nil
	}
	return items, false, nil
}

func (r *Repository) CountCollectorInventory(ctx context.Context, actor uuid.UUID) (int, error) {
	var total int
	err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM establecimientos WHERE creado_por = $1`, actor).Scan(&total)
	return total, err
}
