package http

import (
	"testing"
	"time"
)

func TestLoginGuardSlidingWindow(t *testing.T) {
	g := NewLoginGuard()
	clock := time.Date(2026, 12, 17, 10, 0, 0, 0, time.UTC)
	g.now = func() time.Time { return clock }

	for i := 0; i < loginMaxPerEmail; i++ {
		if _, blocked := g.Blocked("1.1.1.1", "Ana@Example.com"); blocked {
			t.Fatalf("bloqueada antes de tiempo en el intento %d", i)
		}
		g.Fail("1.1.1.1", "Ana@Example.com")
		clock = clock.Add(time.Minute)
	}
	wait, blocked := g.Blocked("2.2.2.2", " ana@example.com ")
	if !blocked || wait <= 0 || wait > loginWindow {
		t.Fatalf("la cuenta debía quedar bloqueada sin importar mayúsculas ni IP: wait=%v blocked=%v", wait, blocked)
	}
	if _, blocked := g.Blocked("2.2.2.2", "otra@example.com"); blocked {
		t.Fatal("otra cuenta desde otra IP no debe bloquearse")
	}

	clock = clock.Add(loginWindow)
	if _, blocked := g.Blocked("1.1.1.1", "ana@example.com"); blocked {
		t.Fatal("el bloqueo debía liberarse al vencer la ventana")
	}
}

func TestLoginGuardSucceedClearsAccountButNotIP(t *testing.T) {
	g := NewLoginGuard()
	for i := 0; i < loginMaxPerEmail-1; i++ {
		g.Fail("1.1.1.1", "ana@example.com")
	}
	g.Succeed("ana@example.com")
	g.Fail("1.1.1.1", "ana@example.com")
	if _, blocked := g.Blocked("9.9.9.9", "ana@example.com"); blocked {
		t.Fatal("un acceso válido debía reiniciar el contador de la cuenta")
	}
	if len(g.byIP["1.1.1.1"]) != loginMaxPerEmail {
		t.Fatal("el contador de la IP no debe reiniciarse con un acceso válido")
	}
}

func TestLoginGuardBlocksNoisyIP(t *testing.T) {
	g := NewLoginGuard()
	for i := 0; i < loginMaxPerIP; i++ {
		g.Fail("3.3.3.3", "cuenta"+string(rune('a'+i%26))+string(rune('a'+i/26))+"@example.com")
	}
	if _, blocked := g.Blocked("3.3.3.3", "nueva@example.com"); !blocked {
		t.Fatal("una IP con muchos fallos debía bloquearse aunque pruebe cuentas distintas")
	}
}
