package application

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

type AuthClaims struct {
	UserID         uuid.UUID `json:"uid"`
	Email          string    `json:"email"`
	Nombre         string    `json:"nombre"`
	Rol            string    `json:"rol"`
	SessionVersion int64     `json:"sv,omitempty"`
	jwt.RegisteredClaims
}

// ErrWrongPassword indica que la contraseña actual enviada no coincide.
var ErrWrongPassword = errors.New("la contraseña actual no es correcta")

// dummyHash iguala el tiempo de respuesta cuando el correo no existe, para que
// la diferencia de tiempo no revele qué cuentas hay.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("sin-cuenta"), bcrypt.DefaultCost)

type AuthService struct {
	users             domain.UserRepository
	jwtSecret         []byte
	fileSigningSecret []byte
	ttl               time.Duration
}

func NewAuthService(users domain.UserRepository, jwtSecret, fileSigningSecret string, ttlHours int) *AuthService {
	if ttlHours <= 0 {
		ttlHours = 12
	}
	return &AuthService{
		users:             users,
		jwtSecret:         []byte(jwtSecret),
		fileSigningSecret: []byte(fileSigningSecret),
		ttl:               time.Duration(ttlHours) * time.Hour,
	}
}

func (s *AuthService) Login(ctx context.Context, email, password string) (string, *domain.User, error) {
	u, err := s.users.FindByEmail(ctx, domain.NormalizeText(email))
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(password))
			return "", nil, domain.ErrUnauthorized
		}
		return "", nil, err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(password)); err != nil || !u.Activo {
		return "", nil, domain.ErrUnauthorized
	}
	signed, err := s.issueToken(u)
	if err != nil {
		return "", nil, err
	}
	return signed, u, nil
}

func (s *AuthService) issueToken(u *domain.User) (string, error) {
	now := time.Now().UTC()
	claims := AuthClaims{
		UserID:         u.ID,
		Email:          u.Email,
		Nombre:         u.Nombre,
		Rol:            u.Rol,
		SessionVersion: u.SessionVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   u.ID.String(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(s.ttl)),
		},
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.jwtSecret)
}

// ValidatePassword exige entre 12 y 72 bytes (límite de bcrypt) y algo más que espacios.
func ValidatePassword(password string) error {
	if len(password) < 12 || len(password) > 72 || strings.TrimSpace(password) == "" {
		return fmt.Errorf("%w: la contraseña nueva debe tener entre 12 y 72 caracteres", domain.ErrValidation)
	}
	return nil
}

// ChangePassword cambia la clave del propio usuario. Subir la versión de sesión
// invalida los demás dispositivos; se devuelve un token nuevo para este.
func (s *AuthService) ChangePassword(ctx context.Context, id uuid.UUID, current, next string) (string, *domain.User, error) {
	changer, ok := s.users.(domain.PasswordChanger)
	if !ok {
		return "", nil, fmt.Errorf("el repositorio no permite cambiar contraseñas")
	}
	u, err := s.users.FindByID(ctx, id)
	if err != nil {
		return "", nil, domain.ErrUnauthorized
	}
	if bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(current)) != nil || !u.Activo {
		return "", nil, ErrWrongPassword
	}
	if err := ValidatePassword(next); err != nil {
		return "", nil, err
	}
	if next == current {
		return "", nil, fmt.Errorf("%w: la contraseña nueva debe ser distinta de la actual", domain.ErrValidation)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(next), bcrypt.DefaultCost)
	if err != nil {
		return "", nil, err
	}
	if err := changer.ChangeOwnPassword(ctx, id, string(hash)); err != nil {
		return "", nil, err
	}
	updated, err := s.users.FindByID(ctx, id)
	if err != nil {
		return "", nil, err
	}
	signed, err := s.issueToken(updated)
	if err != nil {
		return "", nil, err
	}
	return signed, updated, nil
}

func (s *AuthService) VerifyToken(tokenStr string) (*AuthClaims, error) {
	tok, err := jwt.ParseWithClaims(tokenStr, &AuthClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("algoritmo de firma inesperado")
		}
		return s.jwtSecret, nil
	})
	if err != nil {
		return nil, domain.ErrUnauthorized
	}
	claims, ok := tok.Claims.(*AuthClaims)
	if !ok || !tok.Valid {
		return nil, domain.ErrUnauthorized
	}
	return claims, nil
}

// VerifyActiveToken rejects sessions revoked by deactivation or reset. Profile
// claims are refreshed from the same account read, not trusted from an old JWT.
func (s *AuthService) VerifyActiveToken(ctx context.Context, tokenStr string) (*AuthClaims, error) {
	claims, err := s.VerifyToken(tokenStr)
	if err != nil {
		return nil, err
	}
	user, err := s.users.FindByID(ctx, claims.UserID)
	if errors.Is(err, domain.ErrNotFound) {
		return nil, domain.ErrUnauthorized
	}
	if err != nil {
		// Falla de la base u otra infraestructura: no es una sesión inválida.
		return nil, fmt.Errorf("verificar sesión: %w", err)
	}
	if !user.Activo || user.SessionVersion != claims.SessionVersion || user.Rol != claims.Rol {
		return nil, domain.ErrUnauthorized
	}
	claims.Email, claims.Nombre = user.Email, user.Nombre
	return claims, nil
}

// SignPrivateFileURL creates an expiring HMAC-SHA256 signature for private evidence (e.g. signatures).
func (s *AuthService) SignPrivateFileURL(archivoID uuid.UUID, ttl time.Duration) string {
	exp := time.Now().UTC().Add(ttl).Unix()
	sig := s.computeFileSig(archivoID, exp)
	return fmt.Sprintf("/api/v1/files/private/%s?exp=%d&sig=%s", archivoID.String(), exp, sig)
}

func (s *AuthService) VerifyPrivateFileSignature(archivoID uuid.UUID, expStr, sigHex string) bool {
	expUnix, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil || time.Now().UTC().Unix() > expUnix {
		return false
	}
	expected := s.computeFileSig(archivoID, expUnix)
	return hmac.Equal([]byte(expected), []byte(sigHex))
}

func (s *AuthService) computeFileSig(archivoID uuid.UUID, exp int64) string {
	mac := hmac.New(sha256.New, s.fileSigningSecret)
	mac.Write([]byte(fmt.Sprintf("%s:%d", archivoID.String(), exp)))
	return hex.EncodeToString(mac.Sum(nil))
}
