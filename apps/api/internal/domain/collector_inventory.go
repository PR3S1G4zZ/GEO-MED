package domain

import (
	"time"

	"github.com/google/uuid"
)

// CollectorInventoryRow is the minimal authenticated list view, not a public projection.
type CollectorInventoryRow struct {
	ID     uuid.UUID `json:"id"`
	Codigo string    `json:"codigo"`
	Nombre string    `json:"nombre"`
	Estado string    `json:"estado"`
	Sector string    `json:"sector_codigo"`
	Fecha  time.Time `json:"fecha_captura"`
}
