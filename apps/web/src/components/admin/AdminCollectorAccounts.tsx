import { useEffect, useState, type FormEvent } from 'react';
import { collectorAccounts, type CollectorAccount } from '../../services/collectorAccounts';

const button = 'min-h-11 rounded-full border border-border-strong px-4 py-2 text-sm font-semibold disabled:opacity-50';
const primary = 'min-h-11 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3';
const pageSize = 30;

interface AdminCollectorAccountsProps {
  token: string;
  selectedCollectorId?: string | null;
  onClearSelection?: () => void;
  onNavigationLock?: (locked: boolean) => void;
}

export function AdminCollectorAccounts({ token, selectedCollectorId, onClearSelection, onNavigationLock }: AdminCollectorAccountsProps) {
  const [items, setItems] = useState<CollectorAccount[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<CollectorAccount | 'new' | null>(null);
  const [confirm, setConfirm] = useState<{ action: 'reset' | 'deactivate' | 'activate'; account: CollectorAccount } | null>(null);
  const [credential, setCredential] = useState<{ name: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    const query = selectedCollectorId
      ? collectorAccounts.find(token, selectedCollectorId, controller.signal).then((selected) => ({
          items: selected ? [selected] : [], has_more: false,
        }))
      : collectorAccounts.list(token, offset, controller.signal);
    void query.then(
      (result) => {
        if (!controller.signal.aborted) {
          setItems(result.items); setHasMore(result.has_more); setLoading(false);
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el equipo.');
          setLoading(false);
        }
      }
    );
    return () => controller.abort();
  }, [token, offset, reload, selectedCollectorId]);

  useEffect(() => {
    onNavigationLock?.(busy || Boolean(credential));
    return () => onNavigationLock?.(false);
  }, [busy, credential, onNavigationLock]);

  function prepare(next: CollectorAccount | 'new' | null) {
    setCredential(null); setError(''); setNotice(''); setConfirm(null); setEditing(next);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try {
      await action();
      setReload((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
    } finally {
      setBusy(false);
    }
  }

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || busy) return;
    const form = new FormData(event.currentTarget);
    const values = { nombre: String(form.get('nombre') || ''), email: String(form.get('email') || '') };
    void run(async () => {
      if (editing === 'new') {
        const created = await collectorAccounts.create(token, values);
        setCredential({ name: created.user.nombre, password: created.initial_password });
      } else {
        await collectorAccounts.update(token, editing.id, { ...values, activo: editing.activo });
        setNotice('Datos actualizados.');
      }
      setEditing(null);
    });
  }

  function applyConfirmation() {
    if (!confirm || busy) return;
    const { account, action } = confirm;
    void run(async () => {
      if (action === 'reset') {
        const reset = await collectorAccounts.reset(token, account.id);
        setCredential({ name: reset.user.nombre, password: reset.initial_password });
      } else {
        await collectorAccounts.update(token, account.id, {
          nombre: account.nombre, email: account.email, activo: action === 'activate',
        });
        setNotice(action === 'activate' ? 'Cuenta activada.' : 'Cuenta desactivada. Sus registros se conservan.');
      }
      setConfirm(null);
    });
  }

  return (
    <section aria-labelledby="collector-accounts-heading" className="max-w-4xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="collector-accounts-heading" className="font-display text-xl font-bold">Equipo de recolección</h2>
          <p className="mt-1 text-sm text-ink-secondary">Gestiona el acceso de recolectores sin alterar sus fichas.</p>
        </div>
        <button type="button" className={primary} disabled={busy || Boolean(credential)} onClick={() => prepare('new')}>Agregar recolector</button>
      </header>

      {selectedCollectorId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface p-3">
          <p className="text-sm text-ink-secondary">Cuenta vinculada a la ficha.</p>
          <button type="button" className={button} disabled={busy || Boolean(credential)} onClick={() => { prepare(null); setOffset(0); onClearSelection?.(); }}>
            Ver todos los usuarios
          </button>
        </div>
      )}

      {credential && (
        <section aria-label="Contraseña nueva" className="space-y-2 rounded-xl border border-border-strong bg-surface p-4">
          <h3 className="font-semibold">Contraseña de {credential.name}</h3>
          <p className="text-sm text-ink-secondary">No volverá a mostrarse. Entrégala en privado por un canal autorizado.</p>
          <code className="block select-all break-all rounded-lg bg-muted p-2 text-sm">{credential.password}</code>
          <button type="button" className={button} onClick={() => setCredential(null)}>Ocultar contraseña</button>
        </section>
      )}

      {editing && (
        <form key={editing === 'new' ? 'new' : editing.id} onSubmit={onSave} className="grid gap-3 rounded-xl border border-border-subtle bg-surface p-4 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">{editing === 'new' ? 'Nuevo recolector' : 'Editar recolector'}</h3>
          <label className="text-sm font-medium">Nombre
            <input className={field} name="nombre" defaultValue={editing === 'new' ? '' : editing.nombre} required minLength={2} maxLength={255} autoComplete="off" />
          </label>
          <label className="text-sm font-medium">Correo electrónico
            <input className={field} name="email" type="email" defaultValue={editing === 'new' ? '' : editing.email} required maxLength={255} autoComplete="off" />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" className={primary} disabled={busy}>{editing === 'new' ? 'Crear recolector' : 'Guardar cambios'}</button>
            <button type="button" className={button} disabled={busy} onClick={() => prepare(null)}>Cancelar</button>
          </div>
        </form>
      )}

      {confirm && (
        <section aria-label="Confirmar cambio de acceso" className="space-y-2 rounded-xl border border-border-strong bg-surface p-4">
          <h3 className="font-semibold">
            {confirm.action === 'reset' ? 'Restablecer acceso' : confirm.action === 'activate' ? 'Activar cuenta' : 'Desactivar cuenta'}: {confirm.account.nombre}
          </h3>
          <p className="text-sm text-ink-secondary">
            {confirm.action === 'reset' ? 'Se generará una contraseña nueva y se cerrarán las sesiones anteriores.'
              : confirm.action === 'deactivate' ? 'Se cerrará su acceso. Sus fichas y autoría se conservan.'
              : 'La persona podrá volver a iniciar sesión con su contraseña vigente.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={busy} onClick={applyConfirmation}>Confirmar</button>
            <button type="button" className={button} disabled={busy} onClick={() => prepare(null)}>Cancelar</button>
          </div>
        </section>
      )}

      {error && <p role="alert" className="text-sm font-semibold text-status-error">{error}</p>}
      {notice && <p role="status" className="text-sm font-semibold">{notice}</p>}
      {loading && <p role="status" className="text-sm">Cargando recolectores…</p>}
      {loadError && <div className="flex items-center gap-2">
        <p role="alert" className="text-sm text-status-error">{loadError}</p>
        <button type="button" className={button} onClick={() => setReload((n) => n + 1)}>Reintentar</button>
      </div>}
      {!loading && !loadError && (
        <section aria-label="Cuentas de recolectores" className="space-y-3">
          {items.length === 0 ? <p className="text-sm text-ink-secondary">{selectedCollectorId ? 'Esta cuenta ya no está disponible.' : 'No hay recolectores en esta página.'}</p> :
            <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-surface">
              {items.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold">{account.nombre}</h3>
                    <p className="break-all text-sm text-ink-secondary">{account.email}</p>
                    <p className="text-xs text-ink-secondary">{account.activo ? 'Activa' : 'Desactivada'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} disabled={busy || Boolean(credential)} onClick={() => prepare(account)}>Editar</button>
                    {account.activo && <button type="button" className={button} disabled={busy || Boolean(credential)} onClick={() => { prepare(null); setConfirm({ action: 'reset', account }); }}>Restablecer acceso</button>}
                    <button type="button" className={button} disabled={busy || Boolean(credential)} onClick={() => { prepare(null); setConfirm({ action: account.activo ? 'deactivate' : 'activate', account }); }}>{account.activo ? 'Desactivar' : 'Activar'}</button>
                  </div>
                </li>
              ))}
            </ul>}
          {!selectedCollectorId && (offset > 0 || hasMore) && <nav aria-label="Páginas de recolectores" className="flex gap-2">
            <button type="button" className={button} disabled={offset === 0 || busy} onClick={() => setOffset((n) => n - pageSize)}>Anterior</button>
            <button type="button" className={button} disabled={!hasMore || busy} onClick={() => setOffset((n) => n + pageSize)}>Siguiente</button>
          </nav>}
        </section>
      )}
    </section>
  );
}
