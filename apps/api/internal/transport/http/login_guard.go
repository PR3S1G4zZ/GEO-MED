package http

import (
	"strings"
	"sync"
	"time"
)

const (
	loginWindow      = 15 * time.Minute
	loginMaxPerEmail = 5
	loginMaxPerIP    = 30
	loginMaxKeys     = 20000
)

// LoginGuard bloquea intentos fallidos repetidos por cuenta y por IP en una
// ventana deslizante. Vive en memoria: se reinicia con el proceso y no se
// comparte entre réplicas.
type LoginGuard struct {
	mu       sync.Mutex
	now      func() time.Time
	byEmail  map[string][]time.Time
	byIP     map[string][]time.Time
	window   time.Duration
	maxEmail int
	maxIP    int
}

func NewLoginGuard() *LoginGuard {
	return &LoginGuard{
		now:      time.Now,
		byEmail:  map[string][]time.Time{},
		byIP:     map[string][]time.Time{},
		window:   loginWindow,
		maxEmail: loginMaxPerEmail,
		maxIP:    loginMaxPerIP,
	}
}

func loginEmailKey(email string) string {
	key := strings.ToLower(strings.TrimSpace(email))
	if len(key) > 254 {
		key = key[:254]
	}
	return key
}

// Blocked informa si la cuenta o la IP agotaron sus intentos y cuánto falta
// para que se libere el más antiguo.
func (g *LoginGuard) Blocked(ip, email string) (time.Duration, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := g.now()
	wait := g.wait(g.byEmail, loginEmailKey(email), g.maxEmail, now)
	if w := g.wait(g.byIP, ip, g.maxIP, now); w > wait {
		wait = w
	}
	return wait, wait > 0
}

func (g *LoginGuard) wait(m map[string][]time.Time, key string, max int, now time.Time) time.Duration {
	hits := g.prune(m, key, now)
	if len(hits) < max {
		return 0
	}
	return hits[len(hits)-max].Add(g.window).Sub(now)
}

func (g *LoginGuard) prune(m map[string][]time.Time, key string, now time.Time) []time.Time {
	hits := m[key]
	cut := 0
	for cut < len(hits) && now.Sub(hits[cut]) >= g.window {
		cut++
	}
	if cut > 0 {
		hits = hits[cut:]
		if len(hits) == 0 {
			delete(m, key)
		} else {
			m[key] = hits
		}
	}
	return hits
}

// Fail registra un intento fallido.
func (g *LoginGuard) Fail(ip, email string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := g.now()
	if len(g.byEmail)+len(g.byIP) > loginMaxKeys {
		for key := range g.byEmail {
			g.prune(g.byEmail, key, now)
		}
		for key := range g.byIP {
			g.prune(g.byIP, key, now)
		}
	}
	emailKey := loginEmailKey(email)
	g.byEmail[emailKey] = append(g.prune(g.byEmail, emailKey, now), now)
	g.byIP[ip] = append(g.prune(g.byIP, ip, now), now)
}

// Succeed libera el contador de la cuenta tras un acceso válido. El de la IP
// se conserva para que un atacante no lo reinicie entrando con su propia cuenta.
func (g *LoginGuard) Succeed(email string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.byEmail, loginEmailKey(email))
}
