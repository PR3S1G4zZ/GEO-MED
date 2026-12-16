package domain

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/mail"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var hhmmPattern = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

// TurnoHorario represents a single intra-day time window (inicio < fin, HH:MM).
type TurnoHorario struct {
	Inicio string `json:"inicio"`
	Fin    string `json:"fin"`
}

// DiaHorario represents the operating status and shifts for a day of the week.
type DiaHorario struct {
	Dia    string         `json:"dia"`
	Activo bool           `json:"activo"`
	Turnos []TurnoHorario `json:"turnos,omitempty"`
}

// OperacionDetalle captures structured Annex A operating schedule, reservation, and tariff data.
type OperacionDetalle struct {
	ModalidadAtencion  string       `json:"modalidad_atencion"`
	Dias               []DiaHorario `json:"dias,omitempty"`
	ReservaPrevia      string       `json:"reserva_previa,omitempty"`
	ReservaCanal       string       `json:"reserva_canal,omitempty"`
	DisponibilidadCita string       `json:"disponibilidad_cita,omitempty"`
	Capacidad          string       `json:"capacidad,omitempty"`
	TarifaTipo         string       `json:"tarifa_tipo,omitempty"`
	TarifaDetalle      string       `json:"tarifa_detalle,omitempty"`
	DuracionRecorrido  string       `json:"duracion_recorrido,omitempty"`
	Observaciones      string       `json:"observaciones,omitempty"`
}

// ServiciosDetalle captures tri-state service availability without collapsing "sin_verificar" into "no_ofrece".
type ServiciosDetalle struct {
	Alimentacion string `json:"alimentacion"`
	Banos        string `json:"banos"`
	Parqueadero  string `json:"parqueadero"`
	Guianza      string `json:"guianza"`
	Transporte   string `json:"transporte"`
	Otros        string `json:"otros"`
	OtrosDetalle string `json:"otros_detalle,omitempty"`
}

// AccesibilidadItem captures one independent accessibility/language question and an optional observation.
type AccesibilidadItem struct {
	Estado      string `json:"estado"`
	Observacion string `json:"observacion,omitempty"`
}

// AccesibilidadDetalle captures 5 independent accessibility and English-support indicators.
type AccesibilidadDetalle struct {
	MovilidadReducida  AccesibilidadItem `json:"movilidad_reducida"`
	Senalizacion       AccesibilidadItem `json:"senalizacion"`
	MaterialIngles     AccesibilidadItem `json:"material_ingles"`
	AtencionOralIngles AccesibilidadItem `json:"atencion_oral_ingles"`
	GuianzaIngles      AccesibilidadItem `json:"guianza_ingles"`
}

// SeguridadDetalle captures structured Annex A safety measures.
type SeguridadDetalle struct {
	MedidasSeguridad string `json:"medidas_seguridad,omitempty"`
}

// SostenibilidadDetalle captures environmental handling and rural/heritage restriction status.
type SostenibilidadDetalle struct {
	ManejoAmbientalResiduos string `json:"manejo_ambiental_residuos,omitempty"`
	RestriccionesAplica     string `json:"restricciones_aplica,omitempty"`
	RestriccionesDetalle    string `json:"restricciones_detalle,omitempty"`
}

// AutorizacionDetalle captures one independent authorization block (data vs. image) without a signature pad.
type AutorizacionDetalle struct {
	Estado       string `json:"estado"`
	Alcance      string `json:"alcance,omitempty"`
	Version      string `json:"version,omitempty"`
	Fecha        string `json:"fecha,omitempty"`
	EvidenciaRef string `json:"evidencia_ref,omitempty"`
}

// AcuerdosAutorizacionDetalle separates participation willingness from data and image authorizations.
type AcuerdosAutorizacionDetalle struct {
	DisposicionParticipar string              `json:"disposicion_participar"`
	AcuerdosNotas         string              `json:"acuerdos_notas,omitempty"`
	AutorizacionDatos     AutorizacionDetalle `json:"autorizacion_datos"`
	AutorizacionImagen    AutorizacionDetalle `json:"autorizacion_imagen"`
}

// PrioritizationObservations captures optional per-criterion text observations for Annex C.
type PrioritizationObservations struct {
	Pertinencia      *string `json:"pertinencia,omitempty"`
	Accesibilidad    *string `json:"accesibilidad,omitempty"`
	Sostenibilidad   *string `json:"sostenibilidad,omitempty"`
	CalidadSeguridad *string `json:"calidad_seguridad,omitempty"`
	Logistica        *string `json:"logistica,omitempty"`
	Articulacion     *string `json:"articulacion,omitempty"`
	Promocion        *string `json:"promocion,omitempty"`
}

// PrioritizationSubtotals holds per-criterion weighted subtotals (0..weight, summing to 0..100).
type PrioritizationSubtotals struct {
	Pertinencia      float64 `json:"pertinencia"`
	Accesibilidad    float64 `json:"accesibilidad"`
	Sostenibilidad   float64 `json:"sostenibilidad"`
	CalidadSeguridad float64 `json:"calidad_seguridad"`
	Logistica        float64 `json:"logistica"`
	Articulacion     float64 `json:"articulacion"`
	Promocion        float64 `json:"promocion"`
}

// ComputePrioritizationSubtotals validates all 7 scores and returns each weighted subtotal (score * weight / 5).
func ComputePrioritizationSubtotals(scores PrioritizationScores) (PrioritizationSubtotals, error) {
	if _, err := ComputePrioritization(scores, PrioritizationFormulaV1); err != nil {
		return PrioritizationSubtotals{}, err
	}
	return PrioritizationSubtotals{
		Pertinencia:      (*scores.Pertinencia * 20) / 5,
		Accesibilidad:    (*scores.Accesibilidad * 15) / 5,
		Sostenibilidad:   (*scores.Sostenibilidad * 15) / 5,
		CalidadSeguridad: (*scores.CalidadSeguridad * 15) / 5,
		Logistica:        (*scores.Logistica * 15) / 5,
		Articulacion:     (*scores.Articulacion * 10) / 5,
		Promocion:        (*scores.Promocion * 10) / 5,
	}, nil
}

// NormalizePrioritizationObservations trims whitespace and returns nil when all 7 observations are empty.
func NormalizePrioritizationObservations(obs *PrioritizationObservations) *PrioritizationObservations {
	if obs == nil {
		return nil
	}
	norm := func(in *string) *string {
		if in == nil {
			return nil
		}
		trimmed := strings.TrimSpace(*in)
		if trimmed == "" {
			return nil
		}
		return &trimmed
	}
	out := PrioritizationObservations{
		Pertinencia:      norm(obs.Pertinencia),
		Accesibilidad:    norm(obs.Accesibilidad),
		Sostenibilidad:   norm(obs.Sostenibilidad),
		CalidadSeguridad: norm(obs.CalidadSeguridad),
		Logistica:        norm(obs.Logistica),
		Articulacion:     norm(obs.Articulacion),
		Promocion:        norm(obs.Promocion),
	}
	if out.Pertinencia == nil && out.Accesibilidad == nil && out.Sostenibilidad == nil &&
		out.CalidadSeguridad == nil && out.Logistica == nil && out.Articulacion == nil && out.Promocion == nil {
		return nil
	}
	return &out
}

// ValidatePrioritizationObservations validates optional observation lengths (<= 1000 runes each).
func ValidatePrioritizationObservations(obs *PrioritizationObservations) error {
	if obs == nil {
		return nil
	}
	fields := []struct {
		name string
		val  *string
	}{
		{"pertinencia", obs.Pertinencia},
		{"accesibilidad", obs.Accesibilidad},
		{"sostenibilidad", obs.Sostenibilidad},
		{"calidad_seguridad", obs.CalidadSeguridad},
		{"logistica", obs.Logistica},
		{"articulacion", obs.Articulacion},
		{"promocion", obs.Promocion},
	}
	for _, f := range fields {
		if f.val != nil {
			trimmed := strings.TrimSpace(*f.val)
			if len([]rune(trimmed)) > 1000 {
				return fmt.Errorf("%w: observación de %s supera 1000 caracteres", ErrValidation, f.name)
			}
		}
	}
	return nil
}

// SamePrioritizationObservations compares normalized observation sets.
func SamePrioritizationObservations(a, b *PrioritizationObservations) bool {
	na := NormalizePrioritizationObservations(a)
	nb := NormalizePrioritizationObservations(b)
	return reflect.DeepEqual(na, nb)
}

// ClonePrioritizationObservations returns a deep copy of observations.
func ClonePrioritizationObservations(obs *PrioritizationObservations) *PrioritizationObservations {
	if obs == nil {
		return nil
	}
	clonePtr := func(p *string) *string {
		if p == nil {
			return nil
		}
		v := *p
		return &v
	}
	return &PrioritizationObservations{
		Pertinencia:      clonePtr(obs.Pertinencia),
		Accesibilidad:    clonePtr(obs.Accesibilidad),
		Sostenibilidad:   clonePtr(obs.Sostenibilidad),
		CalidadSeguridad: clonePtr(obs.CalidadSeguridad),
		Logistica:        clonePtr(obs.Logistica),
		Articulacion:     clonePtr(obs.Articulacion),
		Promocion:        clonePtr(obs.Promocion),
	}
}

// ValidateOperacionDetalle validates structured operation modality, intra-day non-overlapping shifts,
// reservation status, and tariff type.
func ValidateOperacionDetalle(op *OperacionDetalle) error {
	if op == nil {
		return nil
	}
	op.ModalidadAtencion = strings.TrimSpace(op.ModalidadAtencion)
	op.ReservaPrevia = strings.TrimSpace(op.ReservaPrevia)
	op.ReservaCanal = strings.TrimSpace(op.ReservaCanal)
	op.DisponibilidadCita = strings.TrimSpace(op.DisponibilidadCita)
	op.Capacidad = strings.TrimSpace(op.Capacidad)
	op.TarifaTipo = strings.TrimSpace(op.TarifaTipo)
	op.TarifaDetalle = strings.TrimSpace(op.TarifaDetalle)
	op.DuracionRecorrido = strings.TrimSpace(op.DuracionRecorrido)
	op.Observaciones = strings.TrimSpace(op.Observaciones)

	switch op.ModalidadAtencion {
	case "horario_fijo", "solo_con_cita", "por_confirmar":
	default:
		return fmt.Errorf("%w: modalidad_atencion inválida", ErrValidation)
	}
	if op.ReservaPrevia != "" {
		switch op.ReservaPrevia {
		case "si", "no", "por_confirmar":
		default:
			return fmt.Errorf("%w: reserva_previa inválida", ErrValidation)
		}
	}
	if op.TarifaTipo != "" {
		switch op.TarifaTipo {
		case "gratuito", "con_costo", "segun_actividad", "por_confirmar", "no_aplica":
		default:
			return fmt.Errorf("%w: tarifa_tipo inválido", ErrValidation)
		}
	}
	for _, f := range []struct {
		name  string
		value string
		max   int
	}{
		{"reserva_canal", op.ReservaCanal, 500},
		{"disponibilidad_cita", op.DisponibilidadCita, 500},
		{"capacidad", op.Capacidad, 255},
		{"tarifa_detalle", op.TarifaDetalle, 500},
		{"duracion_recorrido", op.DuracionRecorrido, 255},
		{"operacion_observaciones", op.Observaciones, 2000},
	} {
		if len([]rune(f.value)) > f.max {
			return fmt.Errorf("%w: %s supera %d caracteres", ErrValidation, f.name, f.max)
		}
	}

	seenDays := make(map[string]bool, len(op.Dias))
	activeDays := 0
	for i := range op.Dias {
		d := &op.Dias[i]
		d.Dia = strings.TrimSpace(d.Dia)
		switch d.Dia {
		case "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo":
		default:
			return fmt.Errorf("%w: día de horario inválido (%q)", ErrValidation, d.Dia)
		}
		if seenDays[d.Dia] {
			return fmt.Errorf("%w: día duplicado en horario (%s)", ErrValidation, d.Dia)
		}
		seenDays[d.Dia] = true

		if !d.Activo {
			continue
		}
		activeDays++
		if op.ModalidadAtencion == "horario_fijo" && len(d.Turnos) == 0 {
			return fmt.Errorf("%w: cada día activo en horario_fijo requiere al menos un turno", ErrValidation)
		}
		type minuteRange struct{ start, end int }
		ranges := make([]minuteRange, 0, len(d.Turnos))
		for j := range d.Turnos {
			t := &d.Turnos[j]
			t.Inicio = strings.TrimSpace(t.Inicio)
			t.Fin = strings.TrimSpace(t.Fin)
			startMin, okStart := parseHHMM(t.Inicio)
			endMin, okEnd := parseHHMM(t.Fin)
			if !okStart || !okEnd {
				return fmt.Errorf("%w: formato horario HH:MM inválido en %s", ErrValidation, d.Dia)
			}
			if startMin >= endMin {
				return fmt.Errorf("%w: la hora de inicio debe ser anterior a la de fin en el mismo día (%s)", ErrValidation, d.Dia)
			}
			for _, prev := range ranges {
				if startMin < prev.end && prev.start < endMin {
					return fmt.Errorf("%w: existen turnos solapados en %s", ErrValidation, d.Dia)
				}
			}
			ranges = append(ranges, minuteRange{start: startMin, end: endMin})
		}
	}
	if op.ModalidadAtencion == "horario_fijo" && activeDays < 1 {
		return fmt.Errorf("%w: horario_fijo requiere al menos un día activo", ErrValidation)
	}
	return nil
}

func parseHHMM(val string) (int, bool) {
	if !hhmmPattern.MatchString(val) {
		return 0, false
	}
	hh, err1 := strconv.Atoi(val[0:2])
	mm, err2 := strconv.Atoi(val[3:5])
	if err1 != nil || err2 != nil {
		return 0, false
	}
	return hh*60 + mm, true
}

// ValidateServiciosDetalle validates all 6 tri-state services and optional otros_detalle.
func ValidateServiciosDetalle(s *ServiciosDetalle) error {
	if s == nil {
		return nil
	}
	fields := []struct {
		name string
		ptr  *string
	}{
		{"alimentacion", &s.Alimentacion},
		{"banos", &s.Banos},
		{"parqueadero", &s.Parqueadero},
		{"guianza", &s.Guianza},
		{"transporte", &s.Transporte},
		{"otros", &s.Otros},
	}
	for _, f := range fields {
		*f.ptr = strings.TrimSpace(*f.ptr)
		switch *f.ptr {
		case "ofrece", "no_ofrece", "sin_verificar":
		default:
			return fmt.Errorf("%w: estado inválido para servicio %s", ErrValidation, f.name)
		}
	}
	s.OtrosDetalle = strings.TrimSpace(s.OtrosDetalle)
	if len([]rune(s.OtrosDetalle)) > 1000 {
		return fmt.Errorf("%w: otros_detalle supera 1000 caracteres", ErrValidation)
	}
	return nil
}

// ValidateAccesibilidadDetalle validates the 5 independent accessibility & language items.
func ValidateAccesibilidadDetalle(a *AccesibilidadDetalle) error {
	if a == nil {
		return nil
	}
	validateItem := func(name string, item *AccesibilidadItem, allowBajoReserva bool) error {
		item.Estado = strings.TrimSpace(item.Estado)
		item.Observacion = strings.TrimSpace(item.Observacion)
		if len([]rune(item.Observacion)) > 500 {
			return fmt.Errorf("%w: observación de %s supera 500 caracteres", ErrValidation, name)
		}
		switch item.Estado {
		case "si", "no", "parcial", "por_verificar":
			return nil
		case "bajo_reserva":
			if allowBajoReserva {
				return nil
			}
		}
		return fmt.Errorf("%w: estado inválido para accesibilidad %s", ErrValidation, name)
	}
	if err := validateItem("movilidad_reducida", &a.MovilidadReducida, false); err != nil {
		return err
	}
	if err := validateItem("senalizacion", &a.Senalizacion, false); err != nil {
		return err
	}
	if err := validateItem("material_ingles", &a.MaterialIngles, false); err != nil {
		return err
	}
	if err := validateItem("atencion_oral_ingles", &a.AtencionOralIngles, true); err != nil {
		return err
	}
	if err := validateItem("guianza_ingles", &a.GuianzaIngles, true); err != nil {
		return err
	}
	return nil
}

// ValidateSeguridadDetalle validates safety notes length.
func ValidateSeguridadDetalle(s *SeguridadDetalle) error {
	if s == nil {
		return nil
	}
	s.MedidasSeguridad = strings.TrimSpace(s.MedidasSeguridad)
	if len([]rune(s.MedidasSeguridad)) > 2000 {
		return fmt.Errorf("%w: medidas_seguridad supera 2000 caracteres", ErrValidation)
	}
	return nil
}

// ValidateSostenibilidadDetalle validates sustainability notes and restriction status.
func ValidateSostenibilidadDetalle(s *SostenibilidadDetalle) error {
	if s == nil {
		return nil
	}
	s.ManejoAmbientalResiduos = strings.TrimSpace(s.ManejoAmbientalResiduos)
	s.RestriccionesAplica = strings.TrimSpace(s.RestriccionesAplica)
	s.RestriccionesDetalle = strings.TrimSpace(s.RestriccionesDetalle)
	if len([]rune(s.ManejoAmbientalResiduos)) > 2000 {
		return fmt.Errorf("%w: manejo_ambiental_residuos supera 2000 caracteres", ErrValidation)
	}
	if len([]rune(s.RestriccionesDetalle)) > 2000 {
		return fmt.Errorf("%w: restricciones_detalle supera 2000 caracteres", ErrValidation)
	}
	if s.RestriccionesAplica != "" {
		switch s.RestriccionesAplica {
		case "aplica", "no_aplica", "por_verificar":
		default:
			return fmt.Errorf("%w: restricciones_aplica inválido", ErrValidation)
		}
	}
	return nil
}

// ValidateAcuerdosAutorizacionDetalle validates disposition and independent data/image authorizations.
func ValidateAcuerdosAutorizacionDetalle(a *AcuerdosAutorizacionDetalle) error {
	if a == nil {
		return nil
	}
	a.DisposicionParticipar = strings.TrimSpace(a.DisposicionParticipar)
	a.AcuerdosNotas = strings.TrimSpace(a.AcuerdosNotas)
	switch a.DisposicionParticipar {
	case "si", "no", "por_confirmar":
	default:
		return fmt.Errorf("%w: disposicion_participar inválida", ErrValidation)
	}
	if len([]rune(a.AcuerdosNotas)) > 2000 {
		return fmt.Errorf("%w: acuerdos_notas supera 2000 caracteres", ErrValidation)
	}
	validateAuth := func(name string, auth *AutorizacionDetalle) error {
		auth.Estado = strings.TrimSpace(auth.Estado)
		auth.Alcance = strings.TrimSpace(auth.Alcance)
		auth.Version = strings.TrimSpace(auth.Version)
		auth.Fecha = strings.TrimSpace(auth.Fecha)
		auth.EvidenciaRef = strings.TrimSpace(auth.EvidenciaRef)
		switch auth.Estado {
		case "aceptada", "pendiente", "no_autorizada", "no_aplica":
		default:
			return fmt.Errorf("%w: estado inválido en %s", ErrValidation, name)
		}
		if len([]rune(auth.Alcance)) > 500 {
			return fmt.Errorf("%w: alcance de %s supera 500 caracteres", ErrValidation, name)
		}
		if len([]rune(auth.Version)) > 64 {
			return fmt.Errorf("%w: version de %s supera 64 caracteres", ErrValidation, name)
		}
		if len([]rune(auth.EvidenciaRef)) > 500 {
			return fmt.Errorf("%w: evidencia_ref de %s supera 500 caracteres", ErrValidation, name)
		}
		if auth.Fecha != "" {
			if _, err := time.Parse(time.RFC3339Nano, auth.Fecha); err != nil {
				return fmt.Errorf("%w: fecha inválida (RFC3339 requerido) en %s", ErrValidation, name)
			}
		}
		return nil
	}
	if err := validateAuth("autorizacion_datos", &a.AutorizacionDatos); err != nil {
		return err
	}
	if err := validateAuth("autorizacion_imagen", &a.AutorizacionImagen); err != nil {
		return err
	}
	return nil
}

// ValidateFormalidadYRNT validates formality state and RNT state/value consistency.
func ValidateFormalidadYRNT(formalidadEstado, rntEstado, rnt string) error {
	formalidadEstado = strings.TrimSpace(formalidadEstado)
	rntEstado = strings.TrimSpace(rntEstado)
	rnt = strings.TrimSpace(rnt)

	if formalidadEstado != "" {
		switch formalidadEstado {
		case "formalizado", "en_proceso", "informal", "organizacion_comunitaria", "no_aplica", "por_verificar":
		default:
			return fmt.Errorf("%w: formalidad_estado inválido", ErrValidation)
		}
	}
	if len([]rune(rnt)) > 120 {
		return fmt.Errorf("%w: rnt supera 120 caracteres", ErrValidation)
	}
	if rntEstado != "" {
		switch rntEstado {
		case "tiene_rnt":
			if rnt == "" {
				return fmt.Errorf("%w: rnt es obligatorio cuando rnt_estado es tiene_rnt", ErrValidation)
			}
		case "otra_habilitacion":
		case "no_aplica", "por_verificar":
			if rnt != "" {
				return fmt.Errorf("%w: rnt debe estar vacío cuando rnt_estado es %s", ErrValidation, rntEstado)
			}
		default:
			return fmt.Errorf("%w: rnt_estado inválido", ErrValidation)
		}
	}
	return nil
}

// ValidateOptionalEmail validates an email address when non-empty.
func ValidateOptionalEmail(email string) error {
	email = strings.TrimSpace(email)
	if email == "" {
		return nil
	}
	if len([]rune(email)) > 255 || strings.ContainsAny(email, " \t\r\n<>") {
		return fmt.Errorf("%w: responsable_correo inválido", ErrValidation)
	}
	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email {
		return fmt.Errorf("%w: responsable_correo inválido", ErrValidation)
	}
	at := strings.LastIndex(email, "@")
	if at <= 0 || at >= len(email)-1 {
		return fmt.Errorf("%w: responsable_correo inválido", ErrValidation)
	}
	domainPart := email[at+1:]
	if !strings.Contains(domainPart, ".") || strings.HasPrefix(domainPart, ".") || strings.HasSuffix(domainPart, ".") {
		return fmt.Errorf("%w: responsable_correo inválido", ErrValidation)
	}
	return nil
}

// SameFichaInventario compares two FichaInventario values including structured pointer fields.
func SameFichaInventario(a, b FichaInventario) bool {
	return reflect.DeepEqual(a, b)
}

// CloneFichaInventario returns a deep copy of FichaInventario.
func CloneFichaInventario(f *FichaInventario) *FichaInventario {
	if f == nil {
		return nil
	}
	copyF := *f
	if f.OperacionDetalle != nil {
		op := *f.OperacionDetalle
		if f.OperacionDetalle.Dias != nil {
			op.Dias = make([]DiaHorario, len(f.OperacionDetalle.Dias))
			for i, d := range f.OperacionDetalle.Dias {
				op.Dias[i] = d
				if d.Turnos != nil {
					op.Dias[i].Turnos = append([]TurnoHorario(nil), d.Turnos...)
				}
			}
		}
		copyF.OperacionDetalle = &op
	}
	if f.ServiciosDetalle != nil {
		v := *f.ServiciosDetalle
		copyF.ServiciosDetalle = &v
	}
	if f.AccesibilidadDetalle != nil {
		v := *f.AccesibilidadDetalle
		copyF.AccesibilidadDetalle = &v
	}
	if f.SeguridadDetalle != nil {
		v := *f.SeguridadDetalle
		copyF.SeguridadDetalle = &v
	}
	if f.SostenibilidadDetalle != nil {
		v := *f.SostenibilidadDetalle
		copyF.SostenibilidadDetalle = &v
	}
	if f.AcuerdosAutorizacionDetalle != nil {
		v := *f.AcuerdosAutorizacionDetalle
		copyF.AcuerdosAutorizacionDetalle = &v
	}
	return &copyF
}

// HasInventoryFields reports whether a staging payload belongs to the inventory A+C workflow.
func HasInventoryFields(payload SyncStagingPayload) bool {
	return payload.SectorCodigo != "" || payload.Priorizacion != nil || payload.VersionFormula != "" ||
		len(payload.Fotografias) > 0 || payload.GPS != nil || payload.Tipo != "" || payload.Ruta != "" ||
		payload.Subruta != "" || payload.Descripcion != "" || payload.Categoria != "" || payload.Direccion != "" ||
		payload.BarrioVeredaTexto != "" || payload.ContactoPrivado != "" || payload.RNT != "" ||
		payload.Operacion != "" || payload.Servicios != "" || payload.Accesibilidad != "" ||
		payload.Seguridad != "" || payload.Sostenibilidad != "" || payload.Acuerdos != "" ||
		payload.ResponsableNombre != "" || payload.ResponsableCargo != "" ||
		payload.ResponsableTelefono != "" || payload.ResponsableCorreo != "" ||
		payload.FormalidadEstado != "" || payload.RNTEstado != "" ||
		payload.OperacionDetalle != nil || payload.ServiciosDetalle != nil ||
		payload.AccesibilidadDetalle != nil || payload.SeguridadDetalle != nil ||
		payload.SostenibilidadDetalle != nil || payload.AcuerdosAutorizacionDetalle != nil ||
		payload.PriorizacionObservaciones != nil || payload.EncuestaActor != nil
}

// NormalizeAndValidateInventoryStagingPayload trims, validates, and computes authoritative
// Annex C prioritization for an inventory staging payload.
func NormalizeAndValidateInventoryStagingPayload(payload *SyncStagingPayload) (PrioritizationResult, error) {
	if _, _, err := ValidateActorSurvey(payload.EncuestaActor); err != nil {
		return PrioritizationResult{}, err
	}
	fields := []*string{
		&payload.Nombre, &payload.Responsable, &payload.ResponsableNombre,
		&payload.ResponsableCargo, &payload.ResponsableTelefono, &payload.ResponsableCorreo,
		&payload.FormalidadEstado, &payload.RNTEstado,
		&payload.ComunaCodigo, &payload.Ruta, &payload.Subruta, &payload.Tipo,
		&payload.Descripcion, &payload.Categoria, &payload.Direccion, &payload.BarrioVeredaTexto,
		&payload.ContactoPrivado, &payload.RNT, &payload.Operacion, &payload.Servicios,
		&payload.Accesibilidad, &payload.Seguridad, &payload.Sostenibilidad, &payload.Acuerdos,
	}
	for _, value := range fields {
		*value = strings.TrimSpace(*value)
	}
	if payload.BarrioCodigo != nil {
		trimmed := strings.TrimSpace(*payload.BarrioCodigo)
		if trimmed == "" {
			payload.BarrioCodigo = nil
		} else {
			payload.BarrioCodigo = &trimmed
		}
	}
	if payload.Responsable == "" && payload.ResponsableNombre != "" {
		payload.Responsable = payload.ResponsableNombre
	} else if payload.ResponsableNombre == "" && payload.Responsable != "" {
		payload.ResponsableNombre = payload.Responsable
	} else if payload.Responsable != "" && payload.ResponsableNombre != "" && payload.Responsable != payload.ResponsableNombre {
		return PrioritizationResult{}, fmt.Errorf("%w: responsable y responsable_nombre no coinciden", ErrValidation)
	}

	if len([]rune(payload.Nombre)) < 2 || len([]rune(payload.Nombre)) > 255 {
		return PrioritizationResult{}, fmt.Errorf("%w: nombre del establecimiento inválido", ErrValidation)
	}
	if payload.Responsable != "" && (len([]rune(payload.Responsable)) < 2 || len([]rune(payload.Responsable)) > 255) {
		return PrioritizationResult{}, fmt.Errorf("%w: nombre de responsable privado inválido", ErrValidation)
	}
	if len([]rune(payload.ResponsableCargo)) > 150 {
		return PrioritizationResult{}, fmt.Errorf("%w: responsable_cargo supera 150 caracteres", ErrValidation)
	}
	if len([]rune(payload.ResponsableTelefono)) > 64 {
		return PrioritizationResult{}, fmt.Errorf("%w: responsable_telefono supera 64 caracteres", ErrValidation)
	}
	if err := ValidateOptionalEmail(payload.ResponsableCorreo); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateFormalidadYRNT(payload.FormalidadEstado, payload.RNTEstado, payload.RNT); err != nil {
		return PrioritizationResult{}, err
	}

	if payload.SectorCodigo == "" || payload.Priorizacion == nil || payload.VersionFormula == "" || payload.Tipo == "" {
		return PrioritizationResult{}, fmt.Errorf("%w: la ficha requiere sector_codigo, tipo, priorizacion y version_formula", ErrValidation)
	}
	if err := ValidateSectorCode(payload.SectorCodigo); err != nil {
		return PrioritizationResult{}, err
	}
	result, err := ComputePrioritization(*payload.Priorizacion, payload.VersionFormula)
	if err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidatePrioritizationObservations(payload.PriorizacionObservaciones); err != nil {
		return PrioritizationResult{}, err
	}
	payload.PriorizacionObservaciones = NormalizePrioritizationObservations(payload.PriorizacionObservaciones)

	if payload.GPS == nil || payload.GPS.Latitud == nil || payload.GPS.Longitud == nil || payload.GPS.PrecisionGPS == nil || payload.GPS.FechaCaptura.IsZero() {
		return PrioritizationResult{}, fmt.Errorf("%w: la ficha final requiere una lectura GPS real completa", ErrValidation)
	}
	if payload.GPS.Metodo != "web_geolocation" {
		return PrioritizationResult{}, fmt.Errorf("%w: método GPS inválido", ErrValidation)
	}
	if err := ValidateCoordinates(*payload.GPS.Latitud, *payload.GPS.Longitud, *payload.GPS.PrecisionGPS); err != nil {
		return PrioritizationResult{}, err
	}
	if !payload.FechaCaptura.IsZero() && !payload.FechaCaptura.Equal(payload.GPS.FechaCaptura) {
		return PrioritizationResult{}, fmt.Errorf("%w: fecha_captura debe coincidir con la captura GPS", ErrValidation)
	}
	payload.Latitud = *payload.GPS.Latitud
	payload.Longitud = *payload.GPS.Longitud
	payload.PrecisionGPS = *payload.GPS.PrecisionGPS
	payload.FechaCaptura = payload.GPS.FechaCaptura

	if len([]rune(payload.Tipo)) < 2 || len([]rune(payload.Tipo)) > 120 {
		return PrioritizationResult{}, fmt.Errorf("%w: tipo de ficha inválido", ErrValidation)
	}
	textFields := []struct {
		name  string
		value string
		limit int
	}{
		{"ruta", payload.Ruta, 255}, {"subruta", payload.Subruta, 255},
		{"descripcion", payload.Descripcion, 4000}, {"categoria", payload.Categoria, 255},
		{"direccion", payload.Direccion, 512}, {"barrio_vereda_texto", payload.BarrioVeredaTexto, 255},
		{"contacto_privado", payload.ContactoPrivado, 255}, {"rnt", payload.RNT, 120},
		{"operacion", payload.Operacion, 4000}, {"servicios", payload.Servicios, 4000},
		{"accesibilidad", payload.Accesibilidad, 4000}, {"seguridad", payload.Seguridad, 4000},
		{"sostenibilidad", payload.Sostenibilidad, 4000}, {"acuerdos", payload.Acuerdos, 4000},
	}
	for _, field := range textFields {
		if len([]rune(field.value)) > field.limit {
			return PrioritizationResult{}, fmt.Errorf("%w: %s supera el máximo de %d caracteres", ErrValidation, field.name, field.limit)
		}
	}
	if err := ValidateOperacionDetalle(payload.OperacionDetalle); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateServiciosDetalle(payload.ServiciosDetalle); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateAccesibilidadDetalle(payload.AccesibilidadDetalle); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateSeguridadDetalle(payload.SeguridadDetalle); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateSostenibilidadDetalle(payload.SostenibilidadDetalle); err != nil {
		return PrioritizationResult{}, err
	}
	if err := ValidateAcuerdosAutorizacionDetalle(payload.AcuerdosAutorizacionDetalle); err != nil {
		return PrioritizationResult{}, err
	}

	if len(payload.Fotografias) < 1 || len(payload.Fotografias) > 5 {
		return PrioritizationResult{}, fmt.Errorf("%w: la galería debe incluir entre 1 y 5 fotografías", ErrValidation)
	}
	seenIDs := make(map[string]struct{}, len(payload.Fotografias))
	seenOrders := make(map[int]struct{}, len(payload.Fotografias))
	for _, photo := range payload.Fotografias {
		if photo.ID.String() == "00000000-0000-0000-0000-000000000000" || photo.Orden < 1 || photo.Orden > len(payload.Fotografias) {
			return PrioritizationResult{}, fmt.Errorf("%w: manifest de fotografías inválido", ErrValidation)
		}
		if _, exists := seenIDs[photo.ID.String()]; exists {
			return PrioritizationResult{}, fmt.Errorf("%w: UUID de fotografía duplicado", ErrValidation)
		}
		seenIDs[photo.ID.String()] = struct{}{}
		if _, exists := seenOrders[photo.Orden]; exists {
			return PrioritizationResult{}, fmt.Errorf("%w: orden de fotografía duplicado", ErrValidation)
		}
		seenOrders[photo.Orden] = struct{}{}
		if len(photo.SHA256) != 64 {
			return PrioritizationResult{}, fmt.Errorf("%w: checksum de fotografía inválido", ErrValidation)
		}
		for _, r := range photo.SHA256 {
			if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
				return PrioritizationResult{}, fmt.Errorf("%w: checksum de fotografía inválido", ErrValidation)
			}
		}
		if photo.Size < 0 {
			return PrioritizationResult{}, fmt.Errorf("%w: tamaño de fotografía inválido", ErrValidation)
		}
		if photo.MimeType != "" && photo.MimeType != "image/jpeg" && photo.MimeType != "image/png" && photo.MimeType != "image/webp" {
			return PrioritizationResult{}, fmt.Errorf("%w: MIME de fotografía inválido", ErrValidation)
		}
	}
	for order := 1; order <= len(payload.Fotografias); order++ {
		if _, exists := seenOrders[order]; !exists {
			return PrioritizationResult{}, fmt.Errorf("%w: el orden de fotografías debe ser consecutivo desde 1", ErrValidation)
		}
	}
	return result, nil
}

// NormalizeAndValidateInventoryUpdate normalizes and validates an InventoryUpdate patch.
func NormalizeAndValidateInventoryUpdate(patch *InventoryUpdate) error {
	trimText := func(value **string, name string, limit, minimum int) error {
		if *value == nil {
			return nil
		}
		trimmed := NormalizeText(**value)
		if len([]rune(trimmed)) > limit || len([]rune(trimmed)) < minimum {
			return fmt.Errorf("%w: campo %s inválido", ErrValidation, name)
		}
		*value = &trimmed
		return nil
	}
	for _, field := range []struct {
		value   **string
		name    string
		limit   int
		minimum int
	}{
		{&patch.Nombre, "nombre", 255, 2}, {&patch.ComunaCodigo, "comuna_codigo", 16, 1},
		{&patch.BarrioCodigo, "barrio_codigo", 16, 0}, {&patch.Ruta, "ruta", 255, 0},
		{&patch.Subruta, "subruta", 255, 0}, {&patch.Tipo, "tipo", 120, 2},
		{&patch.Descripcion, "descripcion", 4000, 0}, {&patch.Categoria, "categoria", 255, 0},
		{&patch.Direccion, "direccion", 512, 0}, {&patch.BarrioVeredaTexto, "barrio_vereda_texto", 255, 0},
		{&patch.ContactoPrivado, "contacto_privado", 255, 0},
		{&patch.ResponsableNombre, "responsable_nombre", 255, 0},
		{&patch.ResponsableCargo, "responsable_cargo", 150, 0},
		{&patch.ResponsableTelefono, "responsable_telefono", 64, 0},
		{&patch.ResponsableCorreo, "responsable_correo", 255, 0},
		{&patch.FormalidadEstado, "formalidad_estado", 32, 0},
		{&patch.RNTEstado, "rnt_estado", 32, 0},
		{&patch.RNT, "rnt", 120, 0},
		{&patch.Operacion, "operacion", 4000, 0}, {&patch.Servicios, "servicios", 4000, 0},
		{&patch.Accesibilidad, "accesibilidad", 4000, 0}, {&patch.Seguridad, "seguridad", 4000, 0},
		{&patch.Sostenibilidad, "sostenibilidad", 4000, 0}, {&patch.Acuerdos, "acuerdos", 4000, 0},
	} {
		if err := trimText(field.value, field.name, field.limit, field.minimum); err != nil {
			return err
		}
	}
	if patch.ResponsableNombre != nil && *patch.ResponsableNombre != "" && len([]rune(*patch.ResponsableNombre)) < 2 {
		return fmt.Errorf("%w: responsable_nombre inválido", ErrValidation)
	}
	if patch.ResponsableCorreo != nil {
		if err := ValidateOptionalEmail(*patch.ResponsableCorreo); err != nil {
			return err
		}
	}
	if patch.FormalidadEstado != nil {
		if err := ValidateFormalidadYRNT(*patch.FormalidadEstado, "", ""); err != nil {
			return err
		}
	}
	if patch.RNTEstado != nil {
		if patch.RNT != nil {
			if err := ValidateFormalidadYRNT("", *patch.RNTEstado, *patch.RNT); err != nil {
				return err
			}
		} else if *patch.RNTEstado != "" {
			switch *patch.RNTEstado {
			case "tiene_rnt", "otra_habilitacion", "no_aplica", "por_verificar":
			default:
				return fmt.Errorf("%w: rnt_estado inválido", ErrValidation)
			}
		}
	}
	if err := ValidateOperacionDetalle(patch.OperacionDetalle); err != nil {
		return err
	}
	if err := ValidateServiciosDetalle(patch.ServiciosDetalle); err != nil {
		return err
	}
	if err := ValidateAccesibilidadDetalle(patch.AccesibilidadDetalle); err != nil {
		return err
	}
	if err := ValidateSeguridadDetalle(patch.SeguridadDetalle); err != nil {
		return err
	}
	if err := ValidateSostenibilidadDetalle(patch.SostenibilidadDetalle); err != nil {
		return err
	}
	if err := ValidateAcuerdosAutorizacionDetalle(patch.AcuerdosAutorizacionDetalle); err != nil {
		return err
	}
	if err := ValidatePrioritizationObservations(patch.PriorizacionObservaciones); err != nil {
		return err
	}
	if patch.PriorizacionObservaciones != nil {
		if norm := NormalizePrioritizationObservations(patch.PriorizacionObservaciones); norm != nil {
			patch.PriorizacionObservaciones = norm
		} else {
			// Preserve explicit non-nil empty observation object so PATCH can clear prior observations.
			patch.PriorizacionObservaciones = &PrioritizationObservations{}
		}
	}
	if patch.VersionFormula != "" && patch.VersionFormula != PrioritizationFormulaV1 {
		return fmt.Errorf("%w: versión de fórmula de priorización desconocida", ErrValidation)
	}
	if patch.Prioritization != nil {
		if _, err := ComputePrioritization(*patch.Prioritization, PrioritizationFormulaV1); err != nil {
			return err
		}
	}
	if patch.GPS != nil {
		if patch.GPS.Latitud == nil || patch.GPS.Longitud == nil || patch.GPS.PrecisionGPS == nil || patch.GPS.FechaCaptura.IsZero() || patch.GPS.Metodo != "web_geolocation" {
			return fmt.Errorf("%w: captura GPS real completa requerida", ErrValidation)
		}
		if err := ValidateCoordinates(*patch.GPS.Latitud, *patch.GPS.Longitud, *patch.GPS.PrecisionGPS); err != nil {
			return err
		}
	}
	return nil
}

// UnmarshalJSON distinguishes omitted keys (kept nil) from explicit JSON null
// on clearable fields so PATCH callers can clear previous DB/memory values.
func (u *InventoryUpdate) UnmarshalJSON(data []byte) error {
	type alias InventoryUpdate
	var decoded alias
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&decoded); err != nil {
		return err
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		return fmt.Errorf("JSON inesperado tras el objeto")
	}
	*u = InventoryUpdate(decoded)

	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	isExplicitNull := func(key string) bool {
		val, ok := raw[key]
		return ok && bytes.Equal(bytes.TrimSpace(val), []byte("null"))
	}
	clearPtr := func(key string, dst **string) {
		if isExplicitNull(key) {
			empty := ""
			*dst = &empty
		}
	}
	clearPtr("barrio_codigo", &u.BarrioCodigo)
	clearPtr("descripcion", &u.Descripcion)
	clearPtr("categoria", &u.Categoria)
	clearPtr("direccion", &u.Direccion)
	clearPtr("barrio_vereda_texto", &u.BarrioVeredaTexto)
	clearPtr("contacto_privado", &u.ContactoPrivado)
	clearPtr("responsable_nombre", &u.ResponsableNombre)
	clearPtr("responsable_cargo", &u.ResponsableCargo)
	clearPtr("responsable_telefono", &u.ResponsableTelefono)
	clearPtr("responsable_correo", &u.ResponsableCorreo)
	clearPtr("formalidad_estado", &u.FormalidadEstado)
	clearPtr("rnt_estado", &u.RNTEstado)
	clearPtr("rnt", &u.RNT)
	clearPtr("operacion", &u.Operacion)
	clearPtr("servicios", &u.Servicios)
	clearPtr("accesibilidad", &u.Accesibilidad)
	clearPtr("seguridad", &u.Seguridad)
	clearPtr("sostenibilidad", &u.Sostenibilidad)
	clearPtr("acuerdos", &u.Acuerdos)
	if isExplicitNull("seguridad_detalle") {
		u.SeguridadDetalle = &SeguridadDetalle{}
	}
	if isExplicitNull("priorizacion_observaciones") {
		u.PriorizacionObservaciones = &PrioritizationObservations{}
	}
	return nil
}

// UnmarshalJSON preserves the same observation PATCH semantics for administrators:
// omitted observations are kept, while null or an empty object clears them.
func (u *EstablishmentUpdate) UnmarshalJSON(data []byte) error {
	type alias EstablishmentUpdate
	var decoded alias
	if err := json.Unmarshal(data, &decoded); err != nil {
		return err
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	if bytes.Equal(bytes.TrimSpace(raw["priorizacion_observaciones"]), []byte("null")) {
		decoded.PriorizacionObservaciones = &PrioritizationObservations{}
	}
	*u = EstablishmentUpdate(decoded)
	return nil
}
