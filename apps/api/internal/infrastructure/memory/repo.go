package memory

import (
	"context"
	"fmt"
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
type Repo struct {
	mu       sync.Mutex
	nextCode int
	comunas  []domain.ComunaCorregimiento
	barrios  []domain.Barrio
	users    map[string]*domain.User
	estByID  map[uuid.UUID]*domain.Establecimiento
	consents map[uuid.UUID]*domain.Consentimiento
	files    map[uuid.UUID]*domain.Archivo
	staging  map[uuid.UUID]*domain.SyncStagingRecord
	audits   map[uuid.UUID][]domain.AuditEntry
	syncJobs map[uuid.UUID]*domain.SyncJob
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
		nextCode: startNextCode,
		comunas:  comunas,
		barrios:  barrios,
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
		estByID:  make(map[uuid.UUID]*domain.Establecimiento),
		consents: make(map[uuid.UUID]*domain.Consentimiento),
		files:    make(map[uuid.UUID]*domain.Archivo),
		staging:  make(map[uuid.UUID]*domain.SyncStagingRecord),
		audits:   make(map[uuid.UUID][]domain.AuditEntry),
		syncJobs: make(map[uuid.UUID]*domain.SyncJob),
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
		out = append(out, *e)
	}
	return out, len(out), nil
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

func (m *Repo) UpsertSyncStaging(_ context.Context, payload domain.SyncStagingPayload, actorID *uuid.UUID) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, exists := m.staging[payload.EstablecimientoID]
	if !exists {
		rec = &domain.SyncStagingRecord{
			EstablecimientoID: payload.EstablecimientoID,
			UploadedFiles:     make(map[string]domain.StagedFileInfo),
			CreadoPor:         actorID,
		}
		m.staging[payload.EstablecimientoID] = rec
	}
	rec.Payload = payload
	return rec, nil
}

func (m *Repo) RecordStagedFile(_ context.Context, id uuid.UUID, info domain.StagedFileInfo) (*domain.SyncStagingRecord, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.staging[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	rec.UploadedFiles[info.Tipo] = info
	return rec, nil
}

func (m *Repo) CommitStagedEstablishment(_ context.Context, id uuid.UUID, actorID *uuid.UUID) (*domain.Establecimiento, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if existing, ok := m.estByID[id]; ok {
		copyEst := *existing
		return &copyEst, true, nil
	}
	rec, ok := m.staging[id]
	if !ok {
		return nil, false, domain.ErrNotFound
	}
	foto, okF := rec.UploadedFiles[domain.TipoFotografia]
	mini, okM := rec.UploadedFiles[domain.TipoMiniatura]
	firma, okS := rec.UploadedFiles[domain.TipoFirma]
	if !okF || !okM || !okS {
		return nil, false, domain.ErrIncompleteUpload
	}
	if m.nextCode > domain.MaxCodigoForm {
		return nil, false, domain.ErrCodeRangeExhausted
	}
	code := fmt.Sprintf("%04d", m.nextCode)
	m.nextCode++

	var comunaNom string
	for _, c := range m.comunas {
		if c.Codigo == rec.Payload.ComunaCodigo {
			comunaNom = c.Nombre
			break
		}
	}
	var barrioNom *string
	if rec.Payload.BarrioCodigo != nil {
		for _, b := range m.barrios {
			if b.Codigo == *rec.Payload.BarrioCodigo {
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
	fotoID := addFile(foto, false)
	miniID := addFile(mini, false)
	firmaID := addFile(firma, true)

	now := time.Now().UTC()
	est := &domain.Establecimiento{
		ID: id, Codigo: code, Nombre: rec.Payload.Nombre, Responsable: rec.Payload.Responsable,
		ComunaCodigo: rec.Payload.ComunaCodigo, ComunaNombre: comunaNom,
		BarrioCodigo: rec.Payload.BarrioCodigo, BarrioNombre: barrioNom,
		Longitud: rec.Payload.Longitud, Latitud: rec.Payload.Latitud, PrecisionGPS: rec.Payload.PrecisionGPS,
		FechaCaptura: rec.Payload.FechaCaptura, FechaSincronizacion: now, ActualizadoEn: now,
		CreadoPor: actorID, Estado: domain.EstadoActivo,
		FotografiaArchivoID: &fotoID, MiniaturaArchivoID: &miniID, FirmaArchivoID: &firmaID,
	}
	m.estByID[id] = est
	m.consents[id] = &domain.Consentimiento{
		ID: uuid.New(), EstablecimientoID: id, NombreFirmante: rec.Payload.Responsable,
		Aceptado: true, VersionTerminos: rec.Payload.Consentimiento.VersionTerminos,
		HashContenido: rec.Payload.Consentimiento.HashContenido, FirmaArchivoID: firmaID,
		FechaAceptacion: rec.Payload.Consentimiento.FechaAceptacion,
	}
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: actorID, UsuarioNombre: "Recolector", Accion: "CREACION_SINCRONIZACION", CreadoEn: now,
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
		pub := application.ToPublicProjection(*e)
		out = append(out, domain.AdminEstablecimiento{
			PublicEstablecimiento: pub,
			Responsable:           e.Responsable,
			Consentimiento:        m.consents[e.ID],
			ActualizadoEn:         e.ActualizadoEn,
		})
	}
	return out, len(out), nil
}

func (m *Repo) GetAdminByID(_ context.Context, id uuid.UUID) (*domain.AdminEstablecimiento, []domain.AuditEntry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.estByID[id]
	if !ok {
		return nil, nil, domain.ErrNotFound
	}
	pub := application.ToPublicProjection(*e)
	return &domain.AdminEstablecimiento{
		PublicEstablecimiento: pub,
		Responsable:           e.Responsable,
		Consentimiento:        m.consents[e.ID],
		ActualizadoEn:         e.ActualizadoEn,
	}, m.audits[id], nil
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
	}
	if patch.ComunaCodigo != nil {
		e.ComunaCodigo = *patch.ComunaCodigo
		for _, c := range m.comunas {
			if c.Codigo == *patch.ComunaCodigo {
				e.ComunaNombre = c.Nombre
				break
			}
		}
		e.BarrioCodigo = patch.BarrioCodigo
		e.BarrioNombre = nil
		if patch.BarrioCodigo != nil {
			for _, b := range m.barrios {
				if b.Codigo == *patch.BarrioCodigo {
					n := b.Nombre
					e.BarrioNombre = &n
					break
				}
			}
		}
	}
	accion := "ACTUALIZACION_ADMIN"
	if patch.Estado != nil {
		if e.Estado != *patch.Estado && *patch.Estado == domain.EstadoInactivo {
			accion = "DESACTIVACION_ADMIN"
		}
		e.Estado = *patch.Estado
	}
	e.ActualizadoEn = time.Now().UTC()
	m.audits[id] = append(m.audits[id], domain.AuditEntry{
		ID: uuid.New(), EstablecimientoID: id, UsuarioID: &actorID, UsuarioNombre: "Administrador Piloto", Accion: accion, CreadoEn: e.ActualizadoEn,
	})
	pub := application.ToPublicProjection(*e)
	return &domain.AdminEstablecimiento{
		PublicEstablecimiento: pub, Responsable: e.Responsable, Consentimiento: m.consents[id], ActualizadoEn: e.ActualizadoEn,
	}, nil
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
	j.Intentos++
	j.Estado = "pendiente"
	j.ActualizadoEn = time.Now().UTC()
	return j, nil
}
