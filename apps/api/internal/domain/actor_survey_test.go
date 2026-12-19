package domain

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func TestActorSurveyValidation(t *testing.T) {
	sample := func(ink bool) string {
		img := image.NewRGBA(image.Rect(0, 0, 10, 10))
		if ink {
			for i := 2; i < 7; i++ {
				img.Set(i, i, color.Black)
			}
		}
		var b bytes.Buffer
		if err := png.Encode(&b, img); err != nil {
			t.Fatal(err)
		}
		return actorSignaturePrefix + base64.StdEncoding.EncodeToString(b.Bytes())
	}
	no := false
	valid := ActorSurvey{TipoActor: "Guía de prueba", TipoDocumento: "PA", NumeroDocumento: "1020304050", Nombre: "Persona ficticia",
		Respuestas: []int{1, 2, 3, 4, 5, 5, 4, 4}, ValoracionGlobal: 4, Recomendacion: 3, AutorizaDatos: true, AutorizaImagen: &no, FirmaDataURL: sample(true)}
	mean, pngBytes, err := ValidateActorSurvey(&valid)
	if err != nil || len(pngBytes) == 0 || mean != 3.5 {
		t.Fatalf("validación/puntaje incorrectos: %v", err)
	}
	for _, tc := range []struct {
		name string
		edit func(*ActorSurvey)
	}{
		{"documento con letras", func(s *ActorSurvey) { s.NumeroDocumento = "QA-000123" }},
		{"documento muy corto", func(s *ActorSurvey) { s.NumeroDocumento = "12" }},
		{"sin autorización", func(s *ActorSurvey) { s.AutorizaDatos = false }},
		{"imagen omitida", func(s *ActorSurvey) { s.AutorizaImagen = nil }},
		{"puntajes incompletos", func(s *ActorSurvey) { s.Respuestas = s.Respuestas[:7] }},
		{"puntaje inválido", func(s *ActorSurvey) { s.ValoracionGlobal = 6 }},
		{"firma blanca", func(s *ActorSurvey) { s.FirmaDataURL = sample(false) }},
		{"PNG falso", func(s *ActorSurvey) { s.FirmaDataURL = actorSignaturePrefix + "ZmFrZQ==" }},
		{"firma grande", func(s *ActorSurvey) { s.FirmaDataURL = actorSignaturePrefix + strings.Repeat("A", 100000) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := valid
			tc.edit(&s)
			_, _, err := ValidateActorSurvey(&s)
			if !errors.Is(err, ErrValidation) || strings.Contains(err.Error(), valid.NumeroDocumento) {
				t.Fatalf("esperaba error sin datos privados: %v", err)
			}
		})
	}
	saved := valid
	saved.FirmaDataURL = ""
	normalized := valid
	normalized.Nombre = "  " + valid.Nombre + "  "
	if !ActorSurveyEvidenceMatches(&normalized, &saved, pngBytes) || ActorSurveyEvidenceMatches(&valid, nil, nil) || ActorSurveyEvidenceMatches(&valid, &saved, []byte("other PNG")) {
		t.Fatal("normalized equality, missing evidence or PNG comparison failed")
	}
	normalized.Recomendacion++
	if ActorSurveyEvidenceMatches(&normalized, &saved, pngBytes) {
		t.Fatal("different survey compared equal")
	}
	if _, _, err := ValidateActorSurvey(nil); err != nil {
		t.Fatalf("rompió compatibilidad legada: %v", err)
	}
}
