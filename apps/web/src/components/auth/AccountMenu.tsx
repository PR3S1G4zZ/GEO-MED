import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Clock, KeyRound, LogIn, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

const ROLE_LABEL: Record<string, string> = {
  administrador: 'Administrador',
  recolector: 'Recolector',
};

const itemClass =
  'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-ink-primary hover:bg-muted';

export function AccountMenu() {
  const authSession = useAppStore((s) => s.authSession);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const setPasswordModalOpen = useAppStore((s) => s.setPasswordModalOpen);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const logout = useAppStore((s) => s.logout);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!authSession) {
    return (
      <button
        type="button"
        onClick={() => setLoginModalOpen(true)}
        className="geo-press inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-primary hover:bg-muted"
      >
        <LogIn className="h-4 w-4 text-accent" aria-hidden="true" />
        <span>Acceso</span>
      </button>
    );
  }

  const { user } = authSession;
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="geo-press inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-muted/60 px-3 text-sm font-semibold text-ink-primary hover:bg-muted"
      >
        <UserRound className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <span className="max-w-24 truncate lg:max-w-44">{user.nombre}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Cuenta"
          className="absolute right-0 top-full z-[1200] mt-2 w-64 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-float"
        >
          <div className="border-b border-border-subtle px-3 pb-2 pt-1.5">
            <p className="truncate text-sm font-semibold text-ink-primary">{user.nombre}</p>
            <p className="truncate text-xs text-ink-secondary">{ROLE_LABEL[user.rol] ?? user.rol}</p>
          </div>
          <div className="pt-1.5">
            {user.rol === 'administrador' && (
              <button type="button" role="menuitem" className={itemClass} onClick={run(() => setViewMode('admin'))}>
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Panel de administración</span>
              </button>
            )}
            <button type="button" role="menuitem" className={itemClass} onClick={run(() => setSyncDrawerOpen(true))}>
              <Clock className="h-4 w-4 text-brand-blue" aria-hidden="true" />
              <span>Mis registros</span>
            </button>
            <button type="button" role="menuitem" className={itemClass} onClick={run(() => setPasswordModalOpen(true))}>
              <KeyRound className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              <span>Cambiar contraseña</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className={`${itemClass} text-status-error`}
              onClick={run(logout)}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
