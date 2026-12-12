import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { LogIn, X } from 'lucide-react';
import { apiClient, ApiError } from '../../services/apiClient';
import { useAppStore } from '../../store/useAppStore';

interface AuthLoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AuthLoginDialog({ open, onOpenChange }: AuthLoginDialogProps) {
  const setAuthSession = useAppStore((s) => s.setAuthSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.login(email.trim(), password);
      setAuthSession({ token: res.token, user: res.user });
      onOpenChange(false);
      setPassword('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo conectar con el servidor de autenticación.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1550] bg-ink-primary/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[1560] max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-surface p-5 shadow-float">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <Dialog.Title className="text-xl font-semibold tracking-tight text-ink-primary">
                Acceso institucional
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm leading-snug text-ink-secondary">
                Ingresa con tu cuenta institucional para enviar registros y acceder a las funciones de tu rol.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar diálogo de inicio de sesión"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Correo electrónico institucional
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@entidad.local"
                className="min-h-[44px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-ink-primary md:text-sm"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Contraseña
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-ink-primary md:text-sm"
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
              className="flex min-h-[44px] w-full items-center justify-center gap-2 geo-press rounded-md bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              <span>{loading ? 'Verificando...' : 'Ingresar'}</span>
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
