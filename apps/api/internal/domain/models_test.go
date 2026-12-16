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

func TestValidateOperacionDetalle(t *testing.T) {
	validFixed := &OperacionDetalle{
		ModalidadAtencion: "horario_fijo",
		Dias: []DiaHorario{
			{Dia: "lunes", Activo: true, Turnos: []TurnoHorario{{Inicio: "08:00", Fin: "12:00"}, {Inicio: "12:00", Fin: "17:00"}}},
			{Dia: "martes", Activo: false},
		},
		ReservaPrevia: "si",
		TarifaTipo:    "con_costo",
	}
	if err := ValidateOperacionDetalle(validFixed); err != nil {
		t.Fatalf("expected valid fixed schedule, got %v", err)
	}

	validCita := &OperacionDetalle{
		ModalidadAtencion:  "solo_con_cita",
		ReservaPrevia:      "si",
		DisponibilidadCita: "Fines de semana con aviso",
		TarifaTipo:         "gratuito",
	}
	if err := ValidateOperacionDetalle(validCita); err != nil {
		t.Fatalf("expected valid appointment-only schedule without days, got %v", err)
	}

	validPorConfirmar := &OperacionDetalle{
		ModalidadAtencion: "por_confirmar",
	}
	if err := ValidateOperacionDetalle(validPorConfirmar); err != nil {
		t.Fatalf("expected valid por_confirmar without days/tarifa, got %v", err)
	}

	for _, tipo := range []string{"segun_actividad", "no_aplica"} {
		op := &OperacionDetalle{ModalidadAtencion: "por_confirmar", TarifaTipo: tipo}
		if err := ValidateOperacionDetalle(op); err != nil {
			t.Errorf("expected %q without a price to be valid: %v", tipo, err)
		}
	}

	invalidCases := []struct {
		name string
		op   *OperacionDetalle
	}{
		{"invalid modality", &OperacionDetalle{ModalidadAtencion: "24_horas"}},
		{"fixed no active days", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "lunes", Activo: false}}, ReservaPrevia: "no"}},
		{"fixed active day no shifts", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "lunes", Activo: true}}, ReservaPrevia: "no"}},
		{"overnight cross midnight", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "viernes", Activo: true, Turnos: []TurnoHorario{{Inicio: "22:00", Fin: "02:00"}}}}, ReservaPrevia: "no"}},
		{"equal start and end", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "sabado", Activo: true, Turnos: []TurnoHorario{{Inicio: "09:00", Fin: "09:00"}}}}, ReservaPrevia: "no"}},
		{"overlapping shifts", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "lunes", Activo: true, Turnos: []TurnoHorario{{Inicio: "08:00", Fin: "13:00"}, {Inicio: "12:00", Fin: "16:00"}}}}, ReservaPrevia: "si"}},
		{"invalid hour 24:00", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "domingo", Activo: true, Turnos: []TurnoHorario{{Inicio: "08:00", Fin: "24:00"}}}}, ReservaPrevia: "no"}},
		{"invalid day name", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "feriado", Activo: true, Turnos: []TurnoHorario{{Inicio: "08:00", Fin: "12:00"}}}}, ReservaPrevia: "no"}},
		{"duplicate day", &OperacionDetalle{ModalidadAtencion: "horario_fijo", Dias: []DiaHorario{{Dia: "lunes", Activo: true, Turnos: []TurnoHorario{{Inicio: "08:00", Fin: "12:00"}}}, {Dia: "lunes", Activo: false}}, ReservaPrevia: "no"}},
		{"invalid reserva_previa", &OperacionDetalle{ModalidadAtencion: "solo_con_cita", ReservaPrevia: "tal_vez"}},
		{"invalid tarifa_tipo", &OperacionDetalle{ModalidadAtencion: "por_confirmar", TarifaTipo: "gratis_siempre"}},
	}
	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			if err := ValidateOperacionDetalle(tc.op); !errors.Is(err, ErrValidation) {
				t.Fatalf("expected ErrValidation for %s, got %v", tc.name, err)
			}
		})
	}
}

func TestValidateServiciosAccesibilidadAcuerdosAndFormalidad(t *testing.T) {
	if err := ValidateServiciosDetalle(&ServiciosDetalle{
		Alimentacion: "ofrece", Banos: "no_ofrece", Parqueadero: "sin_verificar",
		Guianza: "ofrece", Transporte: "no_ofrece", Otros: "sin_verificar",
		OtrosDetalle: "Alquiler de cascos",
	}); err != nil {
		t.Fatalf("expected valid servicios_detalle, got %v", err)
	}
	if err := ValidateServiciosDetalle(&ServiciosDetalle{
		Alimentacion: "si", Banos: "no_ofrece", Parqueadero: "sin_verificar",
		Guianza: "ofrece", Transporte: "no_ofrece", Otros: "sin_verificar",
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected invalid service state rejected")
	}

	// Accessibility: material_ingles=si does not imply guianza_ingles=si, and bajo_reserva only allowed for oral/guianza
	accOK := &AccesibilidadDetalle{
		MovilidadReducida:  AccesibilidadItem{Estado: "parcial", Observacion: "Rampa en acceso norte"},
		Senalizacion:       AccesibilidadItem{Estado: "si"},
		MaterialIngles:     AccesibilidadItem{Estado: "si"},
		AtencionOralIngles: AccesibilidadItem{Estado: "bajo_reserva"},
		GuianzaIngles:      AccesibilidadItem{Estado: "no"},
	}
	if err := ValidateAccesibilidadDetalle(accOK); err != nil {
		t.Fatalf("expected valid accesibilidad_detalle, got %v", err)
	}
	accBad := *accOK
	accBad.MaterialIngles = AccesibilidadItem{Estado: "bajo_reserva"}
	if err := ValidateAccesibilidadDetalle(&accBad); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected bajo_reserva rejected on material_ingles, got %v", err)
	}

	// Agreements & separate authorizations
	acOK := &AcuerdosAutorizacionDetalle{
		DisposicionParticipar: "si",
		AcuerdosNotas:         "Interesados en piloto",
		AutorizacionDatos:     AutorizacionDetalle{Estado: "aceptada", Alcance: "inventario_institucional", Version: "v1.0-provisional", Fecha: "2026-12-15T10:00:00Z"},
		AutorizacionImagen:    AutorizacionDetalle{Estado: "pendiente"},
	}
	if err := ValidateAcuerdosAutorizacionDetalle(acOK); err != nil {
		t.Fatalf("expected valid acuerdos_autorizacion_detalle, got %v", err)
	}
	acBadDate := *acOK
	acBadDate.AutorizacionDatos.Fecha = "15/12/2026"
	if err := ValidateAcuerdosAutorizacionDetalle(&acBadDate); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected invalid RFC3339 date rejected, got %v", err)
	}

	// Formalidad & RNT rules
	if err := ValidateFormalidadYRNT("formalizado", "tiene_rnt", "RNT-98765"); err != nil {
		t.Fatalf("expected valid RNT, got %v", err)
	}
	if err := ValidateFormalidadYRNT("en_proceso", "no_aplica", ""); err != nil {
		t.Fatalf("expected no_aplica with empty RNT valid, got %v", err)
	}
	if err := ValidateFormalidadYRNT("informal", "no_aplica", "12345"); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected no_aplica with non-empty RNT rejected")
	}
	if err := ValidateFormalidadYRNT("informal", "por_verificar", "12345"); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected por_verificar with non-empty RNT rejected")
	}
	if err := ValidateFormalidadYRNT("formalizado", "tiene_rnt", ""); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected tiene_rnt with empty RNT rejected")
	}
	if err := ValidateFormalidadYRNT("invalido", "", ""); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected invalid formalidad_estado rejected")
	}
	if err := ValidateOptionalEmail("contacto@medellin.gov.co"); err != nil {
		t.Fatalf("expected valid email, got %v", err)
	}
	if err := ValidateOptionalEmail("correo-invalido"); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected invalid email rejected")
	}
}
