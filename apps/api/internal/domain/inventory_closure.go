package domain

import (
	"fmt"
	"regexp"
)

const TestInventoryClosureVersion = "prueba-cierre-v1"

// InventoryClosure is private evidence for an A+C inventory, not a pilot survey.
// Never include either the acceptance or signature in public point projections.
type InventoryClosure struct {
	AutorizaDatos   bool   `json:"autoriza_datos"`
	AutorizaImagen  bool   `json:"autoriza_imagen"`
	FirmaDataURL    string `json:"firma_data_url"`
	VersionTerminos string `json:"version_terminos"`
}

type InventoryClosurePolicy struct {
	Version string
	Text    string
	Mode    string
}

func (p InventoryClosurePolicy) Enabled() bool {
	return p.Version != "" && p.Text != "" && (p.Mode == "oficial" || p.Mode == "prueba")
}

var inventoryClosureVersion = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)

func IsInventoryClosureVersion(version string) bool {
	return inventoryClosureVersion.MatchString(version)
}

func ValidateInventoryClosure(c *InventoryClosure) ([]byte, error) {
	if c == nil || !c.AutorizaDatos || !c.AutorizaImagen {
		return nil, fmt.Errorf("%w: se requieren ambas autorizaciones para finalizar la ficha", ErrValidation)
	}
	if !IsInventoryClosureVersion(c.VersionTerminos) {
		return nil, fmt.Errorf("%w: versión de los términos de cierre inválida", ErrValidation)
	}
	raw, err := ValidatePrivateSignature(c.FirmaDataURL)
	if err != nil {
		return nil, fmt.Errorf("%w: se requiere el trazo de firma del cierre", ErrValidation)
	}
	return raw, nil
}

func SameStagedInventoryClosure(a, b *InventoryClosure) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}
