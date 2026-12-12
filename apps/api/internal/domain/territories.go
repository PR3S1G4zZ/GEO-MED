package domain

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"sync"
)

//go:embed territories_official.json
var officialTerritoriesJSON []byte

type officialCatalog struct {
	Comunas []ComunaCorregimiento `json:"comunas"`
	Barrios []Barrio              `json:"barrios"`
}

var (
	catalogOnce   sync.Once
	cachedCatalog officialCatalog
	catalogErr    error
)

// OfficialMedellinCatalog returns the embedded official Medellín territorial catalog
// sourced directly from Distrito Especial de Medellín GeoMedellín REST services.
func OfficialMedellinCatalog() ([]ComunaCorregimiento, []Barrio, error) {
	catalogOnce.Do(func() {
		catalogErr = json.Unmarshal(officialTerritoriesJSON, &cachedCatalog)
	})
	if catalogErr != nil {
		return nil, nil, fmt.Errorf("error cargando catálogo territorial oficial: %w", catalogErr)
	}
	return cachedCatalog.Comunas, cachedCatalog.Barrios, nil
}

// ValidateTerritoryAgainstCatalog enforces territorial coherence without inventing barrios:
// - Comunas with official barrios require a matching barrio belonging to that comuna.
// - Corregimientos without official barrios (e.g., 90 Santa Elena) require barrio_codigo == nil.
func ValidateTerritoryAgainstCatalog(comunas []ComunaCorregimiento, barrios []Barrio, comunaCodigo string, barrioCodigo *string) error {
	var foundComuna *ComunaCorregimiento
	for i := range comunas {
		if comunas[i].Codigo == comunaCodigo {
			foundComuna = &comunas[i]
			break
		}
	}
	if foundComuna == nil {
		return fmt.Errorf("%w: comuna o corregimiento '%s' no existe en el catálogo oficial", ErrInvalidTerritory, comunaCodigo)
	}

	barriosDeComuna := make(map[string]Barrio)
	for _, b := range barrios {
		if b.ComunaCodigo == comunaCodigo {
			barriosDeComuna[b.Codigo] = b
		}
	}

	if len(barriosDeComuna) == 0 {
		if barrioCodigo != nil && *barrioCodigo != "" {
			return fmt.Errorf("%w: el territorio '%s' (%s) no cuenta con barrios urbanos oficiales en el catálogo", ErrInvalidTerritory, foundComuna.Nombre, comunaCodigo)
		}
		return nil
	}

	if barrioCodigo == nil || *barrioCodigo == "" {
		return fmt.Errorf("%w: debe seleccionar un barrio oficial para '%s'", ErrInvalidTerritory, foundComuna.Nombre)
	}

	if _, ok := barriosDeComuna[*barrioCodigo]; !ok {
		return fmt.Errorf("%w: el barrio '%s' no pertenece a '%s'", ErrInvalidTerritory, *barrioCodigo, foundComuna.Nombre)
	}

	return nil
}
