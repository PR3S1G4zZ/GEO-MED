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

func TestComputePrioritizationExactThresholds4999And6999And45(t *testing.T) {
	// 49.99 -> solo_inventario (e.g. weighted = 249.95 => 249.95/5 = 49.99)
	s4999 := rubric(2.5)
	s4999.Pertinencia = floatPtr(2.4975) // (2.4975*20 + 2.5*80) / 5 = (49.95 + 200)/5 = 49.99
	res4999, err := ComputePrioritization(s4999, PrioritizationFormulaV1)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(res4999.PuntajeTotal-49.99) > 1e-9 || res4999.Clasificacion != PrioritizationInventoryOnly {
		t.Fatalf("expected 49.99 solo_inventario, got %.10f %s", res4999.PuntajeTotal, res4999.Clasificacion)
	}

	// 69.99 -> complementaria (3.4975*20 + 3.5*80)/5 = (69.95 + 280)/5 = 69.99
	s6999 := rubric(3.5)
	s6999.Pertinencia = floatPtr(3.4975)
	res6999, err := ComputePrioritization(s6999, PrioritizationFormulaV1)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(res6999.PuntajeTotal-69.99) > 1e-9 || res6999.Clasificacion != PrioritizationComplementary {
		t.Fatalf("expected 69.99 complementaria, got %.10f %s", res6999.PuntajeTotal, res6999.Clasificacion)
	}

	// 4.5 across all criteria => 90 incluida + subtotales sum to 90
	s45 := rubric(4.5)
	res45, err := ComputePrioritization(s45, PrioritizationFormulaV1)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(res45.PuntajeTotal-90) > 1e-9 || res45.Clasificacion != PrioritizationIncluded {
		t.Fatalf("expected 90 incluida for 4.5, got %.10f %s", res45.PuntajeTotal, res45.Clasificacion)
	}
	subs, err := ComputePrioritizationSubtotals(s45)
	if err != nil {
		t.Fatal(err)
	}
	if subs.Pertinencia != 18 || subs.Accesibilidad != 13.5 || subs.Sostenibilidad != 13.5 ||
		subs.CalidadSeguridad != 13.5 || subs.Logistica != 13.5 || subs.Articulacion != 9 || subs.Promocion != 9 {
		t.Fatalf("unexpected subtotals for 4.5: %+v", subs)
	}
}

func TestValidatePrioritizationObservations(t *testing.T) {
	if err := ValidatePrioritizationObservations(nil); err != nil {
		t.Fatalf("nil observations should be valid, got %v", err)
	}
	okObs := "Observación breve y válida"
	obs := &PrioritizationObservations{Pertinencia: &okObs}
	if err := ValidatePrioritizationObservations(obs); err != nil {
		t.Fatalf("valid observation rejected: %v", err)
	}
	tooLong := ""
	for i := 0; i < 1001; i++ {
		tooLong += "a"
	}
	bad := &PrioritizationObservations{Promocion: &tooLong}
	if err := ValidatePrioritizationObservations(bad); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for >1000 char observation, got %v", err)
	}
}
