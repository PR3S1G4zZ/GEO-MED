package postgres

import (
	"encoding/json"

	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func marshalNullableJSON[T any](ptr *T) (any, error) {
	if ptr == nil {
		return nil, nil
	}
	raw, err := json.Marshal(ptr)
	if err != nil {
		return nil, err
	}
	return raw, nil
}

func unmarshalNullableJSON[T any](raw []byte, dst **T) error {
	if len(raw) == 0 {
		*dst = nil
		return nil
	}
	var out T
	if err := json.Unmarshal(raw, &out); err != nil {
		return err
	}
	*dst = &out
	return nil
}

type rawFichaJSON struct {
	operacionDetalle            []byte
	serviciosDetalle            []byte
	accesibilidadDetalle        []byte
	seguridadDetalle            []byte
	sostenibilidadDetalle       []byte
	acuerdosAutorizacionDetalle []byte
}

func hydrateFichaStructuredJSON(ficha *domain.FichaInventario, raw rawFichaJSON) error {
	if err := unmarshalNullableJSON(raw.operacionDetalle, &ficha.OperacionDetalle); err != nil {
		return err
	}
	if err := unmarshalNullableJSON(raw.serviciosDetalle, &ficha.ServiciosDetalle); err != nil {
		return err
	}
	if err := unmarshalNullableJSON(raw.accesibilidadDetalle, &ficha.AccesibilidadDetalle); err != nil {
		return err
	}
	if err := unmarshalNullableJSON(raw.seguridadDetalle, &ficha.SeguridadDetalle); err != nil {
		return err
	}
	if err := unmarshalNullableJSON(raw.sostenibilidadDetalle, &ficha.SostenibilidadDetalle); err != nil {
		return err
	}
	if err := unmarshalNullableJSON(raw.acuerdosAutorizacionDetalle, &ficha.AcuerdosAutorizacionDetalle); err != nil {
		return err
	}
	return nil
}

func obsColumnsFromPtr(obs *domain.PrioritizationObservations) (*string, *string, *string, *string, *string, *string, *string) {
	norm := domain.NormalizePrioritizationObservations(obs)
	if norm == nil {
		return nil, nil, nil, nil, nil, nil, nil
	}
	return norm.Pertinencia, norm.Accesibilidad, norm.Sostenibilidad,
		norm.CalidadSeguridad, norm.Logistica, norm.Articulacion, norm.Promocion
}
