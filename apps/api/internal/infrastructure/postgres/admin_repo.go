package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (r *Repository) GetAdminByID(ctx context.Context, id uuid.UUID) (*domain.AdminEstablecimiento, []domain.AuditEntry, error) {
	var item domain.AdminEstablecimiento
	var fotoID, miniID *uuid.UUID
	var coID, firmaID *uuid.UUID
	var coNombre, coVersion, coHash *string
	var coAceptado *bool
	var coFecha *time.Time
	var gpsMethod *string
	var gpsCapturedAt *time.Time
	var ficha domain.FichaInventario
	var rawJSON rawFichaJSON

	err := r.pool.QueryRow(ctx, `
		SELECT
			e.id, e.codigo, e.nombre, COALESCE(e.responsable, ''),
			e.comuna_codigo, c.nombre,
			e.barrio_codigo, b.nombre,
			ST_X(e.ubicacion), ST_Y(e.ubicacion), e.precision_gps,
			e.fecha_captura, e.fecha_sincronizacion, e.actualizado_en, e.estado,
			e.arcgis_object_id, e.arcgis_global_id, e.creado_por, COALESCE(autor.nombre, ''), COALESCE(e.sector_codigo, ''),
			e.ruta, e.subruta, e.tipo, e.descripcion, e.categoria, e.direccion,
			e.barrio_vereda_texto, COALESCE(e.contacto_privado, ''),
			COALESCE(e.responsable_cargo, ''), COALESCE(e.responsable_telefono, ''), COALESCE(e.responsable_correo, ''),
			COALESCE(e.formalidad_estado, ''), COALESCE(e.rnt_estado, ''), COALESCE(e.rnt, ''),
			e.operacion, e.servicios, e.accesibilidad, e.seguridad, e.sostenibilidad, e.acuerdos,
			e.operacion_detalle, e.servicios_detalle, e.accesibilidad_detalle,
			e.seguridad_detalle, e.sostenibilidad_detalle, e.acuerdos_autorizacion_detalle,
			e.gps_metodo, e.gps_fecha_captura,
			af.id, am.id,
			co.id, co.nombre_firmante, co.aceptado, co.version_terminos, co.hash_contenido, co.firma_archivo_id, co.fecha_aceptacion
		FROM establecimientos e
		JOIN comunas_corregimientos c ON c.codigo = e.comuna_codigo
		LEFT JOIN barrios b ON b.codigo = e.barrio_codigo
		LEFT JOIN usuarios autor ON autor.id = e.creado_por
		LEFT JOIN archivos af ON af.establecimiento_id = e.id AND af.tipo = 'fotografia'
		LEFT JOIN archivos am ON am.establecimiento_id = e.id AND am.tipo = 'miniatura'
		LEFT JOIN consentimientos co ON co.establecimiento_id = e.id
		WHERE e.id = $1
	`, id).Scan(
		&item.ID, &item.Codigo, &item.Nombre, &item.Responsable,
		&item.ComunaCodigo, &item.ComunaNombre,
		&item.BarrioCodigo, &item.BarrioNombre,
		&item.Longitud, &item.Latitud, &item.PrecisionGPS,
		&item.FechaCaptura, &item.FechaSincronizacion, &item.ActualizadoEn, &item.Estado,
		&item.ArcGISObjectID, &item.ArcGISGlobalID, &item.CreadoPor, &item.CreadoPorNombre,
		&item.SectorCodigo,
		&ficha.Ruta, &ficha.Subruta, &ficha.Tipo, &ficha.Descripcion, &ficha.Categoria,
		&ficha.Direccion, &ficha.BarrioVeredaTexto, &ficha.ContactoPrivado,
		&ficha.ResponsableCargo, &ficha.ResponsableTelefono, &ficha.ResponsableCorreo,
		&ficha.FormalidadEstado, &ficha.RNTEstado, &ficha.RNT,
		&ficha.Operacion, &ficha.Servicios, &ficha.Accesibilidad, &ficha.Seguridad,
		&ficha.Sostenibilidad, &ficha.Acuerdos,
		&rawJSON.operacionDetalle, &rawJSON.serviciosDetalle, &rawJSON.accesibilidadDetalle,
		&rawJSON.seguridadDetalle, &rawJSON.sostenibilidadDetalle, &rawJSON.acuerdosAutorizacionDetalle,
		&gpsMethod, &gpsCapturedAt,
		&fotoID, &miniID,
		&coID, &coNombre, &coAceptado, &coVersion, &coHash, &firmaID, &coFecha,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil, domain.ErrNotFound
		}
		return nil, nil, err
	}

	if fotoID != nil {
		u := fmt.Sprintf("/api/v1/files/public/%s", fotoID.String())
		item.FotografiaURL = &u
	}
	if miniID != nil {
		u := fmt.Sprintf("/api/v1/files/public/%s", miniID.String())
		item.MiniaturaURL = &u
	}
	if item.SectorCodigo != "" {
		if err := hydrateFichaStructuredJSON(&ficha, rawJSON); err != nil {
			return nil, nil, err
		}
		ficha.ResponsableNombre = item.Responsable
		item.Ficha = &ficha
		item.Tipo, item.Ruta, item.Subruta = ficha.Tipo, ficha.Ruta, ficha.Subruta
		if gpsMethod != nil && gpsCapturedAt != nil {
			lat, lng, precision := item.Latitud, item.Longitud, item.PrecisionGPS
			item.GPS = &domain.GPSCapture{
				Latitud: &lat, Longitud: &lng, PrecisionGPS: &precision,
				Metodo: *gpsMethod, FechaCaptura: *gpsCapturedAt,
			}
		}
		item.Priorizaciones, err = r.ListPrioritizations(ctx, id)
		if err != nil {
			return nil, nil, err
		}
		item.Fotografias, err = r.ListInventoryPhotos(ctx, id)
		if err != nil {
			return nil, nil, err
		}
	}
	if coID != nil && firmaID != nil && coNombre != nil && coVersion != nil && coHash != nil && coAceptado != nil {
		c := domain.Consentimiento{
			ID:                *coID,
			EstablecimientoID: item.ID,
			NombreFirmante:    *coNombre,
			Aceptado:          *coAceptado,
			VersionTerminos:   *coVersion,
			HashContenido:     *coHash,
			FirmaArchivoID:    *firmaID,
		}
		if coFecha != nil {
			c.FechaAceptacion = *coFecha
		}
		item.Consentimiento = &c
	}

	auditRows, err := r.pool.Query(ctx, `
		SELECT a.id, a.establecimiento_id, a.usuario_id, COALESCE(u.nombre, 'Sistema'), a.accion, a.detalle_anterior, a.detalle_nuevo, a.creado_en
		FROM auditoria a
		LEFT JOIN usuarios u ON u.id = a.usuario_id
		WHERE a.establecimiento_id = $1
		ORDER BY a.creado_en DESC
	`, id)
	if err != nil {
		return nil, nil, err
	}
	defer auditRows.Close()

	var audit []domain.AuditEntry
	for auditRows.Next() {
		var entry domain.AuditEntry
		var prevRaw, newRaw []byte
		if err := auditRows.Scan(
			&entry.ID, &entry.EstablecimientoID, &entry.UsuarioID, &entry.UsuarioNombre,
			&entry.Accion, &prevRaw, &newRaw, &entry.CreadoEn,
		); err != nil {
			return nil, nil, err
		}
		if len(prevRaw) > 0 {
			_ = json.Unmarshal(prevRaw, &entry.DetalleAnterior)
		}
		if len(newRaw) > 0 {
			_ = json.Unmarshal(newRaw, &entry.DetalleNuevo)
		}
		audit = append(audit, entry)
	}

	return &item, audit, nil
}

func (r *Repository) UpdateEstablishment(ctx context.Context, id uuid.UUID, patch domain.EstablishmentUpdate, actorID uuid.UUID) (*domain.AdminEstablecimiento, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var prevNombre, prevResp, prevComuna, prevEstado, prevSector string
	var prevBarrio *string
	err = tx.QueryRow(ctx, `
		SELECT nombre, COALESCE(responsable, ''), comuna_codigo, barrio_codigo, estado, COALESCE(sector_codigo, '')
		FROM establecimientos
		WHERE id = $1
		FOR UPDATE
	`, id).Scan(&prevNombre, &prevResp, &prevComuna, &prevBarrio, &prevEstado, &prevSector)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	newNombre := prevNombre
	if patch.Nombre != nil {
		newNombre = *patch.Nombre
	}
	newResp := prevResp
	if patch.Responsable != nil {
		newResp = *patch.Responsable
	}
	newComuna := prevComuna
	newBarrio := prevBarrio
	if patch.ComunaCodigo != nil {
		newComuna = *patch.ComunaCodigo
		if patch.BarrioCodigo != nil && *patch.BarrioCodigo != "" {
			newBarrio = patch.BarrioCodigo
		} else {
			newBarrio = nil
		}
	} else if patch.BarrioCodigo != nil {
		if *patch.BarrioCodigo == "" {
			newBarrio = nil
		} else {
			newBarrio = patch.BarrioCodigo
		}
	}
	newEstado := prevEstado
	if patch.Estado != nil {
		newEstado = *patch.Estado
	}

	if err := r.ValidateTerritory(ctx, newComuna, newBarrio); err != nil {
		return nil, err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE establecimientos
		SET nombre = $2,
		    responsable = NULLIF($3, ''),
		    comuna_codigo = $4,
		    barrio_codigo = $5,
		    estado = $6,
		    actualizado_en = NOW()
		WHERE id = $1
	`, id, newNombre, newResp, newComuna, newBarrio, newEstado); err != nil {
		return nil, err
	}

	var prioritizationResult *domain.PrioritizationResult
	if patch.Prioritization != nil || patch.PriorizacionObservaciones != nil {
		if prevSector == "" {
			return nil, fmt.Errorf("%w: solo las fichas con sector aceptan nuevas evaluaciones", domain.ErrValidation)
		}
		if err := domain.ValidatePrioritizationObservations(patch.PriorizacionObservaciones); err != nil {
			return nil, err
		}
		var history []domain.PrioritizationEvaluation
		if patch.Prioritization == nil || patch.PriorizacionObservaciones == nil {
			var histErr error
			history, histErr = listPrioritizations(ctx, tx, id)
			if histErr != nil {
				return nil, histErr
			}
		}
		var scores domain.PrioritizationScores
		if patch.Prioritization != nil {
			scores = *patch.Prioritization
		} else {
			if len(history) == 0 {
				return nil, fmt.Errorf("%w: no existe evaluación previa para adjuntar observaciones", domain.ErrValidation)
			}
			scores = history[len(history)-1].PrioritizationScores
		}
		result, err := domain.ComputePrioritization(scores, domain.PrioritizationFormulaV1)
		if err != nil {
			return nil, err
		}
		prioritizationResult = &result
		effectiveObs := patch.PriorizacionObservaciones
		if effectiveObs == nil && len(history) > 0 {
			effectiveObs = history[len(history)-1].Observaciones
		}
		oP, oA, oS, oQ, oL, oAr, oPr := obsColumnsFromPtr(effectiveObs)
		if _, err := tx.Exec(ctx, `
			INSERT INTO priorizaciones_establecimiento (
				establecimiento_id, version_formula, pertinencia, accesibilidad,
				sostenibilidad, calidad_seguridad, logistica, articulacion, promocion,
				puntaje_total, clasificacion, creado_por,
				obs_pertinencia, obs_accesibilidad, obs_sostenibilidad,
				obs_calidad_seguridad, obs_logistica, obs_articulacion, obs_promocion
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
		`, id, result.VersionFormula,
			*scores.Pertinencia, *scores.Accesibilidad, *scores.Sostenibilidad,
			*scores.CalidadSeguridad, *scores.Logistica, *scores.Articulacion, *scores.Promocion,
			result.PuntajeTotal, result.Clasificacion, actorID,
			oP, oA, oS, oQ, oL, oAr, oPr); err != nil {
			return nil, err
		}
	}

	accion := "ACTUALIZACION_ADMIN"
	if prevEstado != newEstado && newEstado == domain.EstadoInactivo {
		accion = "DESACTIVACION_ADMIN"
	}
	prevJSON, _ := json.Marshal(map[string]any{
		"nombre":        prevNombre,
		"responsable":   prevResp,
		"comuna_codigo": prevComuna,
		"barrio_codigo": prevBarrio,
		"estado":        prevEstado,
	})
	newJSON, _ := json.Marshal(map[string]any{
		"nombre":        newNombre,
		"responsable":   newResp,
		"comuna_codigo": newComuna,
		"barrio_codigo": newBarrio,
		"estado":        newEstado,
		"priorizacion":  prioritizationResult,
	})
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_anterior, detalle_nuevo)
		VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
	`, id, actorID, accion, prevJSON, newJSON); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	updated, _, err := r.GetAdminByID(ctx, id)
	return updated, err
}

func (r *Repository) GetAdminMetrics(ctx context.Context) (domain.AdminMetrics, error) {
	var m domain.AdminMetrics
	err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE estado = 'activo'),
			COUNT(*) FILTER (WHERE estado = 'inactivo'),
			COUNT(*) FILTER (WHERE fecha_captura >= NOW() - INTERVAL '7 days')
		FROM establecimientos
	`).Scan(&m.TotalActivos, &m.TotalInactivos, &m.Recientes7Dias)
	if err != nil {
		return m, err
	}

	err = r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE estado IN ('pendiente', 'procesando')),
			COUNT(*) FILTER (WHERE estado = 'fallido')
		FROM trabajos_sincronizacion
	`).Scan(&m.PendientesArcGIS, &m.ErroresSync)
	if err != nil {
		return m, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT c.codigo, c.nombre, COUNT(e.id) AS qty
		FROM comunas_corregimientos c
		LEFT JOIN establecimientos e ON e.comuna_codigo = c.codigo AND e.estado = 'activo'
		GROUP BY c.codigo, c.nombre
		HAVING COUNT(e.id) > 0
		ORDER BY qty DESC, c.codigo ASC
	`)
	if err != nil {
		return m, err
	}
	defer rows.Close()

	for rows.Next() {
		var tm domain.TerritoryMetric
		if err := rows.Scan(&tm.ComunaCodigo, &tm.ComunaNombre, &tm.Cantidad); err != nil {
			return m, err
		}
		m.PorTerritorio = append(m.PorTerritorio, tm)
	}
	return m, nil
}

func (r *Repository) ListSyncJobs(ctx context.Context, limit int) ([]domain.SyncJob, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT j.id, j.establecimiento_id, e.codigo, e.nombre, j.destino, j.estado, j.intentos, j.ultimo_error, j.proximo_reintento, j.creado_en, j.actualizado_en
		FROM trabajos_sincronizacion j
		JOIN establecimientos e ON e.id = j.establecimiento_id
		ORDER BY j.actualizado_en DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var jobs []domain.SyncJob
	for rows.Next() {
		var j domain.SyncJob
		if err := rows.Scan(
			&j.ID, &j.EstablecimientoID, &j.EstablecimientoCod, &j.EstablecimientoNom,
			&j.Destino, &j.Estado, &j.Intentos, &j.UltimoError, &j.ProximoReintento,
			&j.CreadoEn, &j.ActualizadoEn,
		); err != nil {
			return nil, err
		}
		jobs = append(jobs, j)
	}
	return jobs, nil
}

func (r *Repository) RetrySyncJob(ctx context.Context, jobID uuid.UUID) (*domain.SyncJob, error) {
	var j domain.SyncJob
	err := r.pool.QueryRow(ctx, `
		UPDATE trabajos_sincronizacion
		SET estado = 'pendiente',
		    intentos = intentos + 1,
		    ultimo_error = NULL,
		    proximo_reintento = NOW(),
		    actualizado_en = NOW()
		WHERE id = $1 AND estado IN ('fallido', 'pendiente')
		RETURNING id, establecimiento_id, destino, estado, intentos, ultimo_error, proximo_reintento, creado_en, actualizado_en
	`, jobID).Scan(
		&j.ID, &j.EstablecimientoID, &j.Destino, &j.Estado, &j.Intentos,
		&j.UltimoError, &j.ProximoReintento, &j.CreadoEn, &j.ActualizadoEn,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			var exists bool
			if qErr := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM trabajos_sincronizacion WHERE id = $1)`, jobID).Scan(&exists); qErr == nil && exists {
				return nil, fmt.Errorf("%w: solo se reencolan trabajos fallidos o pendientes", domain.ErrConflict)
			}
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &j, nil
}
