import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, X } from 'lucide-react';
import { apiClient, ApiError } from '../../services/apiClient';
import { useAppStore } from '../../store/useAppStore';

const inputClass =
  'min-h-[44px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-ink-primary md:text-sm';

export function ChangePasswordDialog() {
  const open = useAppStore((s) => s.passwordModalOpen);
  const setOpen = useAppStore((s) => s.setPasswordModalOpen);
  const authSession = useAppStore((s) => s.authSession);
  const setAuthSession = useAppStore((s) => s.setAuthSession);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const reset = () => {
    setActual('');
    setNueva('');
    setConfirmar('');
    setError(null);
    setDone(false);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!authSession?.token) return;
    const requestToken = authSession.token;
    if (nueva !== confirmar) {
      setError('La confirmación no coincide con la contraseña nueva.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.changePassword(requestToken, actual, nueva);
      // Si la sesión cambió mientras esperábamos (cerró sesión o entró otra
      // cuenta), no revivimos la sesión anterior ni pisamos la nueva.
      if (useAppStore.getState().authSession?.token !== requestToken) return;
      setAuthSession({ token: res.token, user: res.user });
      setActual('');
      setNueva('');
      setConfirmar('');
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog.Root open={open && Boolean(authSession)} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1550] bg-ink-primary/45" />
        <Dialog.Content className="geo-dialog-enter fixed left-1/2 top-1/2 z-[1560] max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-surface shadow-float">
          <div className="h-1 w-full bg-brand-accent" aria-hidden="true" />
          <div className="p-5">
            <div className="section-underline flex items-start justify-between gap-2 pb-3">
              <div>
                <Dialog.Title className="font-display text-xl font-bold tracking-tight text-ink-primary">
                  Cambiar contraseña
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm leading-snug text-ink-secondary">
                  Al cambiarla se cierra tu sesión en los demás dispositivos.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar cambio de contraseña"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-accent-soft hover:text-accent"
                >
                  <X className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>

            {done ? (
              <div className="mt-4 space-y-4">
                <p role="status" className="rounded-lg bg-status-synced-bg px-3 py-2 text-sm font-semibold text-status-synced">
                  Contraseña actualizada.
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenChange(false)}
                  className="geo-press min-h-[46px] w-full rounded-full bg-brand-cta px-4 text-sm font-semibold text-white"
                >
                  Listo
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="pwd-actual" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Contraseña actual
                  </label>
                  <input
                    id="pwd-actual"
                    type="password"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                    value={actual}
                    onChange={(e) => setActual(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="pwd-nueva" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Contraseña nueva
                  </label>
                  <input
                    id="pwd-nueva"
                    type="password"
                    required
                    minLength={12}
                    maxLength={72}
                    autoComplete="new-password"
                    value={nueva}
                    onChange={(e) => setNueva(e.target.value)}
                    aria-describedby="pwd-ayuda"
                    className={inputClass}
                  />
                  <p id="pwd-ayuda" className="mt-1 text-xs text-ink-secondary">
                    Entre 12 y 72 caracteres.
                  </p>
                </div>
                <div>
                  <label htmlFor="pwd-confirmar" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Repite la contraseña nueva
                  </label>
                  <input
                    id="pwd-confirmar"
                    type="password"
                    required
                    maxLength={72}
                    autoComplete="new-password"
                    value={confirmar}
                    onChange={(e) => setConfirmar(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {error && (
                  <p role="alert" className="rounded-lg bg-status-error-bg px-3 py-2 text-xs font-semibold text-status-error">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="geo-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand-cta px-4 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{loading ? 'Guardando...' : 'Cambiar contraseña'}</span>
                </button>
              </form>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
