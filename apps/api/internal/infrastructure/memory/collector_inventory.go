package memory

import (
	"context"
	"sort"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (m *Repo) ListCollectorInventory(_ context.Context, actor uuid.UUID, limit, offset int) ([]domain.CollectorInventoryRow, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rows := make([]domain.CollectorInventoryRow, 0)
	for _, e := range m.estByID {
		if !sameActor(e.CreadoPor, &actor) {
			continue
		}
		rows = append(rows, domain.CollectorInventoryRow{ID: e.ID, Codigo: e.Codigo, Nombre: e.Nombre, Estado: string(e.Estado), Sector: e.SectorCodigo, Fecha: e.FechaCaptura})
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Fecha.Equal(rows[j].Fecha) {
			return rows[i].ID.String() > rows[j].ID.String()
		}
		return rows[i].Fecha.After(rows[j].Fecha)
	})
	if offset >= len(rows) {
		return rows[:0], false, nil
	}
	rows = rows[offset:]
	if len(rows) > limit {
		return rows[:limit], true, nil
	}
	return rows, false, nil
}

func (m *Repo) CountCollectorInventory(_ context.Context, actor uuid.UUID) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	total := 0
	for _, e := range m.estByID {
		if sameActor(e.CreadoPor, &actor) {
			total++
		}
	}
	return total, nil
}

// El repositorio en memoria no guarda auditoría por ficha: la actividad siempre está vacía.
func (m *Repo) ListCollectorActivity(context.Context, uuid.UUID, int, int) ([]domain.CollectorActivityRow, bool, error) {
	return []domain.CollectorActivityRow{}, false, nil
}
