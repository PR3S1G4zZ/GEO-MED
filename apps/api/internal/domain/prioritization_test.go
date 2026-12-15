package domain

import (
	"errors"
	"math"
	"testing"
)

func rubric(value float64) PrioritizationScores {
	return PrioritizationScores{
		Pertinencia:      floatPtr(value),
		Accesibilidad:    floatPtr(value),
		Sostenibilidad:   floatPtr(value),
		CalidadSeguridad: floatPtr(value),
		Logistica:        floatPtr(value),
		Articulacion:     floatPtr(value),
		Promocion:        floatPtr(value),
	}
}

func floatPtr(value float64) *float64 { return &value }

func TestComputePrioritizationBoundariesAndZeroScores(t *testing.T) {
	tests := []struct {
		name, classification string
		score                float64
	}{
		{"zero is valid", PrioritizationInventoryOnly, 0},
		{"50 is complementary", PrioritizationComplementary, 2.5},
		{"70 is included", PrioritizationIncluded, 3.5},
		{"100 is included", PrioritizationIncluded, 5},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			result, err := ComputePrioritization(rubric(tc.score), PrioritizationFormulaV1)
			if err != nil {
				t.Fatalf("ComputePrioritization returned error: %v", err)
			}
			if result.PuntajeTotal != tc.score*20 || result.Clasificacion != tc.classification {
				t.Fatalf("got total %.10f classification %q", result.PuntajeTotal, result.Clasificacion)
			}
		})
	}
}

func TestComputePrioritizationDoesNotRoundBeforeClassification(t *testing.T) {
	result, err := ComputePrioritization(rubric(3.49995), PrioritizationFormulaV1)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(result.PuntajeTotal-69.999) > 1e-9 {
		t.Fatalf("expected unrounded score 69.999, got %.10f", result.PuntajeTotal)
	}
	if result.Clasificacion != PrioritizationComplementary {
		t.Fatalf("score below 70 must remain complementary, got %q", result.Clasificacion)
	}
}

func TestComputePrioritizationDistinguishesMissingAndInvalidValues(t *testing.T) {
	missing := rubric(0)
	missing.Articulacion = nil
	if _, err := ComputePrioritization(missing, PrioritizationFormulaV1); !errors.Is(err, ErrValidation) {
		t.Fatalf("omitted score should fail validation, got %v", err)
	}
	for _, invalid := range []float64{-0.01, 5.01, math.NaN(), math.Inf(1)} {
		if _, err := ComputePrioritization(rubric(invalid), PrioritizationFormulaV1); !errors.Is(err, ErrValidation) {
			t.Fatalf("score %v should fail validation, got %v", invalid, err)
		}
	}
	if _, err := ComputePrioritization(rubric(3), "v2"); !errors.Is(err, ErrValidation) {
		t.Fatalf("unknown formula version should fail validation, got %v", err)
	}
}
