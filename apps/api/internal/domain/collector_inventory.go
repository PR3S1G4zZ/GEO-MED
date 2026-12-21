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

// CollectorActivityRow es una acción auditada que realizó un recolector sobre una ficha.
type CollectorActivityRow struct {
	ID                uuid.UUID `json:"id"`
	EstablecimientoID uuid.UUID `json:"establecimiento_id"`
	Codigo            string    `json:"codigo"`
	Nombre            string    `json:"nombre"`
	Accion            string    `json:"accion"`
	CreadoEn          time.Time `json:"creado_en"`
}
