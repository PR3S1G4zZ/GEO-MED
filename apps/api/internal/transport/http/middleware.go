package http

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

type contextKey string

const authContextKey contextKey = "auth_claims"

func ClaimsFromContext(ctx context.Context) *application.AuthClaims {
	v, _ := ctx.Value(authContextKey).(*application.AuthClaims)
	return v
}

func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "geolocation=(self), camera=(self)")
		next.ServeHTTP(w, r)
	})
}

// writeSessionError responde 401 solo cuando la sesión es inválida o fue
// revocada. Una falla al consultar la cuenta (por ejemplo, la base caída)
// responde 503 para que el cliente reintente en vez de cerrar la sesión.
func writeSessionError(w http.ResponseWriter, err error, invalidMessage string) {
	if errors.Is(err, domain.ErrUnauthorized) {
		writeError(w, http.StatusUnauthorized, "INVALID_TOKEN", invalidMessage)
		return
	}
	writeError(w, http.StatusServiceUnavailable, "SESSION_CHECK_UNAVAILABLE", "No se pudo verificar la sesión; intenta de nuevo")
}

func RequireAuth(auth *application.AuthService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			header := r.Header.Get("Authorization")
			if !strings.HasPrefix(header, "Bearer ") {
				writeError(w, http.StatusUnauthorized, "TOKEN_REQUIRED", "Autenticación requerida")
				return
			}
			tokenStr := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
			claims, err := auth.VerifyActiveToken(r.Context(), tokenStr)
			if err != nil {
				writeSessionError(w, err, "Sesión inválida o expirada")
				return
			}
			ctx := context.WithValue(r.Context(), authContextKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRole(allowedRoles ...string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedRoles))
	for _, role := range allowedRoles {
		allowed[role] = struct{}{}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims := ClaimsFromContext(r.Context())
			if claims == nil {
				writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autenticación requerida")
				return
			}
			if _, ok := allowed[claims.Rol]; !ok {
				writeError(w, http.StatusForbidden, "FORBIDDEN", "No tienes permisos para acceder a este recurso")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

type bucket struct {
	tokens    float64
	lastCheck time.Time
}

// RateLimiter provides lightweight per-IP token bucket protection.
type RateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*bucket
	rate    float64
	burst   float64
}

func NewRateLimiter(requestsPerSecond, burst float64) *RateLimiter {
	return &RateLimiter{
		buckets: make(map[string]*bucket),
		rate:    requestsPerSecond,
		burst:   burst,
	}
}

func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			ip = r.RemoteAddr
		}
		now := time.Now()

		rl.mu.Lock()
		b, ok := rl.buckets[ip]
		if !ok {
			b = &bucket{tokens: rl.burst, lastCheck: now}
			rl.buckets[ip] = b
		}
		elapsed := now.Sub(b.lastCheck).Seconds()
		b.tokens = minFloat(rl.burst, b.tokens+elapsed*rl.rate)
		b.lastCheck = now
		if b.tokens < 1.0 {
			rl.mu.Unlock()
			writeError(w, http.StatusTooManyRequests, "RATE_LIMITED", "Demasiadas solicitudes; intenta nuevamente en unos segundos")
			return
		}
		b.tokens -= 1.0
		if len(rl.buckets) > 4096 {
			for k, v := range rl.buckets {
				if now.Sub(v.lastCheck) > 5*time.Minute {
					delete(rl.buckets, k)
				}
			}
		}
		rl.mu.Unlock()

		next.ServeHTTP(w, r)
	})
}

func minFloat(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}
