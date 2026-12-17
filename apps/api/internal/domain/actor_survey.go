package domain

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image/png"
	"reflect"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ActorSurvey is private point evidence. Never embed it in a point projection.
type ActorSurvey struct {
	TipoActor        string `json:"tipo_actor"`
	TipoDocumento    string `json:"tipo_documento"`
	NumeroDocumento  string `json:"numero_documento"`
	Nombre           string `json:"nombre"`
	Respuestas       []int  `json:"respuestas"`
	ValoracionGlobal int    `json:"valoracion_global"`
	Recomendacion    int    `json:"recomendacion"`
	MejorParte       string `json:"mejor_parte,omitempty"`
	Mejoraria        string `json:"mejoraria,omitempty"`
	Sugerencias      string `json:"sugerencias,omitempty"`
	AutorizaDatos    bool   `json:"autoriza_datos"`
	AutorizaImagen   *bool  `json:"autoriza_imagen"`
	FirmaDataURL     string `json:"firma_data_url,omitempty"`
}

// CommittedActorSurvey is a read-only private view; signature bytes are served separately.
type CommittedActorSurvey struct {
	ActorSurvey
	Promedio   float64 `json:"promedio"`
	TieneFirma bool    `json:"tiene_firma"`
}

const actorSignaturePrefix = "data:image/png;base64,"
const MaxActorSignatureBytes = 64 * 1024

var syntheticActorDocument = regexp.MustCompile(`^QA-[0-9]{3,12}$`)

// IsSyntheticActorDocument is only an input gate; test users must never enter real names or signatures.
func IsSyntheticActorDocument(value string) bool {
	return syntheticActorDocument.MatchString(strings.TrimSpace(value))
}

// ValidateActorSurvey normalizes text and returns the authoritative mean and PNG.
func ValidateActorSurvey(s *ActorSurvey) (float64, []byte, error) {
	if s == nil {
		return 0, nil, nil
	}
	invalid := func(field string) (float64, []byte, error) {
		return 0, nil, fmt.Errorf("%w: encuesta_actor.%s inválido", ErrValidation, field)
	}
	for _, v := range []struct {
		value    *string
		field    string
		min, max int
	}{
		{&s.TipoActor, "tipo_actor", 1, 120}, {&s.Nombre, "nombre", 2, 255},
		{&s.NumeroDocumento, "numero_documento", 1, 64}, {&s.MejorParte, "mejor_parte", 0, 1000},
		{&s.Mejoraria, "mejoraria", 0, 1000}, {&s.Sugerencias, "sugerencias", 0, 1000},
	} {
		*v.value = strings.TrimSpace(*v.value)
		if n := utf8.RuneCountInString(*v.value); n < v.min || n > v.max || strings.IndexByte(*v.value, 0) >= 0 {
			return invalid(v.field)
		}
	}
	switch s.TipoDocumento {
	case "CC", "CE", "PA", "TI", "PPT", "OTRO":
	default:
		return invalid("tipo_documento")
	}
	hasAlnum := false
	for _, r := range s.NumeroDocumento {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			hasAlnum = true
		} else if r != '-' && r != '.' && r != ' ' {
			return invalid("numero_documento")
		}
	}
	if !hasAlnum {
		return invalid("numero_documento")
	}
	if !s.AutorizaDatos {
		return invalid("autoriza_datos")
	}
	if s.AutorizaImagen == nil {
		return invalid("autoriza_imagen")
	}
	if len(s.Respuestas) != 8 {
		return invalid("respuestas")
	}
	if s.ValoracionGlobal < 1 || s.ValoracionGlobal > 5 {
		return invalid("valoracion_global")
	}
	if s.Recomendacion < 1 || s.Recomendacion > 5 {
		return invalid("recomendacion")
	}
	sum := 0
	for _, n := range s.Respuestas {
		if n < 1 || n > 5 {
			return invalid("respuestas")
		}
		sum += n
	}
	encoded, ok := strings.CutPrefix(s.FirmaDataURL, actorSignaturePrefix)
	if !ok || len(encoded) > base64.StdEncoding.EncodedLen(MaxActorSignatureBytes) || strings.ContainsAny(encoded, "\r\n") {
		return invalid("firma_data_url")
	}
	raw, err := base64.StdEncoding.Strict().DecodeString(encoded)
	if err != nil || len(raw) > MaxActorSignatureBytes {
		return invalid("firma_data_url")
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(raw))
	if err != nil || cfg.Width < 2 || cfg.Height < 2 || cfg.Width > 4096 || cfg.Height > 4096 || cfg.Width*cfg.Height > 2_000_000 {
		return invalid("firma_data_url")
	}
	reader := bytes.NewReader(raw)
	img, err := png.Decode(reader)
	if err != nil || reader.Len() != 0 {
		return invalid("firma_data_url")
	}
	// Require discernible ink, not a blank white or fully transparent canvas.
	bounds := img.Bounds()
	ink, light := 0, 0
	for y := bounds.Min.Y; y < bounds.Max.Y && (ink < 3 || light < 3); y++ {
		for x := bounds.Min.X; x < bounds.Max.X && (ink < 3 || light < 3); x++ {
			r, g, b, a := img.At(x, y).RGBA()
			if a > 32768 && r+g+b < 120000 {
				ink++
			}
			if a < 8192 || r+g+b > 175000 {
				light++
			}
		}
	}
	if ink < 3 || light < 3 {
		return invalid("firma_data_url")
	}
	return float64(sum) / 8, raw, nil
}

// ActorSurveyEvidenceMatches compares normalized private fields and exact PNG
// bytes without returning or logging either stored or submitted evidence.
func ActorSurveyEvidenceMatches(incoming, saved *ActorSurvey, savedPNG []byte) bool {
	if incoming == nil || saved == nil {
		return incoming == nil && saved == nil
	}
	normalized := *incoming
	_, pngBytes, err := ValidateActorSurvey(&normalized)
	if err != nil {
		return false
	}
	normalized.FirmaDataURL = ""
	return bytes.Equal(pngBytes, savedPNG) && reflect.DeepEqual(normalized, *saved)
}

// SameStagedActorSurvey is used to reject overlapping submissions for the same point.
func SameStagedActorSurvey(a, b *ActorSurvey) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	saved := *b
	_, pngBytes, err := ValidateActorSurvey(&saved)
	if err != nil {
		return false
	}
	saved.FirmaDataURL = ""
	return ActorSurveyEvidenceMatches(a, &saved, pngBytes)
}
