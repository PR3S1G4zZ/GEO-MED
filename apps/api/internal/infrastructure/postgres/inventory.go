package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func stagedFileKey(info domain.StagedFileInfo) string {
	if info.Tipo == domain.TipoFotoInventario && info.ID != nil {
		return info.Tipo + ":" + info.ID.String()
	}
	return info.Tipo
}

func sameActorOrNil(owner, actor *uuid.UUID) bool {
	if owner == nil || actor == nil {
		return owner == nil && actor == nil
	}
	return *owner == *actor
}

func cloneString(value *string) *string {
	if value == nil {
		return nil
	}
	copyValue := *value
	return &copyValue
}

func cloneTime(value *time.Time) *time.Time {
	if value == nil {
		return nil
	}
	copyValue := *value
	return &copyValue
}

func sameStringPointer(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func sameTimePointer(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return a.Equal(*b)
}

func sameFloatPointer(a, b *float64) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func samePrioritizationScores(a, b domain.PrioritizationScores) bool {
	return sameFloatPointer(a.Pertinencia, b.Pertinencia) &&
		sameFloatPointer(a.Accesibilidad, b.Accesibilidad) &&
		sameFloatPointer(a.Sostenibilidad, b.Sostenibilidad) &&
		sameFloatPointer(a.CalidadSeguridad, b.CalidadSeguridad) &&
		sameFloatPointer(a.Logistica, b.Logistica) &&
		sameFloatPointer(a.Articulacion, b.Articulacion) &&
		sameFloatPointer(a.Promocion, b.Promocion)
}

func (r *Repository) CanManageEstablishment(ctx context.Context, establecimientoID uuid.UUID, actorID *uuid.UUID, isAdmin bool) error {
	var owner *uuid.UUID
	var sector string
	err := r.pool.QueryRow(ctx, `SELECT creado_por, COALESCE(sector_codigo, '') FROM establecimientos WHERE id = $1`, establecimientoID).Scan(&owner, &sector)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if sector == "" {
		return domain.ErrNotFound
	}
	if !isAdmin && !sameActorOrNil(owner, actorID) {
		return domain.ErrForbidden
	}
	return nil
}

func (r *Repository) UpdateInventoryEstablishment(ctx context.Context, id uuid.UUID, patch domain.InventoryUpdate, actorID uuid.UUID, isAdmin bool) (*domain.AdminEstablecimiento, error) {
	if err := domain.NormalizeAndValidateInventoryUpdate(&patch); err != nil {
		return nil, err
	}
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var owner *uuid.UUID
	var sector, nombre, resp, comuna, ruta, subruta string
	var barrio *string
	var longitud, latitud, precision float64
	var fechaCaptura time.Time
	var ficha domain.FichaInventario
	var rawJSON rawFichaJSON
	var gpsMetodo string
	var gpsFecha *time.Time
	err = tx.QueryRow(ctx, `
		SELECT COALESCE(sector_codigo, ''), creado_por, nombre, COALESCE(responsable, ''), comuna_codigo, barrio_codigo,
			ST_X(ubicacion), ST_Y(ubicacion), precision_gps, fecha_captura,
			COALESCE(ruta, ''), COALESCE(subruta, ''), COALESCE(tipo, ''),
			COALESCE(descripcion, ''), COALESCE(categoria, ''), COALESCE(direccion, ''),
			COALESCE(barrio_vereda_texto, ''), COALESCE(contacto_privado, ''),
			COALESCE(responsable_cargo, ''), COALESCE(responsable_telefono, ''), COALESCE(responsable_correo, ''),
			COALESCE(formalidad_estado, ''), COALESCE(rnt_estado, ''), COALESCE(rnt, ''),
			COALESCE(operacion, ''), COALESCE(servicios, ''), COALESCE(accesibilidad, ''),
			COALESCE(seguridad, ''), COALESCE(sostenibilidad, ''), COALESCE(acuerdos, ''),
			operacion_detalle, servicios_detalle, accesibilidad_detalle,
			seguridad_detalle, sostenibilidad_detalle, acuerdos_autorizacion_detalle,
			COALESCE(gps_metodo, ''), gps_fecha_captura
		FROM establecimientos WHERE id = $1 FOR UPDATE
	`, id).Scan(
		&sector, &owner, &nombre, &resp, &comuna, &barrio, &longitud, &latitud, &precision, &fechaCaptura,
		&ruta, &subruta, &ficha.Tipo, &ficha.Descripcion, &ficha.Categoria, &ficha.Direccion,
		&ficha.BarrioVeredaTexto, &ficha.ContactoPrivado,
		&ficha.ResponsableCargo, &ficha.ResponsableTelefono, &ficha.ResponsableCorreo,
		&ficha.FormalidadEstado, &ficha.RNTEstado, &ficha.RNT,
		&ficha.Operacion, &ficha.Servicios, &ficha.Accesibilidad, &ficha.Seguridad, &ficha.Sostenibilidad, &ficha.Acuerdos,
		&rawJSON.operacionDetalle, &rawJSON.serviciosDetalle, &rawJSON.accesibilidadDetalle,
		&rawJSON.seguridadDetalle, &rawJSON.sostenibilidadDetalle, &rawJSON.acuerdosAutorizacionDetalle,
		&gpsMetodo, &gpsFecha,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	if sector == "" {
		return nil, domain.ErrNotFound
	}
	if !isAdmin && !sameActorOrNil(owner, &actorID) {
		return nil, domain.ErrForbidden
	}
	if (patch.Ruta != nil && *patch.Ruta != ruta) || (patch.Subruta != nil && *patch.Subruta != subruta) {
		return nil, domain.ErrImmutableClass
	}
	if err := hydrateFichaStructuredJSON(&ficha, rawJSON); err != nil {
		return nil, err
	}
	ficha.Ruta, ficha.Subruta = ruta, subruta
	ficha.ResponsableNombre = resp

	previousNombre, previousResp, previousComuna := nombre, resp, comuna
	previousBarrio := cloneString(barrio)
	previousFicha := *domain.CloneFichaInventario(&ficha)
	previousLatitud, previousLongitud, previousPrecision, previousFecha := latitud, longitud, precision, fechaCaptura
	previousGPSMetodo := gpsMetodo
	previousGPSFecha := cloneTime(gpsFecha)
	previous := map[string]any{
		"nombre": nombre, "comuna_codigo": comuna, "barrio_codigo": barrio,
		"ruta": ruta, "subruta": subruta, "tipo": ficha.Tipo,
		"direccion": ficha.Direccion, "gps": map[string]any{"latitud": latitud, "longitud": longitud, "precision_gps": precision},
	}
	if patch.Nombre != nil {
		nombre = *patch.Nombre
	}
	if patch.ComunaCodigo != nil {
		comuna = *patch.ComunaCodigo
	}
	if patch.BarrioCodigo != nil {
		if *patch.BarrioCodigo == "" {
			barrio = nil
		} else {
			code := *patch.BarrioCodigo
			barrio = &code
		}
	}
	if err := r.ValidateTerritory(ctx, comuna, barrio); err != nil {
		return nil, err
	}
	apply := func(dst *string, src *string) {
		if src != nil {
			*dst = *src
		}
	}
	apply(&ficha.Tipo, patch.Tipo)
	apply(&ficha.Descripcion, patch.Descripcion)
	apply(&ficha.Categoria, patch.Categoria)
	apply(&ficha.Direccion, patch.Direccion)
	apply(&ficha.BarrioVeredaTexto, patch.BarrioVeredaTexto)
	apply(&ficha.ContactoPrivado, patch.ContactoPrivado)
	if patch.ResponsableNombre != nil {
		resp = *patch.ResponsableNombre
		ficha.ResponsableNombre = *patch.ResponsableNombre
	}
	apply(&ficha.ResponsableCargo, patch.ResponsableCargo)
	apply(&ficha.ResponsableTelefono, patch.ResponsableTelefono)
	apply(&ficha.ResponsableCorreo, patch.ResponsableCorreo)
	apply(&ficha.FormalidadEstado, patch.FormalidadEstado)
	apply(&ficha.RNTEstado, patch.RNTEstado)
	apply(&ficha.RNT, patch.RNT)
	apply(&ficha.Operacion, patch.Operacion)
	apply(&ficha.Servicios, patch.Servicios)
	apply(&ficha.Accesibilidad, patch.Accesibilidad)
	apply(&ficha.Seguridad, patch.Seguridad)
	apply(&ficha.Sostenibilidad, patch.Sostenibilidad)
	apply(&ficha.Acuerdos, patch.Acuerdos)
	if patch.OperacionDetalle != nil {
		ficha.OperacionDetalle = patch.OperacionDetalle
	}
	if patch.ServiciosDetalle != nil {
		ficha.ServiciosDetalle = patch.ServiciosDetalle
	}
	if patch.AccesibilidadDetalle != nil {
		ficha.AccesibilidadDetalle = patch.AccesibilidadDetalle
	}
	if patch.SeguridadDetalle != nil {
		if patch.SeguridadDetalle.MedidasSeguridad == "" {
			ficha.SeguridadDetalle = nil
		} else {
			ficha.SeguridadDetalle = patch.SeguridadDetalle
		}
	}
	if patch.SostenibilidadDetalle != nil {
		ficha.SostenibilidadDetalle = patch.SostenibilidadDetalle
	}
	if patch.AcuerdosAutorizacionDetalle != nil {
		ficha.AcuerdosAutorizacionDetalle = patch.AcuerdosAutorizacionDetalle
	}
	if err := domain.ValidateFormalidadYRNT(ficha.FormalidadEstado, ficha.RNTEstado, ficha.RNT); err != nil {
		return nil, err
	}
	if patch.GPS != nil {
		latitud, longitud, precision = *patch.GPS.Latitud, *patch.GPS.Longitud, *patch.GPS.PrecisionGPS
		fechaCaptura = patch.GPS.FechaCaptura
		gpsMetodo = patch.GPS.Metodo
		gpsFecha = &fechaCaptura
	}
	fieldsChanged := previousNombre != nombre || previousResp != resp || previousComuna != comuna || !sameStringPointer(previousBarrio, barrio) ||
		!domain.SameFichaInventario(previousFicha, ficha) || previousLatitud != latitud || previousLongitud != longitud ||
		previousPrecision != precision || !previousFecha.Equal(fechaCaptura) || previousGPSMetodo != gpsMetodo ||
		!sameTimePointer(previousGPSFecha, gpsFecha)
	var result *domain.PrioritizationResult
	var computed *domain.PrioritizationResult
	var effectiveScores domain.PrioritizationScores
	var effectiveObs *domain.PrioritizationObservations
	priorityChanged := false
	if patch.Prioritization != nil || patch.PriorizacionObservaciones != nil {
		var p, a, s, q, l, ar, pr float64
		var version, classification string
		var total float64
		var obsP, obsA, obsS, obsQ, obsL, obsAr, obsPr *string
		readErr := tx.QueryRow(ctx, `
			SELECT version_formula, pertinencia::double precision, accesibilidad::double precision,
				sostenibilidad::double precision, calidad_seguridad::double precision,
				logistica::double precision, articulacion::double precision, promocion::double precision,
				puntaje_total::double precision, clasificacion,
				obs_pertinencia, obs_accesibilidad, obs_sostenibilidad, obs_calidad_seguridad,
				obs_logistica, obs_articulacion, obs_promocion
			FROM priorizaciones_establecimiento
			WHERE establecimiento_id = $1
			ORDER BY creado_en DESC, id DESC LIMIT 1 FOR UPDATE
		`, id).Scan(&version, &p, &a, &s, &q, &l, &ar, &pr, &total, &classification,
			&obsP, &obsA, &obsS, &obsQ, &obsL, &obsAr, &obsPr)

		formulaVersion := patch.VersionFormula
		if formulaVersion == "" {
			formulaVersion = domain.PrioritizationFormulaV1
		}
		if errors.Is(readErr, pgx.ErrNoRows) {
			if patch.Prioritization == nil {
				return nil, fmt.Errorf("%w: no existe evaluación previa para adjuntar observaciones", domain.ErrValidation)
			}
			effectiveScores = *patch.Prioritization
			effectiveObs = domain.NormalizePrioritizationObservations(patch.PriorizacionObservaciones)
			computedResult, computeErr := domain.ComputePrioritization(effectiveScores, formulaVersion)
			if computeErr != nil {
				return nil, computeErr
			}
			computed = &computedResult
			result = computed
			priorityChanged = true
		} else if readErr != nil {
			return nil, readErr
		} else {
			latest := domain.PrioritizationScores{
				Pertinencia: &p, Accesibilidad: &a, Sostenibilidad: &s, CalidadSeguridad: &q,
				Logistica: &l, Articulacion: &ar, Promocion: &pr,
			}
			latestObs := domain.NormalizePrioritizationObservations(&domain.PrioritizationObservations{
				Pertinencia: obsP, Accesibilidad: obsA, Sostenibilidad: obsS, CalidadSeguridad: obsQ,
				Logistica: obsL, Articulacion: obsAr, Promocion: obsPr,
			})
			if patch.Prioritization != nil {
				effectiveScores = *patch.Prioritization
			} else {
				effectiveScores = latest
				if patch.VersionFormula == "" {
					formulaVersion = version
				}
			}
			effectiveObs = latestObs
			if patch.PriorizacionObservaciones != nil {
				effectiveObs = domain.NormalizePrioritizationObservations(patch.PriorizacionObservaciones)
			}
			computedResult, computeErr := domain.ComputePrioritization(effectiveScores, formulaVersion)
			if computeErr != nil {
				return nil, computeErr
			}
			computed = &computedResult
			result = computed
			scoresChanged := version != computed.VersionFormula || !samePrioritizationScores(latest, effectiveScores)
			obsChanged := patch.PriorizacionObservaciones != nil && !domain.SamePrioritizationObservations(latestObs, effectiveObs)
			priorityChanged = scoresChanged || obsChanged
			previous["priorizacion"] = domain.PrioritizationResult{
				VersionFormula: version, PuntajeTotal: total, Clasificacion: classification,
			}
		}
	}
	changed := fieldsChanged || priorityChanged
	if !changed {
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		updated, _, err := r.GetAdminByID(ctx, id)
		return updated, err
	}
	opJSON, err := marshalNullableJSON(ficha.OperacionDetalle)
	if err != nil {
		return nil, err
	}
	servJSON, err := marshalNullableJSON(ficha.ServiciosDetalle)
	if err != nil {
		return nil, err
	}
	accJSON, err := marshalNullableJSON(ficha.AccesibilidadDetalle)
	if err != nil {
		return nil, err
	}
	segJSON, err := marshalNullableJSON(ficha.SeguridadDetalle)
	if err != nil {
		return nil, err
	}
	sostJSON, err := marshalNullableJSON(ficha.SostenibilidadDetalle)
	if err != nil {
		return nil, err
	}
	acJSON, err := marshalNullableJSON(ficha.AcuerdosAutorizacionDetalle)
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `
		UPDATE establecimientos SET
			nombre = $2, responsable = NULLIF($3, ''), comuna_codigo = $4, barrio_codigo = $5,
			ubicacion = ST_SetSRID(ST_MakePoint($6, $7), 4326), precision_gps = $8,
			fecha_captura = $9, tipo = $10, descripcion = $11, categoria = $12,
			direccion = $13, barrio_vereda_texto = $14, contacto_privado = NULLIF($15, ''),
			responsable_cargo = NULLIF($16, ''), responsable_telefono = NULLIF($17, ''),
			responsable_correo = NULLIF($18, ''), formalidad_estado = NULLIF($19, ''),
			rnt_estado = NULLIF($20, ''), rnt = NULLIF($21, ''),
			operacion = $22, servicios = $23, accesibilidad = $24, seguridad = $25,
			sostenibilidad = $26, acuerdos = $27,
			operacion_detalle = $28::jsonb, servicios_detalle = $29::jsonb,
			accesibilidad_detalle = $30::jsonb, seguridad_detalle = $31::jsonb,
			sostenibilidad_detalle = $32::jsonb, acuerdos_autorizacion_detalle = $33::jsonb,
			gps_metodo = NULLIF($34, ''), gps_fecha_captura = $35, actualizado_en = NOW()
		WHERE id = $1
	`, id, nombre, resp, comuna, barrio, longitud, latitud, precision, fechaCaptura,
		ficha.Tipo, ficha.Descripcion, ficha.Categoria, ficha.Direccion, ficha.BarrioVeredaTexto,
		ficha.ContactoPrivado, ficha.ResponsableCargo, ficha.ResponsableTelefono,
		ficha.ResponsableCorreo, ficha.FormalidadEstado, ficha.RNTEstado, ficha.RNT,
		ficha.Operacion, ficha.Servicios, ficha.Accesibilidad, ficha.Seguridad,
		ficha.Sostenibilidad, ficha.Acuerdos,
		opJSON, servJSON, accJSON, segJSON, sostJSON, acJSON,
		gpsMetodo, gpsFecha)
	if err != nil {
		return nil, err
	}
	if priorityChanged && result != nil {
		oP, oA, oS, oQ, oL, oAr, oPr := obsColumnsFromPtr(effectiveObs)
		_, err = tx.Exec(ctx, `
			INSERT INTO priorizaciones_establecimiento (
				establecimiento_id, version_formula, pertinencia, accesibilidad,
				sostenibilidad, calidad_seguridad, logistica, articulacion, promocion,
				puntaje_total, clasificacion, creado_por,
				obs_pertinencia, obs_accesibilidad, obs_sostenibilidad,
				obs_calidad_seguridad, obs_logistica, obs_articulacion, obs_promocion
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
		`, id, computed.VersionFormula, *effectiveScores.Pertinencia, *effectiveScores.Accesibilidad,
			*effectiveScores.Sostenibilidad, *effectiveScores.CalidadSeguridad, *effectiveScores.Logistica,
			*effectiveScores.Articulacion, *effectiveScores.Promocion, computed.PuntajeTotal,
			computed.Clasificacion, actorID,
			oP, oA, oS, oQ, oL, oAr, oPr)
		if err != nil {
			return nil, err
		}
	}
	newDetail := map[string]any{
		"nombre": nombre, "comuna_codigo": comuna, "barrio_codigo": barrio,
		"ruta": ruta, "subruta": subruta, "tipo": ficha.Tipo,
		"direccion": ficha.Direccion, "gps": map[string]any{"latitud": latitud, "longitud": longitud, "precision_gps": precision},
		"priorizacion": result,
	}
	if result == nil {
		if previousResult, ok := previous["priorizacion"]; ok {
			newDetail["priorizacion"] = previousResult
		}
	}
	previousJSON, _ := json.Marshal(previous)
	newJSON, _ := json.Marshal(newDetail)
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_anterior, detalle_nuevo)
		VALUES ($1,$2,'ACTUALIZACION_FICHA',$3::jsonb,$4::jsonb)
	`, id, actorID, previousJSON, newJSON); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	updated, _, err := r.GetAdminByID(ctx, id)
	return updated, err
}

func (r *Repository) ListPrioritizations(ctx context.Context, establecimientoID uuid.UUID) ([]domain.PrioritizationEvaluation, error) {
	return listPrioritizations(ctx, r.pool, establecimientoID)
}

func listPrioritizations(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, establecimientoID uuid.UUID) ([]domain.PrioritizationEvaluation, error) {
	rows, err := q.Query(ctx, `
		SELECT id, establecimiento_id, version_formula,
			pertinencia::double precision, accesibilidad::double precision,
			sostenibilidad::double precision, calidad_seguridad::double precision,
			logistica::double precision, articulacion::double precision,
			promocion::double precision, puntaje_total::double precision,
			clasificacion, creado_por, creado_en,
			obs_pertinencia, obs_accesibilidad, obs_sostenibilidad,
			obs_calidad_seguridad, obs_logistica, obs_articulacion, obs_promocion
		FROM priorizaciones_establecimiento
		WHERE establecimiento_id = $1
		ORDER BY creado_en ASC, id ASC
	`, establecimientoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var evaluations []domain.PrioritizationEvaluation
	for rows.Next() {
		var evaluation domain.PrioritizationEvaluation
		var pertinencia, accesibilidad, sostenibilidad, calidadSeguridad, logistica, articulacion, promocion float64
		var obsP, obsA, obsS, obsQ, obsL, obsAr, obsPr *string
		if err := rows.Scan(
			&evaluation.ID, &evaluation.EstablecimientoID, &evaluation.VersionFormula,
			&pertinencia, &accesibilidad, &sostenibilidad, &calidadSeguridad,
			&logistica, &articulacion, &promocion, &evaluation.PuntajeTotal,
			&evaluation.Clasificacion, &evaluation.UsuarioID, &evaluation.CreadoEn,
			&obsP, &obsA, &obsS, &obsQ, &obsL, &obsAr, &obsPr,
		); err != nil {
			return nil, err
		}
		evaluation.PrioritizationScores = domain.PrioritizationScores{
			Pertinencia:      &pertinencia,
			Accesibilidad:    &accesibilidad,
			Sostenibilidad:   &sostenibilidad,
			CalidadSeguridad: &calidadSeguridad,
			Logistica:        &logistica,
			Articulacion:     &articulacion,
			Promocion:        &promocion,
		}
		evaluation.Observaciones = domain.NormalizePrioritizationObservations(&domain.PrioritizationObservations{
			Pertinencia:      obsP,
			Accesibilidad:    obsA,
			Sostenibilidad:   obsS,
			CalidadSeguridad: obsQ,
			Logistica:        obsL,
			Articulacion:     obsAr,
			Promocion:        obsPr,
		})
		evaluations = append(evaluations, evaluation)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return evaluations, nil
}

func (r *Repository) ListInventoryPhotos(ctx context.Context, establecimientoID uuid.UUID) ([]domain.InventoryPhoto, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, establecimiento_id, orden, mime_type, tamano, checksum,
			es_privado, creado_por, fecha_creacion, storage_key
		FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND eliminada_en IS NULL
		ORDER BY orden ASC
	`, establecimientoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var photos []domain.InventoryPhoto
	for rows.Next() {
		var photo domain.InventoryPhoto
		if err := rows.Scan(
			&photo.ID, &photo.EstablecimientoID, &photo.Orden, &photo.MimeType,
			&photo.Size, &photo.SHA256, &photo.EsPrivado, &photo.CreadoPor,
			&photo.FechaCreacion, &photo.StorageKey,
		); err != nil {
			return nil, err
		}
		photos = append(photos, photo)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return photos, nil
}

func (r *Repository) GetInventoryPhoto(ctx context.Context, establecimientoID, photoID uuid.UUID) (*domain.InventoryPhoto, error) {
	var photo domain.InventoryPhoto
	err := r.pool.QueryRow(ctx, `
		SELECT id, establecimiento_id, orden, mime_type, tamano, checksum,
			es_privado, creado_por, fecha_creacion, storage_key
		FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND id = $2 AND eliminada_en IS NULL
	`, establecimientoID, photoID).Scan(
		&photo.ID, &photo.EstablecimientoID, &photo.Orden, &photo.MimeType,
		&photo.Size, &photo.SHA256, &photo.EsPrivado, &photo.CreadoPor,
		&photo.FechaCreacion, &photo.StorageKey,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &photo, nil
}

func lockInventoryEstablishment(ctx context.Context, tx pgx.Tx, id uuid.UUID, actorID uuid.UUID, isAdmin bool) error {
	var owner *uuid.UUID
	var sector string
	err := tx.QueryRow(ctx, `
		SELECT creado_por, COALESCE(sector_codigo, '')
		FROM establecimientos WHERE id = $1 FOR UPDATE
	`, id).Scan(&owner, &sector)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if sector == "" {
		return domain.ErrNotFound
	}
	if !isAdmin && !sameActorOrNil(owner, &actorID) {
		return domain.ErrForbidden
	}
	return nil
}

func (r *Repository) SaveInventoryPhoto(ctx context.Context, id uuid.UUID, photo domain.InventoryPhoto, replacePhotoID *uuid.UUID, actorID uuid.UUID, isAdmin bool) (*domain.InventoryPhoto, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockInventoryEstablishment(ctx, tx, id, actorID, isAdmin); err != nil {
		return nil, err
	}
	if photo.ID == uuid.Nil || photo.EstablecimientoID != id {
		return nil, domain.ErrValidation
	}
	var existingEstablishment uuid.UUID
	var existingChecksum string
	var existingDeleted *time.Time
	err = tx.QueryRow(ctx, `
		SELECT establecimiento_id, checksum, eliminada_en
		FROM establecimiento_fotografias WHERE id = $1
	`, photo.ID).Scan(&existingEstablishment, &existingChecksum, &existingDeleted)
	if err == nil {
		if existingEstablishment == id && existingDeleted == nil && strings.EqualFold(existingChecksum, photo.SHA256) {
			if err := tx.Commit(ctx); err != nil {
				return nil, err
			}
			return r.GetInventoryPhoto(ctx, id, photo.ID)
		}
		return nil, domain.ErrConflict
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	rows, err := tx.Query(ctx, `
		SELECT id, orden FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND eliminada_en IS NULL
		ORDER BY orden FOR UPDATE
	`, id)
	if err != nil {
		return nil, err
	}
	active := make(map[uuid.UUID]int)
	for rows.Next() {
		var photoID uuid.UUID
		var order int
		if err := rows.Scan(&photoID, &order); err != nil {
			rows.Close()
			return nil, err
		}
		active[photoID] = order
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	order := len(active) + 1
	if replacePhotoID != nil {
		oldOrder, exists := active[*replacePhotoID]
		if !exists || *replacePhotoID == photo.ID {
			return nil, domain.ErrNotFound
		}
		order = oldOrder
		if _, err := tx.Exec(ctx, `
			UPDATE establecimiento_fotografias
			SET eliminada_en = NOW(), eliminada_por = $3
			WHERE establecimiento_id = $1 AND id = $2 AND eliminada_en IS NULL
		`, id, *replacePhotoID, actorID); err != nil {
			return nil, err
		}
	} else if len(active) >= 5 {
		return nil, domain.ErrPhotoLimit
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO establecimiento_fotografias (
			id, establecimiento_id, orden, archivo_id, storage_key,
			mime_type, tamano, checksum, es_privado, creado_por
		) VALUES ($1,$2,$3,NULL,$4,$5,$6,$7,TRUE,$8)
	`, photo.ID, id, order, photo.StorageKey, photo.MimeType, photo.Size, photo.SHA256, actorID); err != nil {
		return nil, err
	}
	action := "ADICION_FOTOGRAFIA"
	if replacePhotoID != nil {
		action = "REEMPLAZO_FOTOGRAFIA"
	}
	detail, _ := json.Marshal(map[string]any{"foto_id": photo.ID, "reemplaza_foto_id": replacePhotoID, "checksum": photo.SHA256, "orden": order})
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_nuevo)
		VALUES ($1,$2,$3,$4::jsonb)
	`, id, actorID, action, detail); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return r.GetInventoryPhoto(ctx, id, photo.ID)
}

func (r *Repository) DeleteInventoryPhoto(ctx context.Context, id, photoID, actorID uuid.UUID, isAdmin bool) error {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockInventoryEstablishment(ctx, tx, id, actorID, isAdmin); err != nil {
		return err
	}
	var order int
	err = tx.QueryRow(ctx, `
		SELECT orden FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND id = $2 AND eliminada_en IS NULL
		FOR UPDATE
	`, id, photoID).Scan(&order)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			var alreadyDeleted bool
			if existsErr := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM establecimiento_fotografias
					WHERE establecimiento_id = $1 AND id = $2 AND eliminada_en IS NOT NULL
				)
			`, id, photoID).Scan(&alreadyDeleted); existsErr != nil {
				return existsErr
			}
			if alreadyDeleted {
				return tx.Commit(ctx)
			}
			return domain.ErrNotFound
		}
		return err
	}
	var activeCount int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND eliminada_en IS NULL
	`, id).Scan(&activeCount); err != nil {
		return err
	}
	if activeCount <= 1 {
		return domain.ErrLastPhoto
	}
	if _, err := tx.Exec(ctx, `
		UPDATE establecimiento_fotografias
		SET eliminada_en = NOW(), eliminada_por = $3
		WHERE establecimiento_id = $1 AND id = $2
	`, id, photoID, actorID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `SET CONSTRAINTS establecimiento_fotografias_orden_activa_key DEFERRED`); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		WITH ordered AS (
			SELECT id, ROW_NUMBER() OVER (ORDER BY orden, id)::SMALLINT AS new_order
			FROM establecimiento_fotografias
			WHERE establecimiento_id = $1 AND eliminada_en IS NULL
		)
		UPDATE establecimiento_fotografias f
		SET orden = ordered.new_order
		FROM ordered
		WHERE f.id = ordered.id
	`, id); err != nil {
		return err
	}
	detail, _ := json.Marshal(map[string]any{"foto_id": photoID, "orden_anterior": order})
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_nuevo)
		VALUES ($1,$2,'ELIMINACION_FOTOGRAFIA',$3::jsonb)
	`, id, actorID, detail); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) ReorderInventoryPhotos(ctx context.Context, id uuid.UUID, photoIDs []uuid.UUID, actorID uuid.UUID, isAdmin bool) ([]domain.InventoryPhoto, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockInventoryEstablishment(ctx, tx, id, actorID, isAdmin); err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `
		SELECT id, orden FROM establecimiento_fotografias
		WHERE establecimiento_id = $1 AND eliminada_en IS NULL
		ORDER BY orden FOR UPDATE
	`, id)
	if err != nil {
		return nil, err
	}
	active := make(map[uuid.UUID]struct{})
	currentOrder := make([]uuid.UUID, 0, 5)
	for rows.Next() {
		var photoID uuid.UUID
		var position int
		if err := rows.Scan(&photoID, &position); err != nil {
			rows.Close()
			return nil, err
		}
		active[photoID] = struct{}{}
		currentOrder = append(currentOrder, photoID)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	if len(active) < 1 || len(active) > 5 || len(photoIDs) != len(active) {
		return nil, domain.ErrValidation
	}
	seen := make(map[uuid.UUID]struct{}, len(photoIDs))
	for _, photoID := range photoIDs {
		if _, exists := active[photoID]; !exists {
			return nil, domain.ErrValidation
		}
		if _, duplicate := seen[photoID]; duplicate {
			return nil, domain.ErrValidation
		}
		seen[photoID] = struct{}{}
	}
	unchanged := true
	for i := range currentOrder {
		if currentOrder[i] != photoIDs[i] {
			unchanged = false
			break
		}
	}
	if unchanged {
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return r.ListInventoryPhotos(ctx, id)
	}
	if _, err := tx.Exec(ctx, `SET CONSTRAINTS establecimiento_fotografias_orden_activa_key DEFERRED`); err != nil {
		return nil, err
	}
	for position, photoID := range photoIDs {
		if _, err := tx.Exec(ctx, `
			UPDATE establecimiento_fotografias SET orden = $3
			WHERE establecimiento_id = $1 AND id = $2 AND eliminada_en IS NULL
		`, id, photoID, position+1); err != nil {
			return nil, err
		}
	}
	detail, _ := json.Marshal(map[string]any{"photo_ids": photoIDs})
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_nuevo)
		VALUES ($1,$2,'REORDEN_FOTOGRAFIAS',$3::jsonb)
	`, id, actorID, detail); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return r.ListInventoryPhotos(ctx, id)
}
