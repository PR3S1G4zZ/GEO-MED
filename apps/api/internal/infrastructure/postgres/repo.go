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
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) Ping(ctx context.Context) error {
	return r.pool.Ping(ctx)
}

func (r *Repository) GetCatalog(ctx context.Context) ([]domain.ComunaCorregimiento, []domain.Barrio, error) {
	cRows, err := r.pool.Query(ctx, `SELECT codigo, nombre, tipo, identifica FROM comunas_corregimientos ORDER BY codigo`)
	if err != nil {
		return nil, nil, err
	}
	defer cRows.Close()

	var comunas []domain.ComunaCorregimiento
	for cRows.Next() {
		var c domain.ComunaCorregimiento
		if err := cRows.Scan(&c.Codigo, &c.Nombre, &c.Tipo, &c.Identifica); err != nil {
			return nil, nil, err
		}
		comunas = append(comunas, c)
	}

	bRows, err := r.pool.Query(ctx, `SELECT codigo, comuna_codigo, nombre, tipo_oficial FROM barrios ORDER BY codigo`)
	if err != nil {
		return nil, nil, err
	}
	defer bRows.Close()

	var barrios []domain.Barrio
	for bRows.Next() {
		var b domain.Barrio
		if err := bRows.Scan(&b.Codigo, &b.ComunaCodigo, &b.Nombre, &b.TipoOficial); err != nil {
			return nil, nil, err
		}
		barrios = append(barrios, b)
	}
	return comunas, barrios, nil
}

func (r *Repository) ValidateTerritory(ctx context.Context, comunaCodigo string, barrioCodigo *string) error {
	var exists bool
	if err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM comunas_corregimientos WHERE codigo = $1)`, comunaCodigo).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("%w: comuna o corregimiento '%s' no existe en catálogo", domain.ErrInvalidTerritory, comunaCodigo)
	}

	var barrioCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM barrios WHERE comuna_codigo = $1`, comunaCodigo).Scan(&barrioCount); err != nil {
		return err
	}

	if barrioCount == 0 {
		if barrioCodigo != nil && *barrioCodigo != "" {
			return fmt.Errorf("%w: este territorio corregimental no tiene barrios oficiales asignables", domain.ErrInvalidTerritory)
		}
		return nil
	}

	if barrioCodigo == nil || *barrioCodigo == "" {
		return fmt.Errorf("%w: debes seleccionar un barrio oficial de la comuna", domain.ErrInvalidTerritory)
	}

	var validBarrio bool
	if err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM barrios WHERE codigo = $1 AND comuna_codigo = $2)`, *barrioCodigo, comunaCodigo).Scan(&validBarrio); err != nil {
		return err
	}
	if !validBarrio {
		return fmt.Errorf("%w: el barrio '%s' no corresponde a '%s'", domain.ErrInvalidTerritory, *barrioCodigo, comunaCodigo)
	}
	return nil
}

func (r *Repository) FindByEmail(ctx context.Context, email string) (*domain.User, error) {
	var u domain.User
	err := r.pool.QueryRow(ctx, `
		SELECT id, email, nombre, password_hash, rol_codigo, activo, creado_en, sesion_version
		FROM usuarios
		WHERE LOWER(email) = LOWER($1)
	`, email).Scan(&u.ID, &u.Email, &u.Nombre, &u.PasswordHash, &u.Rol, &u.Activo, &u.CreadoEn, &u.SessionVersion)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

func (r *Repository) FindByID(ctx context.Context, id uuid.UUID) (*domain.User, error) {
	var u domain.User
	err := r.pool.QueryRow(ctx, `
		SELECT id, email, nombre, password_hash, rol_codigo, activo, creado_en, sesion_version
		FROM usuarios
		WHERE id = $1
	`, id).Scan(&u.ID, &u.Email, &u.Nombre, &u.PasswordHash, &u.Rol, &u.Activo, &u.CreadoEn, &u.SessionVersion)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

func (r *Repository) ListPublic(ctx context.Context, filter domain.EstablishmentFilter) ([]domain.Establecimiento, int, error) {
	clauses := []string{"e.estado = 'activo'"}
	args := []any{}
	idx := 1

	if filter.Query != "" {
		clauses = append(clauses, fmt.Sprintf("(e.nombre ILIKE $%d OR e.codigo ILIKE $%d)", idx, idx))
		args = append(args, "%"+filter.Query+"%")
		idx++
	}
	if filter.ComunaCodigo != "" {
		clauses = append(clauses, fmt.Sprintf("e.comuna_codigo = $%d", idx))
		args = append(args, filter.ComunaCodigo)
		idx++
	}
	if filter.BarrioCodigo != "" {
		clauses = append(clauses, fmt.Sprintf("e.barrio_codigo = $%d", idx))
		args = append(args, filter.BarrioCodigo)
		idx++
	}
	if filter.BBox != nil {
		clauses = append(clauses, fmt.Sprintf("e.ubicacion && ST_MakeEnvelope($%d, $%d, $%d, $%d, 4326)", idx, idx+1, idx+2, idx+3))
		args = append(args, filter.BBox[0], filter.BBox[1], filter.BBox[2], filter.BBox[3])
		idx += 4
	}

	whereSQL := strings.Join(clauses, " AND ")

	var total int
	if err := r.pool.QueryRow(ctx, "SELECT COUNT(*) FROM establecimientos e WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	limit := filter.Limit
	if limit <= 0 || limit > 2000 {
		limit = 500
	}
	querySQL := fmt.Sprintf(`
		SELECT
			e.id, e.codigo, e.nombre,
			e.comuna_codigo, c.nombre,
			e.barrio_codigo, b.nombre,
			ST_X(e.ubicacion), ST_Y(e.ubicacion), e.precision_gps,
			e.fecha_captura, e.fecha_sincronizacion, e.estado,
			COALESCE(e.sector_codigo, ''), COALESCE(e.tipo, ''), COALESCE(e.ruta, ''), COALESCE(e.subruta, ''),
			af.id, am.id, pf.id
		FROM establecimientos e
		JOIN comunas_corregimientos c ON c.codigo = e.comuna_codigo
		LEFT JOIN barrios b ON b.codigo = e.barrio_codigo
		LEFT JOIN archivos af ON af.establecimiento_id = e.id AND af.tipo = 'fotografia'
		LEFT JOIN archivos am ON am.establecimiento_id = e.id AND am.tipo = 'miniatura'
		LEFT JOIN establecimiento_fotografias pf ON pf.establecimiento_id = e.id AND NOT pf.es_privado
		WHERE %s
		ORDER BY e.codigo ASC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, limit, filter.Offset)

	rows, err := r.pool.Query(ctx, querySQL, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var out []domain.Establecimiento
	for rows.Next() {
		var e domain.Establecimiento
		if err := rows.Scan(
			&e.ID, &e.Codigo, &e.Nombre,
			&e.ComunaCodigo, &e.ComunaNombre,
			&e.BarrioCodigo, &e.BarrioNombre,
			&e.Longitud, &e.Latitud, &e.PrecisionGPS,
			&e.FechaCaptura, &e.FechaSincronizacion, &e.Estado,
			&e.SectorCodigo, &e.Tipo, &e.Ruta, &e.Subruta,
			&e.FotografiaArchivoID, &e.MiniaturaArchivoID, &e.PortadaFotoID,
		); err != nil {
			return nil, 0, err
		}
		out = append(out, e)
	}
	return out, total, nil
}

func (r *Repository) GetPublicByID(ctx context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	var e domain.Establecimiento
	err := r.pool.QueryRow(ctx, `
		SELECT
			e.id, e.codigo, e.nombre,
			e.comuna_codigo, c.nombre,
			e.barrio_codigo, b.nombre,
			ST_X(e.ubicacion), ST_Y(e.ubicacion), e.precision_gps,
			e.fecha_captura, e.fecha_sincronizacion, e.estado,
			COALESCE(e.sector_codigo, ''), COALESCE(e.tipo, ''), COALESCE(e.ruta, ''), COALESCE(e.subruta, ''),
			af.id, am.id, pf.id
		FROM establecimientos e
		JOIN comunas_corregimientos c ON c.codigo = e.comuna_codigo
		LEFT JOIN barrios b ON b.codigo = e.barrio_codigo
		LEFT JOIN archivos af ON af.establecimiento_id = e.id AND af.tipo = 'fotografia'
		LEFT JOIN archivos am ON am.establecimiento_id = e.id AND am.tipo = 'miniatura'
		LEFT JOIN establecimiento_fotografias pf ON pf.establecimiento_id = e.id AND NOT pf.es_privado
		WHERE e.id = $1 AND e.estado = 'activo'
	`, id).Scan(
		&e.ID, &e.Codigo, &e.Nombre,
		&e.ComunaCodigo, &e.ComunaNombre,
		&e.BarrioCodigo, &e.BarrioNombre,
		&e.Longitud, &e.Latitud, &e.PrecisionGPS,
		&e.FechaCaptura, &e.FechaSincronizacion, &e.Estado,
		&e.SectorCodigo, &e.Tipo, &e.Ruta, &e.Subruta,
		&e.FotografiaArchivoID, &e.MiniaturaArchivoID, &e.PortadaFotoID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &e, nil
}

func (r *Repository) GetByID(ctx context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	var e domain.Establecimiento
	err := r.pool.QueryRow(ctx, `
		SELECT
			e.id, e.codigo, e.nombre, COALESCE(e.responsable, ''),
			e.comuna_codigo, c.nombre,
			e.barrio_codigo, b.nombre,
			ST_X(e.ubicacion), ST_Y(e.ubicacion), e.precision_gps,
			e.fecha_captura, e.fecha_sincronizacion, e.actualizado_en, e.estado,
			e.arcgis_object_id, e.arcgis_global_id, e.creado_por,
			af.id, am.id, asig.id, COALESCE(e.sector_codigo, ''),
			COALESCE(e.tipo, ''), COALESCE(e.ruta, ''), COALESCE(e.subruta, '')
		FROM establecimientos e
		JOIN comunas_corregimientos c ON c.codigo = e.comuna_codigo
		LEFT JOIN barrios b ON b.codigo = e.barrio_codigo
		LEFT JOIN archivos af ON af.establecimiento_id = e.id AND af.tipo = 'fotografia'
		LEFT JOIN archivos am ON am.establecimiento_id = e.id AND am.tipo = 'miniatura'
		LEFT JOIN archivos asig ON asig.establecimiento_id = e.id AND asig.tipo = 'firma'
		WHERE e.id = $1
	`, id).Scan(
		&e.ID, &e.Codigo, &e.Nombre, &e.Responsable,
		&e.ComunaCodigo, &e.ComunaNombre,
		&e.BarrioCodigo, &e.BarrioNombre,
		&e.Longitud, &e.Latitud, &e.PrecisionGPS,
		&e.FechaCaptura, &e.FechaSincronizacion, &e.ActualizadoEn, &e.Estado,
		&e.ArcGISObjectID, &e.ArcGISGlobalID, &e.CreadoPor,
		&e.FotografiaArchivoID, &e.MiniaturaArchivoID, &e.FirmaArchivoID, &e.SectorCodigo,
		&e.Tipo, &e.Ruta, &e.Subruta,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	if e.SectorCodigo != "" {
		history, err := r.ListPrioritizations(ctx, id)
		if err != nil {
			return nil, err
		}
		if len(history) > 0 {
			result := history[len(history)-1].PrioritizationResult
			e.Prioritization = &result
		}
	}
	return &e, nil
}

func (r *Repository) GetSyncStaging(ctx context.Context, establecimientoID uuid.UUID) (*domain.SyncStagingRecord, error) {
	var payloadRaw, uploadedRaw []byte
	var stagedActor *uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT payload, uploaded_files, creado_por
		FROM sync_staging
		WHERE establecimiento_id = $1
	`, establecimientoID).Scan(&payloadRaw, &uploadedRaw, &stagedActor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	var payload domain.SyncStagingPayload
	if err := json.Unmarshal(payloadRaw, &payload); err != nil {
		return nil, err
	}
	uploaded := make(map[string]domain.StagedFileInfo)
	if err := json.Unmarshal(uploadedRaw, &uploaded); err != nil {
		return nil, err
	}
	return &domain.SyncStagingRecord{
		EstablecimientoID: establecimientoID,
		Payload:           payload,
		UploadedFiles:     uploaded,
		CreadoPor:         stagedActor,
	}, nil
}

func (r *Repository) UpsertSyncStaging(ctx context.Context, payload domain.SyncStagingPayload, actorID *uuid.UUID, isAdmin bool) (*domain.SyncStagingRecord, error) {
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	hashesJSON, err := json.Marshal(payload.ExpectedFiles)
	if err != nil {
		return nil, err
	}

	var uploadedRaw []byte
	var stagedActor *uuid.UUID
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, payload.EstablecimientoID.String()); err != nil {
		return nil, err
	}
	var committed bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM establecimientos WHERE id=$1)`, payload.EstablecimientoID).Scan(&committed); err != nil {
		return nil, err
	}
	if committed {
		return nil, domain.ErrConflict
	}
	var before []byte
	var previousActor *uuid.UUID
	err = tx.QueryRow(ctx, `SELECT payload, creado_por FROM sync_staging WHERE establecimiento_id=$1 FOR UPDATE`, payload.EstablecimientoID).Scan(&before, &previousActor)
	if err == nil {
		if !isAdmin && !sameActorOrNil(previousActor, actorID) {
			return nil, domain.ErrForbidden
		}
		var previous domain.SyncStagingPayload
		if err := json.Unmarshal(before, &previous); err != nil {
			return nil, err
		}
		if previous.CierreAutorizaciones != nil && !domain.SameStagedInventoryClosure(payload.CierreAutorizaciones, previous.CierreAutorizaciones) {
			return nil, domain.ErrConflict
		}
		if previous.EncuestaActor != nil && !domain.SameStagedActorSurvey(payload.EncuestaActor, previous.EncuestaActor) {
			return nil, domain.ErrConflict
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO sync_staging (establecimiento_id, payload, expected_hashes, creado_por, actualizado_en)
		VALUES ($1, $2::jsonb, $3::jsonb, $4, NOW())
		ON CONFLICT (establecimiento_id) DO UPDATE SET
			payload = EXCLUDED.payload,
			expected_hashes = EXCLUDED.expected_hashes,
			actualizado_en = NOW()
		WHERE $5::boolean OR sync_staging.creado_por IS NOT DISTINCT FROM EXCLUDED.creado_por
		RETURNING uploaded_files, creado_por
	`, payload.EstablecimientoID, payloadJSON, hashesJSON, actorID, isAdmin).Scan(&uploadedRaw, &stagedActor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrForbidden
		}
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	uploaded := make(map[string]domain.StagedFileInfo)
	if len(uploadedRaw) > 0 {
		_ = json.Unmarshal(uploadedRaw, &uploaded)
	}
	return &domain.SyncStagingRecord{
		EstablecimientoID: payload.EstablecimientoID,
		Payload:           payload,
		UploadedFiles:     uploaded,
		CreadoPor:         stagedActor,
	}, nil
}

func (r *Repository) RecordStagedFile(ctx context.Context, establecimientoID uuid.UUID, info domain.StagedFileInfo, actorID *uuid.UUID, isAdmin bool) (*domain.SyncStagingRecord, error) {
	key := stagedFileKey(info)
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var payloadRaw, uploadedRaw []byte
	var stagedActor *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT payload, uploaded_files, creado_por
		FROM sync_staging
		WHERE establecimiento_id = $1
		FOR UPDATE
	`, establecimientoID).Scan(&payloadRaw, &uploadedRaw, &stagedActor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: debes registrar primero los metadatos en staging", domain.ErrNotFound)
		}
		return nil, err
	}
	if !isAdmin && !sameActorOrNil(stagedActor, actorID) {
		return nil, domain.ErrForbidden
	}
	uploaded := make(map[string]domain.StagedFileInfo)
	if err := json.Unmarshal(uploadedRaw, &uploaded); err != nil {
		return nil, err
	}
	if previous, exists := uploaded[key]; exists {
		if !strings.EqualFold(previous.Checksum, info.Checksum) {
			return nil, domain.ErrConflict
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		var payload domain.SyncStagingPayload
		if err := json.Unmarshal(payloadRaw, &payload); err != nil {
			return nil, err
		}
		return &domain.SyncStagingRecord{
			EstablecimientoID: establecimientoID,
			Payload:           payload,
			UploadedFiles:     uploaded,
			CreadoPor:         stagedActor,
		}, nil
	}
	uploaded[key] = info
	patchJSON, err := json.Marshal(map[string]domain.StagedFileInfo{key: info})
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE sync_staging
		SET uploaded_files = uploaded_files || $2::jsonb,
		    actualizado_en = NOW()
		WHERE establecimiento_id = $1
	`, establecimientoID, patchJSON); err != nil {
		return nil, err
	}

	var payload domain.SyncStagingPayload
	if err := json.Unmarshal(payloadRaw, &payload); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &domain.SyncStagingRecord{
		EstablecimientoID: establecimientoID,
		Payload:           payload,
		UploadedFiles:     uploaded,
		CreadoPor:         stagedActor,
	}, nil
}

func (r *Repository) CommitStagedEstablishment(ctx context.Context, establecimientoID uuid.UUID, actorID *uuid.UUID, isAdmin bool) (*domain.Establecimiento, bool, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Serialize concurrent commits/retries for the exact same UUID
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, establecimientoID.String()); err != nil {
		return nil, false, err
	}

	// Idempotency check inside the locked transaction
	var existingCode string
	var existingActor *uuid.UUID
	err = tx.QueryRow(ctx, `SELECT codigo, creado_por FROM establecimientos WHERE id = $1`, establecimientoID).Scan(&existingCode, &existingActor)
	if err == nil {
		if !isAdmin && !sameActorOrNil(existingActor, actorID) {
			return nil, false, domain.ErrForbidden
		}
		_ = tx.Commit(ctx)
		est, getErr := r.GetByID(ctx, establecimientoID)
		return est, true, getErr
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, false, err
	}

	var payloadRaw, uploadedRaw []byte
	var stagedActor *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT payload, uploaded_files, creado_por
		FROM sync_staging
		WHERE establecimiento_id = $1
	`, establecimientoID).Scan(&payloadRaw, &uploadedRaw, &stagedActor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, domain.ErrNotFound
		}
		return nil, false, err
	}
	if !isAdmin && !sameActorOrNil(stagedActor, actorID) {
		return nil, false, domain.ErrForbidden
	}

	var payload domain.SyncStagingPayload
	if err := json.Unmarshal(payloadRaw, &payload); err != nil {
		return nil, false, err
	}
	uploaded := make(map[string]domain.StagedFileInfo)
	if err := json.Unmarshal(uploadedRaw, &uploaded); err != nil {
		return nil, false, err
	}

	inventory := domain.HasInventoryFields(payload)
	foto, okFoto := uploaded[domain.TipoFotografia]
	mini, okMini := uploaded[domain.TipoMiniatura]
	firma, okFirma := uploaded[domain.TipoFirma]
	if !inventory {
		if !okFoto || !okMini || !okFirma {
			return nil, false, domain.ErrIncompleteUpload
		}
		if !strings.EqualFold(foto.Checksum, payload.ExpectedFiles.FotografiaSHA256) ||
			!strings.EqualFold(mini.Checksum, payload.ExpectedFiles.MiniaturaSHA256) ||
			!strings.EqualFold(firma.Checksum, payload.ExpectedFiles.FirmaSHA256) {
			return nil, false, domain.ErrChecksumMismatch
		}
	}

	var prioritization *domain.PrioritizationResult
	if inventory {
		result, err := domain.NormalizeAndValidateInventoryStagingPayload(&payload)
		if err != nil {
			return nil, false, err
		}
		if err := r.ValidateTerritory(ctx, payload.ComunaCodigo, payload.BarrioCodigo); err != nil {
			return nil, false, err
		}
		prioritization = result
		for _, manifest := range payload.Fotografias {
			staged, exists := uploaded[stagedFileKey(domain.StagedFileInfo{Tipo: domain.TipoFotoInventario, ID: &manifest.ID})]
			if !exists {
				return nil, false, domain.ErrIncompleteUpload
			}
			if !strings.EqualFold(staged.Checksum, manifest.SHA256) {
				return nil, false, domain.ErrChecksumMismatch
			}
		}
	}

	// Each new sector gets an independent transactional counter. Legacy
	// requests continue to use the original 1001..9999 counter unchanged.
	codigo := ""
	if payload.SectorCodigo != "" {
		var nextNum int
		err = tx.QueryRow(ctx, `
			UPDATE secuencia_codigos_sector
			SET ultimo_valor = ultimo_valor + 1
			WHERE sector_codigo = $1 AND ultimo_valor < 999
			RETURNING ultimo_valor
		`, payload.SectorCodigo).Scan(&nextNum)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, false, domain.ErrCodeRangeExhausted
			}
			return nil, false, err
		}
		codigo = fmt.Sprintf("%s-%03d", payload.SectorCodigo, nextNum)
	} else {
		var nextNum int
		err = tx.QueryRow(ctx, `
			UPDATE secuencia_codigos
			SET ultimo_valor = ultimo_valor + 1
			WHERE nombre = 'establecimiento_codigo' AND ultimo_valor < 9999
			RETURNING ultimo_valor
		`).Scan(&nextNum)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, false, domain.ErrCodeRangeExhausted
			}
			return nil, false, err
		}
		codigo = fmt.Sprintf("%04d", nextNum)
	}

	effectiveActor := stagedActor
	if effectiveActor == nil {
		effectiveActor = actorID
	}
	operationActor := actorID
	if operationActor == nil {
		operationActor = effectiveActor
	}
	var gpsMethod, gpsCapturedAt any
	if payload.GPS != nil {
		gpsMethod = payload.GPS.Metodo
		gpsCapturedAt = payload.GPS.FechaCaptura
	}

	opJSON, err := marshalNullableJSON(payload.OperacionDetalle)
	if err != nil {
		return nil, false, err
	}
	servJSON, err := marshalNullableJSON(payload.ServiciosDetalle)
	if err != nil {
		return nil, false, err
	}
	accJSON, err := marshalNullableJSON(payload.AccesibilidadDetalle)
	if err != nil {
		return nil, false, err
	}
	segJSON, err := marshalNullableJSON(payload.SeguridadDetalle)
	if err != nil {
		return nil, false, err
	}
	sostJSON, err := marshalNullableJSON(payload.SostenibilidadDetalle)
	if err != nil {
		return nil, false, err
	}
	acJSON, err := marshalNullableJSON(payload.AcuerdosAutorizacionDetalle)
	if err != nil {
		return nil, false, err
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO establecimientos (
			id, codigo, nombre, responsable, comuna_codigo, barrio_codigo,
			ubicacion, precision_gps, fecha_captura, fecha_sincronizacion,
			creado_por, actualizado_en, estado, sector_codigo,
			ruta, subruta, tipo, descripcion, categoria, direccion,
			barrio_vereda_texto, contacto_privado,
			responsable_cargo, responsable_telefono, responsable_correo,
			formalidad_estado, rnt_estado, rnt,
			operacion, servicios, accesibilidad, seguridad, sostenibilidad, acuerdos,
			operacion_detalle, servicios_detalle, accesibilidad_detalle,
			seguridad_detalle, sostenibilidad_detalle, acuerdos_autorizacion_detalle,
			gps_metodo, gps_fecha_captura
		) VALUES (
			$1, $2, $3, NULLIF($4, ''), $5, $6,
			ST_SetSRID(ST_MakePoint($7, $8), 4326), $9, $10, NOW(),
			$11, NOW(), 'activo', NULLIF($12, ''),
			$13, $14, $15, $16, $17, $18, $19, NULLIF($20, ''),
			NULLIF($21, ''), NULLIF($22, ''), NULLIF($23, ''),
			NULLIF($24, ''), NULLIF($25, ''), NULLIF($26, ''),
			$27, $28, $29, $30, $31, $32,
			$33::jsonb, $34::jsonb, $35::jsonb, $36::jsonb, $37::jsonb, $38::jsonb,
			NULLIF($39, ''), $40
		)
	`,
		establecimientoID, codigo, payload.Nombre, payload.Responsable, payload.ComunaCodigo, payload.BarrioCodigo,
		payload.Longitud, payload.Latitud, payload.PrecisionGPS, payload.FechaCaptura,
		effectiveActor, payload.SectorCodigo, payload.Ruta, payload.Subruta, payload.Tipo,
		payload.Descripcion, payload.Categoria, payload.Direccion, payload.BarrioVeredaTexto,
		payload.ContactoPrivado,
		payload.ResponsableCargo, payload.ResponsableTelefono, payload.ResponsableCorreo,
		payload.FormalidadEstado, payload.RNTEstado, payload.RNT,
		payload.Operacion, payload.Servicios, payload.Accesibilidad, payload.Seguridad, payload.Sostenibilidad, payload.Acuerdos,
		opJSON, servJSON, accJSON, segJSON, sostJSON, acJSON,
		gpsMethod, gpsCapturedAt,
	)
	if err != nil {
		return nil, false, err
	}

	insertFile := func(info domain.StagedFileInfo, esPrivado bool) (uuid.UUID, error) {
		var fid uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO archivos (establecimiento_id, tipo, storage_key, mime_type, tamano, checksum, es_privado)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			RETURNING id
		`, establecimientoID, info.Tipo, info.StorageKey, info.MimeType, info.Tamano, info.Checksum, esPrivado).Scan(&fid)
		return fid, err
	}

	var firmaID uuid.UUID
	if !inventory {
		if _, err := insertFile(foto, false); err != nil {
			return nil, false, err
		}
		if _, err := insertFile(mini, false); err != nil {
			return nil, false, err
		}
		firmaID, err = insertFile(firma, true)
		if err != nil {
			return nil, false, err
		}
	}

	if prioritization != nil && payload.Priorizacion != nil {
		scores := payload.Priorizacion
		oP, oA, oS, oQ, oL, oAr, oPr := obsColumnsFromPtr(payload.PriorizacionObservaciones)
		_, err = tx.Exec(ctx, `
			INSERT INTO priorizaciones_establecimiento (
				establecimiento_id, version_formula, pertinencia, accesibilidad,
				sostenibilidad, calidad_seguridad, logistica, articulacion, promocion,
				puntaje_total, clasificacion, creado_por,
				obs_pertinencia, obs_accesibilidad, obs_sostenibilidad,
				obs_calidad_seguridad, obs_logistica, obs_articulacion, obs_promocion
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
		`, establecimientoID, prioritization.VersionFormula,
			*scores.Pertinencia, *scores.Accesibilidad, *scores.Sostenibilidad,
			*scores.CalidadSeguridad, *scores.Logistica, *scores.Articulacion, *scores.Promocion,
			prioritization.PuntajeTotal, prioritization.Clasificacion, operationActor,
			oP, oA, oS, oQ, oL, oAr, oPr)
		if err != nil {
			return nil, false, err
		}
	}

	if len(payload.Fotografias) > 0 {
		for _, manifest := range payload.Fotografias {
			info := uploaded[stagedFileKey(domain.StagedFileInfo{Tipo: domain.TipoFotoInventario, ID: &manifest.ID})]
			photoActor := info.CreadoPor
			if photoActor == nil {
				photoActor = effectiveActor
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO establecimiento_fotografias (
					id, establecimiento_id, orden, archivo_id, storage_key,
					mime_type, tamano, checksum, es_privado, creado_por
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
			`, manifest.ID, establecimientoID, manifest.Orden, nil,
				info.StorageKey, info.MimeType, info.Tamano, info.Checksum, true, photoActor)
			if err != nil {
				return nil, false, err
			}
		}
	}

	if !inventory {
		_, err = tx.Exec(ctx, `
			INSERT INTO consentimientos (
				establecimiento_id, nombre_firmante, aceptado, version_terminos,
				hash_contenido, firma_archivo_id, fecha_aceptacion
			) VALUES ($1, $2, $3, $4, $5, $6, $7)
		`,
			establecimientoID, payload.Responsable, payload.Consentimiento.Aceptado,
			payload.Consentimiento.VersionTerminos, payload.Consentimiento.HashContenido,
			firmaID, payload.Consentimiento.FechaAceptacion,
		)
		if err != nil {
			return nil, false, err
		}
	}

	if closure := payload.CierreAutorizaciones; closure != nil {
		signature, closureErr := domain.ValidateInventoryClosure(closure)
		if closureErr != nil {
			return nil, false, closureErr
		}
		if _, insertErr := tx.Exec(ctx, `
			INSERT INTO cierres_inventario_privados
				(establecimiento_id, autoriza_datos, autoriza_imagen, version_terminos, firma_png, capturado_por)
			VALUES ($1,$2,$3,$4,$5,$6)
		`, establecimientoID, closure.AutorizaDatos, closure.AutorizaImagen, closure.VersionTerminos, signature, operationActor); insertErr != nil {
			return nil, false, fmt.Errorf("no se pudo guardar el cierre privado de la ficha")
		}
	}

	if survey := payload.EncuestaActor; survey != nil {
		mean, signature, surveyErr := domain.ValidateActorSurvey(survey)
		if surveyErr != nil {
			return nil, false, surveyErr
		}
		safeCopy := *survey
		safeCopy.FirmaDataURL = ""
		privateJSON, marshalErr := json.Marshal(safeCopy)
		if marshalErr != nil {
			return nil, false, marshalErr
		}
		if _, err := tx.Exec(ctx, `
   INSERT INTO encuestas_actor_privadas (establecimiento_id, datos, promedio, firma_png, capturado_por)
   VALUES ($1,$2::jsonb,$3,$4,$5)
  `, establecimientoID, privateJSON, mean, signature, operationActor); err != nil {
			return nil, false, fmt.Errorf("no se pudo guardar la encuesta privada")
		}
	}
	auditPayload, _ := json.Marshal(map[string]any{
		"codigo":        codigo,
		"nombre":        payload.Nombre,
		"comuna_codigo": payload.ComunaCodigo,
		"barrio_codigo": payload.BarrioCodigo,
		"sector_codigo": payload.SectorCodigo,
		"priorizacion":  prioritization,
	})
	if _, err := tx.Exec(ctx, `
		INSERT INTO auditoria (establecimiento_id, usuario_id, accion, detalle_nuevo)
		VALUES ($1, $2, 'CREACION_SINCRONIZACION', $3::jsonb)
	`, establecimientoID, operationActor, auditPayload); err != nil {
		return nil, false, err
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO trabajos_sincronizacion (establecimiento_id, destino, estado)
		VALUES ($1, 'arcgis_online', 'pendiente')
	`, establecimientoID); err != nil {
		return nil, false, err
	}

	if _, err := tx.Exec(ctx, `DELETE FROM sync_staging WHERE establecimiento_id = $1`, establecimientoID); err != nil {
		return nil, false, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, false, err
	}

	est, err := r.GetByID(ctx, establecimientoID)
	return est, false, err
}

func (r *Repository) GetFileByID(ctx context.Context, archivoID uuid.UUID) (*domain.Archivo, error) {
	var a domain.Archivo
	err := r.pool.QueryRow(ctx, `
		SELECT id, establecimiento_id, tipo, storage_key, mime_type, tamano, checksum, es_privado, fecha_creacion
		FROM archivos
		WHERE id = $1
	`, archivoID).Scan(
		&a.ID, &a.EstablecimientoID, &a.Tipo, &a.StorageKey, &a.MimeType, &a.Tamano, &a.Checksum, &a.EsPrivado, &a.FechaCreacion,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &a, nil
}

func (r *Repository) ListAdmin(ctx context.Context, filter domain.EstablishmentFilter) ([]domain.AdminEstablecimiento, int, error) {
	clauses := []string{"1=1"}
	args := []any{}
	idx := 1

	if filter.Query != "" {
		clauses = append(clauses, fmt.Sprintf("(e.nombre ILIKE $%d OR e.codigo ILIKE $%d OR COALESCE(e.responsable, '') ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+filter.Query+"%")
		idx++
	}
	if filter.ComunaCodigo != "" {
		clauses = append(clauses, fmt.Sprintf("e.comuna_codigo = $%d", idx))
		args = append(args, filter.ComunaCodigo)
		idx++
	}
	if filter.BarrioCodigo != "" {
		clauses = append(clauses, fmt.Sprintf("e.barrio_codigo = $%d", idx))
		args = append(args, filter.BarrioCodigo)
		idx++
	}
	if filter.Estado != "" {
		clauses = append(clauses, fmt.Sprintf("e.estado = $%d", idx))
		args = append(args, filter.Estado)
		idx++
	}
	if filter.BBox != nil {
		clauses = append(clauses, fmt.Sprintf("e.ubicacion && ST_MakeEnvelope($%d, $%d, $%d, $%d, 4326)", idx, idx+1, idx+2, idx+3))
		args = append(args, filter.BBox[0], filter.BBox[1], filter.BBox[2], filter.BBox[3])
		idx += 4
	}

	whereSQL := strings.Join(clauses, " AND ")
	var total int
	if err := r.pool.QueryRow(ctx, "SELECT COUNT(*) FROM establecimientos e WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = 200
	} else if limit > 5000 {
		limit = 5000
	}
	querySQL := fmt.Sprintf(`
		SELECT
			e.id, e.codigo, e.nombre, COALESCE(e.responsable, ''),
			e.comuna_codigo, c.nombre,
			e.barrio_codigo, b.nombre,
			ST_X(e.ubicacion), ST_Y(e.ubicacion), e.precision_gps,
			e.fecha_captura, e.fecha_sincronizacion, e.actualizado_en, e.estado,
			e.arcgis_object_id, e.arcgis_global_id,
			e.creado_por, COALESCE(autor.nombre, ''), COALESCE(e.sector_codigo, ''),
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
		WHERE %s
		ORDER BY e.codigo DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, limit, filter.Offset)

	rows, err := r.pool.Query(ctx, querySQL, args...)
	if err != nil {
		return nil, 0, err
	}

	var out []domain.AdminEstablecimiento
	for rows.Next() {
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

		if err := rows.Scan(
			&item.ID, &item.Codigo, &item.Nombre, &item.Responsable,
			&item.ComunaCodigo, &item.ComunaNombre,
			&item.BarrioCodigo, &item.BarrioNombre,
			&item.Longitud, &item.Latitud, &item.PrecisionGPS,
			&item.FechaCaptura, &item.FechaSincronizacion, &item.ActualizadoEn, &item.Estado,
			&item.ArcGISObjectID, &item.ArcGISGlobalID,
			&item.CreadoPor, &item.CreadoPorNombre, &item.SectorCodigo,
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
		); err != nil {
			rows.Close()
			return nil, 0, err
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
				rows.Close()
				return nil, 0, err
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
		out = append(out, item)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	for i := range out {
		if out[i].SectorCodigo == "" {
			continue
		}
		out[i].Priorizaciones, err = r.ListPrioritizations(ctx, out[i].ID)
		if err != nil {
			return nil, 0, err
		}
		out[i].Fotografias, err = r.ListInventoryPhotos(ctx, out[i].ID)
		if err != nil {
			return nil, 0, err
		}
	}
	return out, total, nil
}
