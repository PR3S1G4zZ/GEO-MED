package application

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net/mail"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

type CollectorAccounts struct {
	repo domain.CollectorAccountRepository
}

func NewCollectorAccounts(repo domain.CollectorAccountRepository) *CollectorAccounts {
	return &CollectorAccounts{repo: repo}
}

func (s *CollectorAccounts) List(ctx context.Context, limit, offset int) ([]domain.User, error) {
	if limit < 1 || limit > 100 || offset < 0 {
		return nil, fmt.Errorf("%w: paginación inválida", domain.ErrValidation)
	}
	return s.repo.ListCollectors(ctx, limit, offset)
}

// Find restricts the existing admin account listing to one collector. It never
// returns administrator accounts or changes the authorization of this endpoint.
func (s *CollectorAccounts) Find(ctx context.Context, id uuid.UUID) (*domain.User, error) {
	user, err := s.repo.FindByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if user.Rol != domain.RoleRecolector {
		return nil, domain.ErrNotFound
	}
	account := *user
	account.PasswordHash = ""
	account.SessionVersion = 0
	return &account, nil
}

func (s *CollectorAccounts) Create(ctx context.Context, actor uuid.UUID, name, email string) (*domain.User, string, error) {
	values, err := collectorValues(name, email, true)
	if err != nil {
		return nil, "", err
	}
	password, hash, err := newCollectorPassword()
	if err != nil {
		return nil, "", err
	}
	user, err := s.repo.CreateCollector(ctx, actor, domain.User{Nombre: values.Name, Email: values.Email, PasswordHash: hash})
	if err != nil {
		return nil, "", err
	}
	return user, password, nil
}

func (s *CollectorAccounts) Update(ctx context.Context, actor, id uuid.UUID, name, email string, active bool) (*domain.User, error) {
	values, err := collectorValues(name, email, active)
	if err != nil {
		return nil, err
	}
	return s.repo.UpdateCollector(ctx, actor, id, values)
}

func (s *CollectorAccounts) Reset(ctx context.Context, actor, id uuid.UUID) (*domain.User, string, error) {
	password, hash, err := newCollectorPassword()
	if err != nil {
		return nil, "", err
	}
	user, err := s.repo.ResetCollectorPassword(ctx, actor, id, hash)
	if err != nil {
		return nil, "", err
	}
	return user, password, nil
}

func collectorValues(name, email string, active bool) (domain.CollectorAccountUpdate, error) {
	name = strings.TrimSpace(name)
	size := utf8.RuneCountInString(name)
	if size < 2 || size > 255 || strings.ContainsFunc(name, unicode.IsControl) {
		return domain.CollectorAccountUpdate{}, fmt.Errorf("%w: nombre inválido", domain.ErrValidation)
	}
	email = strings.ToLower(strings.TrimSpace(email))
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email || len(email) > 255 || strings.ContainsFunc(email, unicode.IsSpace) {
		return domain.CollectorAccountUpdate{}, fmt.Errorf("%w: correo electrónico inválido", domain.ErrValidation)
	}
	return domain.CollectorAccountUpdate{Name: name, Email: email, Active: active}, nil
}

func newCollectorPassword() (string, string, error) {
	var random [24]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", "", err
	}
	password := base64.RawURLEncoding.EncodeToString(random[:])
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", "", err
	}
	return password, string(hash), nil
}
