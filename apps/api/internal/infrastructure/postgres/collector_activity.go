package postgres

import (
	"context"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (r *Repository) ListCollectorActivity(ctx context.Context, actor uuid.UUID, limit, offset int) ([]domain.CollectorActivityRow, bool, error) {
	result, err := r.pool.Query(ctx, `
		SELECT a.id, a.establecimiento_id, e.codigo, e.nombre, a.accion, a.creado_en
		FROM auditoria a JOIN establecimientos e ON e.id = a.establecimiento_id
		WHERE a.usuario_id = $1
		ORDER BY a.creado_en DESC, a.id DESC LIMIT $2 OFFSET $3
	`, actor, limit+1, offset)
	if err != nil {
		return nil, false, err
	}
	defer result.Close()
	items := make([]domain.CollectorActivityRow, 0, limit+1)
	for result.Next() {
		var item domain.CollectorActivityRow
		if err := result.Scan(&item.ID, &item.EstablecimientoID, &item.Codigo, &item.Nombre, &item.Accion, &item.CreadoEn); err != nil {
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
