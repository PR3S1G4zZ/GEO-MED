package memory

import (
	"context"
	"fmt"
	"maps"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

// Repo is an ACID-locked in-memory GeospatialRepository + UserRepository
// strictly for unit tests and local E2E verification when PostGIS is unavailable.
type privateActorSurvey struct {
	datos    domain.ActorSurvey
	promedio float64
	firmaPNG []byte
}

type privateInventoryClosure struct {
	version  string
	firmaPNG []byte
}

type Repo struct {
	inventoryClosures map[uuid.UUID]privateInventoryClosure
	actorSurveys      map[uuid.UUID]privateActorSurvey
	mu                sync.Mutex
	nextCode          int
	nextSectorCode    map[string]int
	comunas           []domain.ComunaCorregimiento
	barrios           []domain.Barrio
	users             map[string]*domain.User
	collectorAudits   []collectorAuditEntry
	estByID           map[uuid.UUID]*domain.Establecimiento
	consents          map[uuid.UUID]*domain.Consentimiento
	files             map[uuid.UUID]*domain.Archivo
	inventoryPhotos   map[uuid.UUID]domain.InventoryPhoto
	prioritizations   map[uuid.UUID][]domain.PrioritizationEvaluation
	staging           map[uuid.UUID]*domain.SyncStagingRecord
	audits            map[uuid.UUID][]domain.AuditEntry
	syncJobs          map[uuid.UUID]*domain.SyncJob
}

func NewRepo(startNextCode int) (*Repo, error) {
	comunas, barrios, err := domain.OfficialMedellinCatalog()
	if err != nil {
		return nil, err
	}
	recHash, _ := bcrypt.GenerateFromPassword([]byte("Recolector2026!"), bcrypt.MinCost)
	admHash, _ := bcrypt.GenerateFromPassword([]byte("AdminGeo2026!"), bcrypt.MinCost)
	recID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	admID := uuid.MustParse("00000000-0000-4000-8000-000000000002")

	return &Repo{
		nextCode:          startNextCode,
		inventoryClosures: make(map[uuid.UUID]privateInventoryClosure),
		actorSurveys:      make(map[uuid.UUID]privateActorSurvey),
		nextSectorCode: map[string]int{
			domain.SectorDEP: 1, domain.SectorSECCUL: 1, domain.SectorSECSOC: 1, domain.SectorSECDEP: 1,
		},
		comunas: comunas,
		barrios: barrios,
		users: map[string]*domain.User{
			"recolector.demo@medellin.local": {
				ID: recID, Email: "recolector.demo@medellin.local", Nombre: "Recolector Piloto",
				PasswordHash: string(recHash), Rol: domain.RoleRecolector, Activo: true,
			},
			"admin.demo@medellin.local": {
				ID: admID, Email: "admin.demo@medellin.local", Nombre: "Administrador Piloto",
				PasswordHash: string(admHash), Rol: domain.RoleAdministrador, Activo: true,
			},
		},
		estByID:         make(map[uuid.UUID]*domain.Establecimiento),
		consents:        make(map[uuid.UUID]*domain.Consentimiento),
		files:           make(map[uuid.UUID]*domain.Archivo),
		inventoryPhotos: make(map[uuid.UUID]domain.InventoryPhoto),
		prioritizations: make(map[uuid.UUID][]domain.PrioritizationEvaluation),
		staging:         make(map[uuid.UUID]*domain.SyncStagingRecord),
		audits:          make(map[uuid.UUID][]domain.AuditEntry),
		syncJobs:        make(map[uuid.UUID]*domain.SyncJob),
	}, nil
}

func (m *Repo) Ping(context.Context) error { return nil }

func (m *Repo) GetCatalog(context.Context) ([]domain.ComunaCorregimiento, []domain.Barrio, error) {
	return m.comunas, m.barrios, nil
}

func (m *Repo) ValidateTerritory(_ context.Context, comunaCodigo string, barrioCodigo *string) error {
	return domain.ValidateTerritoryAgainstCatalog(m.comunas, m.barrios, comunaCodigo, barrioCodigo)
}

func (m *Repo) FindByEmail(_ context.Context, email string) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[strings.ToLower(email)]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return u, nil
}

func (m *Repo) FindByID(_ context.Context, id uuid.UUID) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, u := range m.users {
		if u.ID == id {
			return u, nil
		}
	}
	return nil, domain.ErrNotFound
}

func (m *Repo) ListPublic(_ context.Context, filter domain.EstablishmentFilter) ([]domain.Establecimiento, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	q := strings.ToLower(filter.Query)
	var out []domain.Establecimiento
	for _, e := range m.estByID {
		if e.Estado != domain.EstadoActivo {
			continue
		}
		if filter.ComunaCodigo != "" && e.ComunaCodigo != filter.ComunaCodigo {
			continue
		}
		if filter.BarrioCodigo != "" && (e.BarrioCodigo == nil || *e.BarrioCodigo != filter.BarrioCodigo) {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(e.Nombre), q) && !strings.Contains(strings.ToLower(e.Codigo), q) {
			continue
		}
		if filter.BBox != nil {
			if e.Longitud < filter.BBox[0] || e.Longitud > filter.BBox[2] || e.Latitud < filter.BBox[1] || e.Latitud > filter.BBox[3] {
				continue
			}
		}
		copyEst := *e
		copyEst.PortadaFotoID = m.coverPhotoIDUnlocked(e.ID)
		out = append(out, copyEst)
	}
	return out, len(out), nil
}

func (m *Repo) coverPhotoIDUnlocked(id uuid.UUID) *uuid.UUID {
	for _, photo := range m.listInventoryPhotosUnlocked(id) {
		if !photo.EsPrivado {
			return &photo.ID
		}
	}
	return nil
}

func (m *Repo) GetPublicByID(_ context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.Estado != domain.EstadoActivo {
		return nil, domain.ErrNotFound
	}
	copyEst := *e
	copyEst.Responsable = ""
	copyEst.PortadaFotoID = m.coverPhotoIDUnlocked(id)
	return &copyEst, nil
}

func (m *Repo) GetByID(_ context.Context, id uuid.UUID) (*domain.Establecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	copyEst := *e
	return &copyEst, nil
}

func (m *Repo) GetSyncStaging(_ context.Context, id uuid.UUID) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.staging[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return stagingSnapshot(rec), nil
}

func (m *Repo) UpsertSyncStaging(_ context.Context, payload domain.SyncStagingPayload, actorID *uuid.UUID, isAdmin bool) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, committed := m.estByID[payload.EstablecimientoID]; committed {
		return nil, domain.ErrConflict
	}
	rec, exists := m.staging[payload.EstablecimientoID]
	if !exists {
		rec = &domain.SyncStagingRecord{
			EstablecimientoID: payload.EstablecimientoID,
			UploadedFiles:     make(map[string]domain.StagedFileInfo),
			CreadoPor:         cloneUUID(actorID),
			Payload:           payload,
		}
		m.staging[payload.EstablecimientoID] = rec
		return stagingSnapshot(rec), nil
	}
	if !isAdmin && !sameActor(rec.CreadoPor, actorID) {
		return nil, domain.ErrForbidden
	}
	if rec.Payload.CierreAutorizaciones != nil && !domain.SameStagedInventoryClosure(payload.CierreAutorizaciones, rec.Payload.CierreAutorizaciones) {
		return nil, domain.ErrConflict
	}
	if rec.Payload.EncuestaActor != nil && !domain.SameStagedActorSurvey(payload.EncuestaActor, rec.Payload.EncuestaActor) {
		return nil, domain.ErrConflict
	}
	rec.Payload = payload
	return stagingSnapshot(rec), nil
}

func (m *Repo) RecordStagedFile(_ context.Context, id uuid.UUID, info domain.StagedFileInfo, actorID *uuid.UUID, isAdmin bool) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.staging[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	if !isAdmin && !sameActor(rec.CreadoPor, actorID) {
		return nil, domain.ErrForbidden
	}
	key := stagedFileKey(info)
	if previous, exists := rec.UploadedFiles[key]; exists {
		if !strings.EqualFold(previous.Checksum, info.Checksum) {
			return nil, domain.ErrConflict
		}
		return stagingSnapshot(rec), nil
	}
	rec.UploadedFiles[key] = info
	return stagingSnapshot(rec), nil
}

// Materialize the header and uploaded-file map under the repo lock, just like
// a database staging read, so later writes cannot alter a prior response.
func stagingSnapshot(rec *domain.SyncStagingRecord) *domain.SyncStagingRecord {
	snapshot := *rec
	snapshot.CreadoPor = cloneUUID(rec.CreadoPor)
	snapshot.UploadedFiles = maps.Clone(rec.UploadedFiles)
	if closure := rec.Payload.CierreAutorizaciones; closure != nil {
		copyClosure := *closure
		snapshot.Payload.CierreAutorizaciones = &copyClosure
	}
	return &snapshot
}

func stagedFileKey(info domain.StagedFileInfo) string {
	if info.Tipo == domain.TipoFotoInventario && info.ID != nil {
		return info.Tipo + ":" + info.ID.String()
	}
	return info.Tipo
}

func (m *Repo) CommitStagedEstablishment(ctx context.Context, id uuid.UUID, actorID *uuid.UUID, isAdmin bool) (*domain.Establecimiento, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if existing, ok := m.estByID[id]; ok {
		if !isAdmin && !sameActor(existing.CreadoPor, actorID) {
			return nil, false, domain.ErrForbidden
		}
		copyEst := *existing
		return &copyEst, true, nil
	}
	rec, ok := m.staging[id]
	if !ok {
		return nil, false, domain.ErrNotFound
	}
	if !isAdmin && !sameActor(rec.CreadoPor, actorID) {
		return nil, false, domain.ErrForbidden
	}
	payload := rec.Payload
	var closureRecord privateInventoryClosure
	if closure := payload.CierreAutorizaciones; closure != nil {
		signature, err := domain.ValidateInventoryClosure(closure)
		if err != nil {
			return nil, false, err
		}
		closureRecord = privateInventoryClosure{version: closure.VersionTerminos, firmaPNG: signature}
	}
	var surveyRecord privateActorSurvey
	if survey := payload.EncuestaActor; survey != nil {
		mean, signature, err := domain.ValidateActorSurvey(survey)
		if err != nil {
			return nil, false, err
		}
		surveyRecord = privateActorSurvey{datos: *survey, promedio: mean, firmaPNG: signature}
		surveyRecord.datos.Respuestas = append([]int(nil), survey.Respuestas...)
		auth := *survey.AutorizaImagen
		surveyRecord.datos.AutorizaImagen = &auth
		surveyRecord.datos.FirmaDataURL = ""
	}
	inventory := domain.HasInventoryFields(payload)
	foto, okF := rec.UploadedFiles[domain.TipoFotografia]
	mini, okM := rec.UploadedFiles[domain.TipoMiniatura]
	firma, okS := rec.UploadedFiles[domain.TipoFirma]
	if !inventory {
		if !okF || !okM || !okS {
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
		if err := m.ValidateTerritory(ctx, payload.ComunaCodigo, payload.BarrioCodigo); err != nil {
			return nil, false, err
		}
		prioritization = result
		for _, photo := range payload.Fotografias {
			staged, exists := rec.UploadedFiles[domain.TipoFotoInventario+":"+photo.ID.String()]
			if !exists {
				return nil, false, domain.ErrIncompleteUpload
			}
			if !strings.EqualFold(staged.Checksum, photo.SHA256) {
				return nil, false, domain.ErrChecksumMismatch
			}
		}
	}

	code := ""
	if payload.SectorCodigo != "" {
		next := m.nextSectorCode[payload.SectorCodigo]
		if next < 1 || next > 999 {
			return nil, false, domain.ErrCodeRangeExhausted
		}
		code = fmt.Sprintf("%s-%03d", payload.SectorCodigo, next)
		m.nextSectorCode[payload.SectorCodigo] = next + 1
	} else {
		if m.nextCode > domain.MaxCodigoForm {
			return nil, false, domain.ErrCodeRangeExhausted
		}
		code = fmt.Sprintf("%04d", m.nextCode)
		m.nextCode++
	}

	var comunaNom string
	for _, c := range m.comunas {
		if c.Codigo == payload.ComunaCodigo {
			comunaNom = c.Nombre
			break
		}
	}
	var barrioNom *string
	if payload.BarrioCodigo != nil {
		for _, b := range m.barrios {
			if b.Codigo == *payload.BarrioCodigo {
				n := b.Nombre
				barrioNom = &n
				break
			}
		}
	}

	addFile := func(info domain.StagedFileInfo, priv bool) uuid.UUID {
		fid := uuid.New()
		m.files[fid] = &domain.Archivo{
			ID: fid, EstablecimientoID: id, Tipo: info.Tipo,
			StorageKey: info.StorageKey, MimeType: info.MimeType,
			Tamano: info.Tamano, Checksum: info.Checksum, EsPrivado: priv,
		}
		return fid
	}
	var fotoID, miniID, firmaID *uuid.UUID
	if !inventory {
		fID := addFile(foto, false)
		mID := addFile(mini, false)
		sID := addFile(firma, true)
		fotoID, miniID, firmaID = &fID, &mID, &sID
	}

	now := time.Now().UTC()
	effectiveActor := cloneUUID(rec.CreadoPor)
	if effectiveActor == nil {
		effectiveActor = cloneUUID(actorID)
	}
	var ficha *domain.FichaInventario
	if inventory {
		ficha = domain.CloneFichaInventario(&domain.FichaInventario{
			Ruta: payload.Ruta, Subruta: payload.Subruta, Tipo: payload.Tipo,
			Descripcion: payload.Descripcion, Categoria: payload.Categoria, Direccion: payload.Direccion,
			BarrioVeredaTexto: payload.BarrioVeredaTexto, ContactoPrivado: payload.ContactoPrivado,
			ResponsableNombre: payload.Responsable, ResponsableCargo: payload.ResponsableCargo,
			ResponsableTelefono: payload.ResponsableTelefono, ResponsableCorreo: payload.ResponsableCorreo,
			FormalidadEstado: payload.FormalidadEstado, RNTEstado: payload.RNTEstado, RNT: payload.RNT,
			Operacion: payload.Operacion, OperacionDetalle: payload.OperacionDetalle,
			Servicios: payload.Servicios, ServiciosDetalle: payload.ServiciosDetalle,
			Accesibilidad: payload.Accesibilidad, AccesibilidadDetalle: payload.AccesibilidadDetalle,
			Seguridad: payload.Seguridad, SeguridadDetalle: payload.SeguridadDetalle,
			Sostenibilidad: payload.Sostenibilidad, SostenibilidadDetalle: payload.SostenibilidadDetalle,
			Acuerdos: payload.Acuerdos, AcuerdosAutorizacionDetalle: payload.AcuerdosAutorizacionDetalle,
		})
	}
	est := &domain.Establecimiento{
		ID: id, Codigo: code, Nombre: payload.Nombre, Responsable: payload.Responsable,
		ComunaCodigo: payload.ComunaCodigo, ComunaNombre: comunaNom,
		BarrioCodigo: payload.BarrioCodigo, BarrioNombre: barrioNom,
		Longitud: payload.Longitud, Latitud: payload.Latitud, PrecisionGPS: payload.PrecisionGPS,
		FechaCaptura: payload.FechaCaptura, FechaSincronizacion: now, ActualizadoEn: now,
		CreadoPor: effectiveActor, Estado: domain.EstadoActivo, SectorCodigo: payload.SectorCodigo,
		Tipo: payload.Tipo, Ruta: payload.Ruta, Subruta: payload.Subruta,
		GPS: payload.GPS, Ficha: ficha,
		Prioritization:      prioritization,
		FotografiaArchivoID: fotoID, MiniaturaArchivoID: miniID, FirmaArchivoID: firmaID,
	}
	if prioritization != nil && payload.Priorizacion != nil {
		m.prioritizations[id] = append(m.prioritizations[id], domain.PrioritizationEvaluation{
			ID: uuid.New(), EstablecimientoID: id, PrioritizationScores: *payload.Priorizacion,
			PrioritizationResult: *prioritization,
			Observaciones:        domain.ClonePrioritizationObservations(domain.NormalizePrioritizationObservations(payload.PriorizacionObservaciones)),
			UsuarioID:            cloneUUID(effectiveActor), CreadoEn: now,
		})
	}
	if len(payload.Fotografias) > 0 {
		for _, manifest := range payload.Fotografias {
			info := rec.UploadedFiles[domain.TipoFotoInventario+":"+manifest.ID.String()]
			photoActor := cloneUUID(info.CreadoPor)
			if photoActor == nil {
				photoActor = cloneUUID(effectiveActor)
			}
			m.inventoryPhotos[manifest.ID] = domain.InventoryPhoto{
				ID: manifest.ID, EstablecimientoID: id, Orden: manifest.Orden,
				MimeType: info.MimeType, Size: info.Tamano, SHA256: info.Checksum,
				EsPrivado: true, StorageKey: info.StorageKey,
				CreadoPor: photoActor, FechaCreacion: now,
			}
		}
	}
	m.estByID[id] = est
	if payload.CierreAutorizaciones != nil {
		m.inventoryClosures[id] = closureRecord
	}
	if payload.EncuestaActor != nil {
		m.actorSurveys[id] = surveyRecord
	}
	if !inventory {
		m.consents[id] = &domain.Consentimiento{
			ID: uuid.New(), EstablecimientoID: id, NombreFirmante: payload.Responsable,
			Aceptado: true, VersionTerminos: payload.Consentimiento.VersionTerminos,
			HashContenido: payload.Consentimiento.HashContenido, FirmaArchivoID: *firmaID,
			FechaAceptacion: payload.Consentimiento.FechaAceptacion,
		}
	}
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: cloneUUID(effectiveActor), UsuarioNombre: "Recolector", Accion: "CREACION_SINCRONIZACION", CreadoEn: now,
	})
	jobID := uuid.New()
	m.syncJobs[jobID] = &domain.SyncJob{
		ID: jobID, EstablecimientoID: id, EstablecimientoCod: code, EstablecimientoNom: est.Nombre,
		Destino: "arcgis_online", Estado: "pendiente", CreadoEn: now, ActualizadoEn: now,
	}
	delete(m.staging, id)
	copyEst := *est
	return &copyEst, false, nil
}

func (m *Repo) GetFileByID(_ context.Context, archivoID uuid.UUID) (*domain.Archivo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, ok := m.files[archivoID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return f, nil
}

func (m *Repo) ListInventoryPhotos(_ context.Context, establecimientoID uuid.UUID) ([]domain.InventoryPhoto, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.listInventoryPhotosUnlocked(establecimientoID), nil
}

func (m *Repo) GetInventoryPhoto(_ context.Context, establecimientoID, photoID uuid.UUID) (*domain.InventoryPhoto, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	photo, ok := m.inventoryPhotos[photoID]
	if !ok || photo.EstablecimientoID != establecimientoID || photo.EliminadaEn != nil {
		return nil, domain.ErrNotFound
	}
	copyPhoto := photo
	copyPhoto.EsPrivado = photo.Orden != 1
	copyPhoto.CreadoPor = cloneUUID(photo.CreadoPor)
	return &copyPhoto, nil
}

func (m *Repo) listInventoryPhotosUnlocked(establecimientoID uuid.UUID) []domain.InventoryPhoto {
	photos := make([]domain.InventoryPhoto, 0)
	for _, photo := range m.inventoryPhotos {
		if photo.EstablecimientoID == establecimientoID && photo.EliminadaEn == nil {
			copyPhoto := photo
			copyPhoto.EsPrivado = photo.Orden != 1
			copyPhoto.CreadoPor = cloneUUID(photo.CreadoPor)
			copyPhoto.EliminadaPor = cloneUUID(photo.EliminadaPor)
			photos = append(photos, copyPhoto)
		}
	}
	sort.Slice(photos, func(i, j int) bool { return photos[i].Orden < photos[j].Orden })
	return photos
}

func (m *Repo) CanManageEstablishment(_ context.Context, id uuid.UUID, actorID *uuid.UUID, isAdmin bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return domain.ErrNotFound
	}
	if e.SectorCodigo == "" {
		return domain.ErrNotFound
	}
	if !isAdmin && !sameActor(e.CreadoPor, actorID) {
		return domain.ErrForbidden
	}
	return nil
}

func (m *Repo) UpdateInventoryEstablishment(ctx context.Context, id uuid.UUID, patch domain.InventoryUpdate, actorID uuid.UUID, isAdmin bool) (*domain.AdminEstablecimiento, error) {
	if err := domain.NormalizeAndValidateInventoryUpdate(&patch); err != nil {
		return nil, err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.SectorCodigo == "" {
		return nil, domain.ErrNotFound
	}
	if !isAdmin && !sameActor(e.CreadoPor, &actorID) {
		return nil, domain.ErrForbidden
	}
	if e.Ficha == nil {
		return nil, domain.ErrValidation
	}
	if (patch.Ruta != nil && *patch.Ruta != e.Ficha.Ruta) || (patch.Subruta != nil && *patch.Subruta != e.Ficha.Subruta) {
		return nil, domain.ErrImmutableClass
	}
	previousName, previousComuna := e.Nombre, e.ComunaCodigo
	previousComunaNom := e.ComunaNombre
	previousBarrio := cloneString(e.BarrioCodigo)
	previousBarrioNom := cloneString(e.BarrioNombre)
	previousResp := e.Responsable
	previousFicha := *domain.CloneFichaInventario(e.Ficha)
	previousLat, previousLng, previousPrecision, previousDate := e.Latitud, e.Longitud, e.PrecisionGPS, e.FechaCaptura
	var previousPrioritization *domain.PrioritizationResult
	if e.Prioritization != nil {
		copyResult := *e.Prioritization
		previousPrioritization = &copyResult
	}
	var previousGPS *domain.GPSCapture
	if e.GPS != nil {
		copyGPS := *e.GPS
		previousGPS = &copyGPS
	}

	nextName := previousName
	if patch.Nombre != nil {
		nextName = *patch.Nombre
	}
	nextComuna, nextComunaNom := previousComuna, previousComunaNom
	if patch.ComunaCodigo != nil {
		nextComuna = *patch.ComunaCodigo
		for _, c := range m.comunas {
			if c.Codigo == *patch.ComunaCodigo {
				nextComunaNom = c.Nombre
				break
			}
		}
	}
	nextBarrio, nextBarrioNom := previousBarrio, previousBarrioNom
	if patch.BarrioCodigo != nil {
		nextBarrio = nil
		nextBarrioNom = nil
		if *patch.BarrioCodigo != "" {
			code := *patch.BarrioCodigo
			nextBarrio = &code
			for _, b := range m.barrios {
				if b.Codigo == code {
					n := b.Nombre
					nextBarrioNom = &n
					break
				}
			}
		}
	}
	if patch.ComunaCodigo != nil || patch.BarrioCodigo != nil {
		if err := m.ValidateTerritory(ctx, nextComuna, nextBarrio); err != nil {
			return nil, err
		}
	}

	nextResp := previousResp
	nextFicha := *domain.CloneFichaInventario(e.Ficha)
	apply := func(dst *string, src *string) {
		if src != nil {
			*dst = *src
		}
	}
	apply(&nextFicha.Tipo, patch.Tipo)
	apply(&nextFicha.Descripcion, patch.Descripcion)
	apply(&nextFicha.Categoria, patch.Categoria)
	apply(&nextFicha.Direccion, patch.Direccion)
	apply(&nextFicha.BarrioVeredaTexto, patch.BarrioVeredaTexto)
	apply(&nextFicha.ContactoPrivado, patch.ContactoPrivado)
	if patch.ResponsableNombre != nil {
		nextResp = *patch.ResponsableNombre
		nextFicha.ResponsableNombre = *patch.ResponsableNombre
	}
	apply(&nextFicha.ResponsableCargo, patch.ResponsableCargo)
	apply(&nextFicha.ResponsableTelefono, patch.ResponsableTelefono)
	apply(&nextFicha.ResponsableCorreo, patch.ResponsableCorreo)
	apply(&nextFicha.FormalidadEstado, patch.FormalidadEstado)
	apply(&nextFicha.RNTEstado, patch.RNTEstado)
	apply(&nextFicha.RNT, patch.RNT)
	apply(&nextFicha.Operacion, patch.Operacion)
	apply(&nextFicha.Servicios, patch.Servicios)
	apply(&nextFicha.Accesibilidad, patch.Accesibilidad)
	apply(&nextFicha.Seguridad, patch.Seguridad)
	apply(&nextFicha.Sostenibilidad, patch.Sostenibilidad)
	apply(&nextFicha.Acuerdos, patch.Acuerdos)
	if patch.OperacionDetalle != nil {
		nextFicha.OperacionDetalle = patch.OperacionDetalle
	}
	if patch.ServiciosDetalle != nil {
		nextFicha.ServiciosDetalle = patch.ServiciosDetalle
	}
	if patch.AccesibilidadDetalle != nil {
		nextFicha.AccesibilidadDetalle = patch.AccesibilidadDetalle
	}
	if patch.SeguridadDetalle != nil {
		if patch.SeguridadDetalle.MedidasSeguridad == "" {
			nextFicha.SeguridadDetalle = nil
		} else {
			nextFicha.SeguridadDetalle = patch.SeguridadDetalle
		}
	}
	if patch.SostenibilidadDetalle != nil {
		nextFicha.SostenibilidadDetalle = patch.SostenibilidadDetalle
	}
	if patch.AcuerdosAutorizacionDetalle != nil {
		nextFicha.AcuerdosAutorizacionDetalle = patch.AcuerdosAutorizacionDetalle
	}
	nextFicha = *domain.CloneFichaInventario(&nextFicha)
	if err := domain.ValidateFormalidadYRNT(nextFicha.FormalidadEstado, nextFicha.RNTEstado, nextFicha.RNT); err != nil {
		return nil, err
	}

	nextGPS := previousGPS
	nextLat, nextLng, nextPrecision, nextDate := previousLat, previousLng, previousPrecision, previousDate
	if patch.GPS != nil {
		gps := *patch.GPS
		nextGPS = &gps
		if gps.Latitud != nil && gps.Longitud != nil && gps.PrecisionGPS != nil {
			nextLat, nextLng, nextPrecision = *gps.Latitud, *gps.Longitud, *gps.PrecisionGPS
		}
		if !gps.FechaCaptura.IsZero() {
			nextDate = gps.FechaCaptura
		}
	}

	priorityChanged := false
	var effectiveScores domain.PrioritizationScores
	var effectiveObs *domain.PrioritizationObservations
	var currentResult *domain.PrioritizationResult
	if patch.Prioritization != nil || patch.PriorizacionObservaciones != nil {
		history := m.prioritizations[id]
		formulaVersion := patch.VersionFormula
		if formulaVersion == "" {
			formulaVersion = domain.PrioritizationFormulaV1
		}
		if patch.Prioritization != nil {
			effectiveScores = *patch.Prioritization
			effectiveObs = domain.NormalizePrioritizationObservations(patch.PriorizacionObservaciones)
		} else {
			if len(history) == 0 {
				return nil, fmt.Errorf("%w: no existe evaluación previa para adjuntar observaciones", domain.ErrValidation)
			}
			latest := history[len(history)-1]
			effectiveScores = latest.PrioritizationScores
			if patch.VersionFormula == "" {
				formulaVersion = latest.VersionFormula
			}
			effectiveObs = domain.NormalizePrioritizationObservations(patch.PriorizacionObservaciones)
		}
		if patch.PriorizacionObservaciones == nil && len(history) > 0 {
			effectiveObs = history[len(history)-1].Observaciones
		}
		result, err := domain.ComputePrioritization(effectiveScores, formulaVersion)
		if err != nil {
			return nil, err
		}
		currentResult = &result
		if len(history) == 0 {
			priorityChanged = true
		} else {
			latest := history[len(history)-1]
			scoresChanged := latest.VersionFormula != result.VersionFormula || !sameScores(latest.PrioritizationScores, effectiveScores)
			obsChanged := patch.PriorizacionObservaciones != nil && !domain.SamePrioritizationObservations(latest.Observaciones, effectiveObs)
			if scoresChanged {
				priorityChanged = true
			} else if obsChanged {
				priorityChanged = true
			}
		}
	}

	changed := previousName != nextName || previousComuna != nextComuna || !sameStringPtr(previousBarrio, nextBarrio) ||
		previousResp != nextResp || !domain.SameFichaInventario(previousFicha, nextFicha) ||
		previousLat != nextLat || previousLng != nextLng || previousPrecision != nextPrecision ||
		!previousDate.Equal(nextDate) || priorityChanged || !sameGPS(previousGPS, nextGPS)
	if !changed {
		return m.adminProjectionUnlocked(e), nil
	}

	e.Nombre, e.ComunaCodigo, e.ComunaNombre = nextName, nextComuna, nextComunaNom
	e.BarrioCodigo, e.BarrioNombre = nextBarrio, nextBarrioNom
	e.Responsable = nextResp
	e.Ficha = &nextFicha
	e.Tipo = nextFicha.Tipo
	e.GPS = nextGPS
	e.Latitud, e.Longitud, e.PrecisionGPS, e.FechaCaptura = nextLat, nextLng, nextPrecision, nextDate
	if priorityChanged && currentResult != nil {
		e.Prioritization = currentResult
		m.prioritizations[id] = append(m.prioritizations[id], domain.PrioritizationEvaluation{
			ID: uuid.New(), EstablecimientoID: id, PrioritizationScores: effectiveScores,
			PrioritizationResult: *currentResult,
			Observaciones:        domain.ClonePrioritizationObservations(effectiveObs),
			UsuarioID:            cloneUUID(&actorID), CreadoEn: time.Now().UTC(),
		})
	}
	if currentResult == nil && e.Prioritization != nil {
		copyResult := *e.Prioritization
		currentResult = &copyResult
	}
	e.ActualizadoEn = time.Now().UTC()
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: cloneUUID(&actorID),
		Accion: "ACTUALIZACION_FICHA",
		DetalleAnterior: map[string]any{"nombre": previousName, "comuna_codigo": previousComuna, "barrio_codigo": previousBarrio, "ficha": previousFicha,
			"latitud": previousLat, "longitud": previousLng, "precision_gps": previousPrecision, "gps": previousGPS, "priorizacion": previousPrioritization},
		DetalleNuevo: map[string]any{"nombre": e.Nombre, "comuna_codigo": e.ComunaCodigo, "barrio_codigo": e.BarrioCodigo, "ficha": *e.Ficha,
			"latitud": e.Latitud, "longitud": e.Longitud, "precision_gps": e.PrecisionGPS, "gps": e.GPS, "priorizacion": currentResult},
		CreadoEn: e.ActualizadoEn,
	})
	return m.adminProjectionUnlocked(e), nil
}

func (m *Repo) SaveInventoryPhoto(_ context.Context, id uuid.UUID, photo domain.InventoryPhoto, replacePhotoID *uuid.UUID, actorID uuid.UUID, isAdmin bool) (*domain.InventoryPhoto, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.SectorCodigo == "" {
		return nil, domain.ErrNotFound
	}
	if !isAdmin && !sameActor(e.CreadoPor, &actorID) {
		return nil, domain.ErrForbidden
	}
	if photo.ID == uuid.Nil || photo.EstablecimientoID != id {
		return nil, domain.ErrValidation
	}
	if existing, exists := m.inventoryPhotos[photo.ID]; exists {
		if existing.EstablecimientoID == id && existing.EliminadaEn == nil && strings.EqualFold(existing.SHA256, photo.SHA256) {
			copyPhoto := existing
			copyPhoto.EsPrivado = existing.Orden != 1
			return &copyPhoto, nil
		}
		return nil, domain.ErrConflict
	}
	active := m.listInventoryPhotosUnlocked(id)
	order := len(active) + 1
	if replacePhotoID != nil {
		old, exists := m.inventoryPhotos[*replacePhotoID]
		if !exists || old.EstablecimientoID != id || old.EliminadaEn != nil || *replacePhotoID == photo.ID {
			return nil, domain.ErrNotFound
		}
		order = old.Orden
		now := time.Now().UTC()
		old.EliminadaEn, old.EliminadaPor = &now, cloneUUID(&actorID)
		m.inventoryPhotos[old.ID] = old
	} else if len(active) >= 5 {
		return nil, domain.ErrPhotoLimit
	}
	photo.Orden = order
	photo.EsPrivado = order != 1
	photo.CreadoPor = cloneUUID(&actorID)
	photo.EliminadaEn, photo.EliminadaPor = nil, nil
	m.inventoryPhotos[photo.ID] = photo
	action := "ADICION_FOTOGRAFIA"
	if replacePhotoID != nil {
		action = "REEMPLAZO_FOTOGRAFIA"
	}
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: cloneUUID(&actorID), Accion: action,
		DetalleNuevo: map[string]any{"foto_id": photo.ID, "reemplaza_foto_id": replacePhotoID, "checksum": photo.SHA256},
		CreadoEn:     time.Now().UTC(),
	})
	copyPhoto := photo
	return &copyPhoto, nil
}

func (m *Repo) DeleteInventoryPhoto(_ context.Context, id, photoID, actorID uuid.UUID, isAdmin bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.SectorCodigo == "" {
		return domain.ErrNotFound
	}
	if !isAdmin && !sameActor(e.CreadoPor, &actorID) {
		return domain.ErrForbidden
	}
	photo, exists := m.inventoryPhotos[photoID]
	if !exists || photo.EstablecimientoID != id {
		return domain.ErrNotFound
	}
	if photo.EliminadaEn != nil {
		return nil
	}
	active := m.listInventoryPhotosUnlocked(id)
	if len(active) <= 1 {
		return domain.ErrLastPhoto
	}
	now := time.Now().UTC()
	photo.EliminadaEn, photo.EliminadaPor = &now, cloneUUID(&actorID)
	m.inventoryPhotos[photoID] = photo
	for i, current := range m.listInventoryPhotosUnlocked(id) {
		current.Orden = i + 1
		m.inventoryPhotos[current.ID] = current
	}
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: cloneUUID(&actorID), Accion: "ELIMINACION_FOTOGRAFIA",
		DetalleNuevo: map[string]any{"foto_id": photoID}, CreadoEn: now,
	})
	return nil
}

func (m *Repo) ReorderInventoryPhotos(_ context.Context, id uuid.UUID, photoIDs []uuid.UUID, actorID uuid.UUID, isAdmin bool) ([]domain.InventoryPhoto, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok || e.SectorCodigo == "" {
		return nil, domain.ErrNotFound
	}
	if !isAdmin && !sameActor(e.CreadoPor, &actorID) {
		return nil, domain.ErrForbidden
	}
	active := m.listInventoryPhotosUnlocked(id)
	if len(photoIDs) != len(active) || len(photoIDs) < 1 || len(photoIDs) > 5 {
		return nil, domain.ErrValidation
	}
	available := make(map[uuid.UUID]struct{}, len(active))
	for _, photo := range active {
		available[photo.ID] = struct{}{}
	}
	seen := make(map[uuid.UUID]struct{}, len(photoIDs))
	for _, photoID := range photoIDs {
		if _, ok := available[photoID]; !ok {
			return nil, domain.ErrValidation
		}
		if _, duplicate := seen[photoID]; duplicate {
			return nil, domain.ErrValidation
		}
		seen[photoID] = struct{}{}
	}
	unchanged := true
	for order, photo := range active {
		if photo.ID != photoIDs[order] {
			unchanged = false
			break
		}
	}
	if unchanged {
		return active, nil
	}
	for order, photoID := range photoIDs {
		photo := m.inventoryPhotos[photoID]
		photo.Orden = order + 1
		m.inventoryPhotos[photoID] = photo
	}
	now := time.Now().UTC()
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: cloneUUID(&actorID), Accion: "REORDEN_FOTOGRAFIAS",
		DetalleNuevo: map[string]any{"photo_ids": photoIDs}, CreadoEn: now,
	})
	return m.listInventoryPhotosUnlocked(id), nil
}

func (m *Repo) adminProjectionUnlocked(e *domain.Establecimiento) *domain.AdminEstablecimiento {
	pub := application.ToPublicProjection(*e)
	return &domain.AdminEstablecimiento{
		PublicEstablecimiento: pub, CreadoPor: cloneUUID(e.CreadoPor), CreadoPorNombre: m.userNameByIDUnlocked(e.CreadoPor), SectorCodigo: e.SectorCodigo,
		GPS: e.GPS, Ficha: domain.CloneFichaInventario(e.Ficha),
		Priorizaciones: cloneEvaluations(m.prioritizations[e.ID]),
		Fotografias:    m.listInventoryPhotosUnlocked(e.ID), Responsable: e.Responsable,
		Consentimiento: m.consents[e.ID], ActualizadoEn: e.ActualizadoEn,
	}
}

func cloneEvaluations(evals []domain.PrioritizationEvaluation) []domain.PrioritizationEvaluation {
	if len(evals) == 0 {
		return nil
	}
	out := make([]domain.PrioritizationEvaluation, len(evals))
	for i, ev := range evals {
		out[i] = ev
		out[i].Observaciones = domain.ClonePrioritizationObservations(ev.Observaciones)
		out[i].UsuarioID = cloneUUID(ev.UsuarioID)
	}
	return out
}

func sameActor(owner, actor *uuid.UUID) bool {
	return owner != nil && actor != nil && *owner == *actor
}

func sameStringPtr(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func sameFloatPtr(a, b *float64) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func sameGPS(a, b *domain.GPSCapture) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return sameFloatPtr(a.Latitud, b.Latitud) && sameFloatPtr(a.Longitud, b.Longitud) &&
		sameFloatPtr(a.PrecisionGPS, b.PrecisionGPS) && a.Metodo == b.Metodo && a.FechaCaptura.Equal(b.FechaCaptura)
}

func sameScores(a, b domain.PrioritizationScores) bool {
	return sameFloatPtr(a.Pertinencia, b.Pertinencia) && sameFloatPtr(a.Accesibilidad, b.Accesibilidad) &&
		sameFloatPtr(a.Sostenibilidad, b.Sostenibilidad) && sameFloatPtr(a.CalidadSeguridad, b.CalidadSeguridad) &&
		sameFloatPtr(a.Logistica, b.Logistica) && sameFloatPtr(a.Articulacion, b.Articulacion) &&
		sameFloatPtr(a.Promocion, b.Promocion)
}

func (m *Repo) ListAdmin(_ context.Context, filter domain.EstablishmentFilter) ([]domain.AdminEstablecimiento, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	q := strings.ToLower(filter.Query)
	var out []domain.AdminEstablecimiento
	for _, e := range m.estByID {
		if filter.ComunaCodigo != "" && e.ComunaCodigo != filter.ComunaCodigo {
			continue
		}
		if filter.BarrioCodigo != "" && (e.BarrioCodigo == nil || *e.BarrioCodigo != filter.BarrioCodigo) {
			continue
		}
		if filter.Estado != "" && e.Estado != filter.Estado {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(e.Nombre), q) &&
			!strings.Contains(strings.ToLower(e.Codigo), q) &&
			!strings.Contains(strings.ToLower(e.Responsable), q) {
			continue
		}
		if filter.BBox != nil {
			if e.Longitud < filter.BBox[0] || e.Longitud > filter.BBox[2] || e.Latitud < filter.BBox[1] || e.Latitud > filter.BBox[3] {
				continue
			}
		}
		out = append(out, *m.adminProjectionUnlocked(e))
	}
	return out, len(out), nil
}

func (m *Repo) userNameByIDUnlocked(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	for _, user := range m.users {
		if user.ID == *id {
			return user.Nombre
		}
	}
	return ""
}

func (m *Repo) GetAdminByID(_ context.Context, id uuid.UUID) (*domain.AdminEstablecimiento, []domain.AuditEntry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, nil, domain.ErrNotFound
	}
	return m.adminProjectionUnlocked(e), append([]domain.AuditEntry(nil), m.audits[id]...), nil
}

func (m *Repo) UpdateEstablishment(_ context.Context, id uuid.UUID, patch domain.EstablishmentUpdate, actorID uuid.UUID) (*domain.AdminEstablecimiento, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	if patch.Nombre != nil {
		e.Nombre = *patch.Nombre
	}
	if patch.Responsable != nil {
		e.Responsable = *patch.Responsable
		if e.Ficha != nil {
			e.Ficha.ResponsableNombre = *patch.Responsable
		}
	}
	if patch.ComunaCodigo != nil {
		e.ComunaCodigo = *patch.ComunaCodigo
		for _, c := range m.comunas {
			if c.Codigo == *patch.ComunaCodigo {
				e.ComunaNombre = c.Nombre
				break
			}
		}
		if patch.BarrioCodigo != nil && *patch.BarrioCodigo != "" {
			code := *patch.BarrioCodigo
			e.BarrioCodigo = &code
			for _, b := range m.barrios {
				if b.Codigo == *patch.BarrioCodigo {
					n := b.Nombre
					e.BarrioNombre = &n
					break
				}
			}
		} else {
			e.BarrioCodigo = nil
		}
	}
	accion := "ACTUALIZACION_ADMIN"
	if patch.Estado != nil {
		if e.Estado != *patch.Estado && *patch.Estado == domain.EstadoInactivo {
			accion = "DESACTIVACION_ADMIN"
		}
		e.Estado = *patch.Estado
	}
	if patch.Prioritization != nil || patch.PriorizacionObservaciones != nil {
		if e.SectorCodigo == "" {
			return nil, fmt.Errorf("%w: solo las fichas con sector aceptan nuevas evaluaciones", domain.ErrValidation)
		}
		history := m.prioritizations[id]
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
		e.Prioritization = &result
		effectiveObs := patch.PriorizacionObservaciones
		if effectiveObs == nil && len(history) > 0 {
			effectiveObs = history[len(history)-1].Observaciones
		}
		m.prioritizations[id] = append(m.prioritizations[id], domain.PrioritizationEvaluation{
			ID: uuid.New(), EstablecimientoID: id, PrioritizationScores: scores,
			PrioritizationResult: result,
			Observaciones:        domain.ClonePrioritizationObservations(domain.NormalizePrioritizationObservations(effectiveObs)),
			UsuarioID:            cloneUUID(&actorID), CreadoEn: time.Now().UTC(),
		})
	}
	e.ActualizadoEn = time.Now().UTC()
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: &actorID, UsuarioNombre: "Administrador Piloto", Accion: accion, CreadoEn: e.ActualizadoEn,
	})
	return m.adminProjectionUnlocked(e), nil
}

func cloneUUID(id *uuid.UUID) *uuid.UUID {
	if id == nil {
		return nil
	}
	copyID := *id
	return &copyID
}

func cloneString(value *string) *string {
	if value == nil {
		return nil
	}
	copyValue := *value
	return &copyValue
}

func (m *Repo) GetAdminMetrics(context.Context) (domain.AdminMetrics, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var met domain.AdminMetrics
	byTer := make(map[string]*domain.TerritoryMetric)
	for _, e := range m.estByID {
		if e.Estado == domain.EstadoActivo {
			met.TotalActivos++
			met.Recientes7Dias++
			tm, ok := byTer[e.ComunaCodigo]
			if !ok {
				tm = &domain.TerritoryMetric{ComunaCodigo: e.ComunaCodigo, ComunaNombre: e.ComunaNombre}
				byTer[e.ComunaCodigo] = tm
			}
			tm.Cantidad++
		} else {
			met.TotalInactivos++
		}
	}
	for _, tm := range byTer {
		met.PorTerritorio = append(met.PorTerritorio, *tm)
	}
	for _, j := range m.syncJobs {
		if j.Estado == "pendiente" || j.Estado == "procesando" {
			met.PendientesArcGIS++
		} else if j.Estado == "fallido" {
			met.ErroresSync++
		}
	}
	return met, nil
}

func (m *Repo) ListSyncJobs(context.Context, int) ([]domain.SyncJob, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SyncJob
	for _, j := range m.syncJobs {
		out = append(out, *j)
	}
	return out, nil
}

func (m *Repo) RetrySyncJob(_ context.Context, jobID uuid.UUID) (*domain.SyncJob, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.syncJobs[jobID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	if j.Estado != "fallido" && j.Estado != "pendiente" {
		return nil, fmt.Errorf("%w: solo se reencolan trabajos fallidos o pendientes", domain.ErrConflict)
	}
	j.Intentos++
	j.Estado = "pendiente"
	j.ActualizadoEn = time.Now().UTC()
	return j, nil
}

// MatchesCommittedActorSurvey is internal and called only after authorizing the point.
func (m *Repo) MatchesCommittedActorSurvey(_ context.Context, id uuid.UUID, incoming *domain.ActorSurvey) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	record, ok := m.actorSurveys[id]
	return ok && domain.ActorSurveyEvidenceMatches(incoming, &record.datos, record.firmaPNG), nil
}
