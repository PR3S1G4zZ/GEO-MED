package domain

import (
	"errors"
	"math"
	"testing"
)

func TestValidateCoordinates(t *testing.T) {
	if err := ValidateCoordinates(6.2442, -75.5812, 8.5); err != nil {
		t.Fatalf("expected valid Medellín coordinates, got %v", err)
	}

	cases := []struct {
		name string
		lat  float64
		lng  float64
		prec float64
	}{
		{"null island", 0, 0, 10},
		{"lat out of range", 95, -75.5, 10},
		{"lng out of range", 6.2, -190, 10},
		{"nan lat", math.NaN(), -75.5, 10},
		{"negative accuracy", 6.2, -75.5, -1},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateCoordinates(tc.lat, tc.lng, tc.prec)
			if !errors.Is(err, ErrValidation) {
				t.Fatalf("expected ErrValidation for %s, got %v", tc.name, err)
			}
		})
	}
}

func TestValidateFormCode(t *testing.T) {
	for _, valid := range []string{"1001", "1002", "5432", "9999"} {
		if err := ValidateFormCode(valid); err != nil {
			t.Fatalf("expected %s valid, got %v", valid, err)
		}
	}
	for _, invalid := range []string{"1000", "0999", "0101", "10000", "abcd", ""} {
		if err := ValidateFormCode(invalid); err == nil {
			t.Fatalf("expected %s invalid", invalid)
		}
	}
}

func TestOfficialCatalogAndSantaElenaRule(t *testing.T) {
	comunas, barrios, err := OfficialMedellinCatalog()
	if err != nil {
		t.Fatalf("failed loading embedded catalog: %v", err)
	}
	if len(comunas) != 21 {
		t.Fatalf("expected 21 comunas/corregimientos, got %d", len(comunas))
	}
	if len(barrios) != 249 {
		t.Fatalf("expected 249 official barrios, got %d", len(barrios))
	}

	// Urban comuna 14 (El Poblado) requires valid barrio from 14
	barrio1418 := "1418"
	if err := ValidateTerritoryAgainstCatalog(comunas, barrios, "14", &barrio1418); err != nil {
		t.Fatalf("expected Comuna 14 + Barrio 1418 valid, got %v", err)
	}
	if err := ValidateTerritoryAgainstCatalog(comunas, barrios, "14", nil); !errors.Is(err, ErrInvalidTerritory) {
		t.Fatalf("expected ErrInvalidTerritory when urban comuna omits barrio, got %v", err)
	}
	barrio1019 := "1019"
	if err := ValidateTerritoryAgainstCatalog(comunas, barrios, "14", &barrio1019); !errors.Is(err, ErrInvalidTerritory) {
		t.Fatalf("expected ErrInvalidTerritory for cross-comuna barrio, got %v", err)
	}

	// Corregimiento 90 (Santa Elena) has NO official barrios; nil is valid, fabricated barrio is rejected
	if err := ValidateTerritoryAgainstCatalog(comunas, barrios, "90", nil); err != nil {
		t.Fatalf("expected Santa Elena (90) with nil barrio valid, got %v", err)
	}
	fakeBarrio := "9006"
	if err := ValidateTerritoryAgainstCatalog(comunas, barrios, "90", &fakeBarrio); !errors.Is(err, ErrInvalidTerritory) {
		t.Fatalf("expected Santa Elena with vereda/fake barrio rejected, got %v", err)
	}
}
