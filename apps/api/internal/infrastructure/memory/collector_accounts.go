package memory

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type collectorAuditEntry struct {
	Actor, User uuid.UUID
	Action      string
	At          time.Time
}

func (m *Repo) ListCollectors(_ context.Context, limit, offset int) ([]domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	result := make([]domain.User, 0)
	for _, u := range m.users {
		if u.Rol == domain.RoleRecolector {
			result = append(result, publicCollector(*u))
		}
	}
	slices.SortFunc(result, func(a, b domain.User) int {
		if c := strings.Compare(strings.ToLower(a.Nombre), strings.ToLower(b.Nombre)); c != 0 {
			return c
		}
		return strings.Compare(a.ID.String(), b.ID.String())
	})
	start := min(offset, len(result))
	return result[start:min(start+limit, len(result))], nil
}

func (m *Repo) CreateCollector(_ context.Context, actor uuid.UUID, u domain.User) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := strings.ToLower(u.Email)
	if m.users[key] != nil {
		return nil, collectorEmailConflict()
	}
	u.ID, u.Rol, u.Activo = uuid.New(), domain.RoleRecolector, true
	u.CreadoEn = time.Now().UTC()
	m.users[key] = &u
	m.collectorAudits = append(m.collectorAudits, collectorAuditEntry{actor, u.ID, "crear", u.CreadoEn})
	copy := publicCollector(u)
	return &copy, nil
}

func (m *Repo) UpdateCollector(_ context.Context, actor, id uuid.UUID, update domain.CollectorAccountUpdate) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u := m.collectorByID(id)
	if u == nil {
		return nil, domain.ErrNotFound
	}
	oldEmail, newEmail := strings.ToLower(u.Email), strings.ToLower(update.Email)
	if oldEmail != newEmail && m.users[newEmail] != nil {
		return nil, collectorEmailConflict()
	}
	if u.Email == update.Email && u.Nombre == update.Name && u.Activo == update.Active {
		copy := publicCollector(*u)
		return &copy, nil
	}
	newUser := *u
	action := "editar"
	if newUser.Activo != update.Active {
		if update.Active {
			action = "activar"
		} else {
			action = "desactivar"
		}
	}
	if newUser.Activo != update.Active || newUser.Email != update.Email {
		newUser.SessionVersion++
	}
	newUser.Nombre, newUser.Email, newUser.Activo = update.Name, update.Email, update.Active
	delete(m.users, oldEmail)
	m.users[newEmail] = &newUser
	m.collectorAudits = append(m.collectorAudits, collectorAuditEntry{actor, id, action, time.Now().UTC()})
	copy := publicCollector(newUser)
	return &copy, nil
}

func (m *Repo) ResetCollectorPassword(_ context.Context, actor, id uuid.UUID, hash string) (*domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u := m.collectorByID(id)
	if u == nil || !u.Activo {
		return nil, domain.ErrNotFound
	}
	newUser := *u
	newUser.PasswordHash = hash
	newUser.SessionVersion++
	m.users[strings.ToLower(u.Email)] = &newUser
	m.collectorAudits = append(m.collectorAudits, collectorAuditEntry{actor, id, "restablecer_acceso", time.Now().UTC()})
	copy := publicCollector(newUser)
	return &copy, nil
}

func (m *Repo) ChangeOwnPassword(_ context.Context, id uuid.UUID, hash string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, u := range m.users {
		if u.ID == id && u.Activo {
			next := *u
			next.PasswordHash = hash
			next.SessionVersion++
			m.users[key] = &next
			return nil
		}
	}
	return domain.ErrNotFound
}

func (m *Repo) collectorByID(id uuid.UUID) *domain.User {
	for _, u := range m.users {
		if u.ID == id && u.Rol == domain.RoleRecolector {
			return u
		}
	}
	return nil
}

func collectorEmailConflict() error {
	return fmt.Errorf("%w: este correo ya está en uso", domain.ErrConflict)
}
func publicCollector(u domain.User) domain.User { u.PasswordHash = ""; u.SessionVersion = 0; return u }
