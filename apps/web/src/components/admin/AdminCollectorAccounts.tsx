import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { collectorAccounts, type CollectorAccount } from '../../services/collectorAccounts';
import { AdminCollectorSavedPoints } from './AdminCollectorSavedPoints';
import { AdminCollectorActivity } from './AdminCollectorActivity';

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const button = `geo-press min-h-11 rounded-lg border border-border-strong px-3 py-2 text-sm font-semibold disabled:opacity-50 ${focus}`;
const primary = `geo-press min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${focus}`;
const field = `mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-base ${focus}`;
const pageSize = 30;

type AccessAction = 'reset' | 'deactivate' | 'activate';
type AccountAction =
  | { kind: 'create' }
  | { kind: 'edit'; account: CollectorAccount }
  | { kind: 'confirm'; action: AccessAction; account: CollectorAccount }
  | { kind: 'credential'; name: string; password: string };

interface AdminCollectorAccountsProps {
  token: string;
  selectedCollectorId?: string | null;
  onSelectCollector?: (id: string) => void;
  onClearSelection?: () => void;
  onNavigationLock?: (locked: boolean) => void;
  onInspectEstablishment?: (id: string) => void;
}

function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('');
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-brand-cta font-display font-bold text-white shadow-panel ${large ? 'size-14 text-lg' : 'size-11 text-sm'}`}>{initials || '?'}</span>;
}

function AccountState({ active }: { active: boolean }) {
  return <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${active ? 'bg-status-synced-bg text-status-synced' : 'bg-muted text-ink-secondary'}`}>
    {active ? 'Activa' : 'Desactivada'}
  </span>;
}

const accessTitles: Record<AccessAction, string> = {
  reset: 'Restablecer acceso',
  deactivate: 'Desactivar cuenta',
  activate: 'Activar cuenta',
};

export function AdminCollectorAccounts({
  token, selectedCollectorId, onSelectCollector, onClearSelection, onNavigationLock, onInspectEstablishment,
}: AdminCollectorAccountsProps) {
  const [localCollectorId, setLocalCollectorId] = useState<string | null>(null);
  const selection = selectedCollectorId === undefined ? localCollectorId : selectedCollectorId;
  const [listing, setListing] = useState<{ items: CollectorAccount[]; hasMore: boolean; selection: string | null; offset: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<AccountAction | null>(null);
  const [busy, setBusy] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const focusAfterTransition = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    const query = selection
      ? collectorAccounts.find(token, selection, controller.signal).then((selected) => ({
          items: selected ? [selected] : [], has_more: false,
        }))
      : collectorAccounts.list(token, offset, controller.signal);
    void query.then(
      (result) => {
        if (!controller.signal.aborted) setListing({ items: result.items, hasMore: result.has_more, selection, offset });
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setListing(null);
          setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el equipo.');
        }
      },
    );
    return () => controller.abort();
  }, [token, offset, reload, selection]);

  const locked = busy || action?.kind === 'credential';
  useEffect(() => {
    onNavigationLock?.(locked);
    return () => onNavigationLock?.(false);
  }, [locked, onNavigationLock]);

  useEffect(() => {
    if (action?.kind === 'confirm' || action?.kind === 'credential') focusAfterTransition.current?.focus();
  }, [action?.kind]);

  const visible = listing && listing.offset === offset && listing.selection === selection ? listing : null;
  const selectedAccount = selection ? visible?.items.find((item) => item.id === selection) : null;
  const activeOnPage = visible?.items.filter((item) => item.activo).length ?? 0;

  function openDialog(next: AccountAction, trigger: HTMLButtonElement) {
    opener.current = trigger;
    setError(''); setNotice(''); setAction(next);
  }

  function chooseCollector(id: string) {
    setNotice(''); setLoadError('');
    setLocalCollectorId(id);
    onSelectCollector?.(id);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }

  function clearCollector() {
    setNotice(''); setLoadError('');
    setLocalCollectorId(null);
    onClearSelection?.();
    heading.current?.focus({ preventScroll: true });
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await operation();
      setReload((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
    } finally {
      setBusy(false);
    }
  }

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action?.kind !== 'create' && action?.kind !== 'edit') return;
    const form = new FormData(event.currentTarget);
    const values = { nombre: String(form.get('nombre') || ''), email: String(form.get('email') || '') };
    void run(async () => {
      if (action.kind === 'create') {
        const created = await collectorAccounts.create(token, values);
        setAction({ kind: 'credential', name: created.user.nombre, password: created.initial_password });
      } else {
        await collectorAccounts.update(token, action.account.id, { ...values, activo: action.account.activo });
        setNotice('Datos actualizados.');
        setAction(null);
      }
    });
  }

  function applyConfirmation() {
    if (action?.kind !== 'confirm') return;
    const { account, action: change } = action;
    void run(async () => {
      if (change === 'reset') {
        const reset = await collectorAccounts.reset(token, account.id);
        setAction({ kind: 'credential', name: reset.user.nombre, password: reset.initial_password });
      } else {
        await collectorAccounts.update(token, account.id, {
          nombre: account.nombre, email: account.email, activo: change === 'activate',
        });
        setNotice(change === 'activate' ? 'Cuenta activada.' : 'Cuenta desactivada. Sus registros se conservan.');
        setAction(null);
      }
    });
  }

  const editing = action?.kind === 'edit' ? action.account : undefined;
  const dialogTitle = action?.kind === 'create' ? 'Nuevo recolector'
    : action?.kind === 'edit' ? 'Gestionar recolector'
      : action?.kind === 'confirm' ? `${accessTitles[action.action]}: ${action.account.nombre}`
        : action?.kind === 'credential' ? `Contraseña de ${action.name}` : '';
  const dialogText = action?.kind === 'edit' ? editing?.nombre
    : action?.kind === 'create' ? 'Crea el acceso de una persona del equipo de recolección.'
      : action?.kind === 'credential' ? 'No volverá a mostrarse. Entrégala en privado por un canal autorizado.'
        : action?.kind === 'confirm' && action.action === 'reset' ? 'Se generará una contraseña nueva y se cerrarán las sesiones anteriores.'
          : action?.kind === 'confirm' && action.action === 'deactivate' ? 'Se cerrará su acceso. Sus fichas y autoría se conservan.'
            : 'La persona podrá volver a iniciar sesión con su contraseña vigente.';

  return (
    <section aria-labelledby="collector-accounts-heading" className="w-full space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="collector-accounts-heading" tabIndex={-1} ref={heading} className="font-display text-xl font-bold">Equipo de recolección</h2>
          <p className="mt-1 text-sm text-ink-secondary">Consulta las fichas por autor y gestiona sus accesos.</p>
        </div>
        {selection ? (
          <button type="button" className={button} disabled={locked} onClick={clearCollector}>Ver todos los usuarios</button>
        ) : (
          <button type="button" className={primary} disabled={locked} onClick={(e) => openDialog({ kind: 'create' }, e.currentTarget)}>Agregar recolector</button>
        )}
      </header>

      {notice && <p role="status" className="text-sm font-semibold text-status-synced">{notice}</p>}
      {loadError ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface p-3">
          <p role="alert" className="text-sm text-status-error">{loadError}</p>
          <button type="button" className={button} onClick={() => setReload((n) => n + 1)}>Reintentar usuarios</button>
        </div>
      ) : !visible ? (
        <p role="status" className="text-sm text-ink-secondary">Cargando recolectores…</p>
      ) : selection ? (
        selectedAccount ? (
          <>
            <div className="geo-section-enter overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-panel">
              <div className="h-1.5 bg-brand-bar" />
              <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
                <Avatar name={selectedAccount.nombre} large />
                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-display text-lg font-bold">{selectedAccount.nombre}</h3>
                  <p className="break-all text-sm text-ink-secondary">{selectedAccount.email}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-accent-soft px-2 py-1 text-xs font-semibold text-accent">Recolector</span>
                    <AccountState active={selectedAccount.activo} />
                  </div>
                </div>
                <button type="button" className={button} disabled={locked} aria-label={`Gestionar a ${selectedAccount.nombre}`} onClick={(e) => openDialog({ kind: 'edit', account: selectedAccount }, e.currentTarget)}>Gestionar</button>
              </div>
            </div>
            <AdminCollectorSavedPoints key={selectedAccount.id} token={token} collectorId={selectedAccount.id} onInspect={onInspectEstablishment} />
            <AdminCollectorActivity key={`activity-${selectedAccount.id}`} token={token} collectorId={selectedAccount.id} onInspect={onInspectEstablishment} />
          </>
        ) : <p className="text-sm text-ink-secondary">Esta cuenta ya no está disponible.</p>
      ) : (
        <section aria-label="Cuentas de recolectores" className="space-y-3">
          {visible.items.length === 0 ? <p className="text-sm text-ink-secondary">No hay recolectores en esta página.</p> : (
            <>
              <p className="text-xs font-medium text-ink-secondary">
                {visible.items.length} {visible.items.length === 1 ? 'cuenta' : 'cuentas'} en esta página · {activeOnPage} {activeOnPage === 1 ? 'activa' : 'activas'}
              </p>
              <ul className="grid gap-3 sm:grid-cols-2">
                {visible.items.map((account, i) => (
                  <li key={account.id} style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }} className="geo-section-enter geo-panel-hover flex flex-wrap items-center gap-3 rounded-xl border border-border-subtle bg-surface p-3 shadow-panel sm:p-4">
                    <Avatar name={account.nombre} />
                    <button type="button" className={`min-h-11 min-w-0 flex-1 rounded text-left disabled:opacity-50 ${focus}`}
                      aria-label={`Ver fichas de ${account.nombre}`} disabled={locked} onClick={() => chooseCollector(account.id)}>
                      <span className="block break-words font-semibold text-accent underline-offset-2 hover:underline">{account.nombre}</span>
                      <span className="block break-all text-sm text-ink-secondary">{account.email}</span>
                    </button>
                    <AccountState active={account.activo} />
                    <button type="button" className={button} disabled={locked} aria-label={`Gestionar a ${account.nombre}`} onClick={(e) => openDialog({ kind: 'edit', account }, e.currentTarget)}>Gestionar</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {(offset > 0 || visible.hasMore) && <nav aria-label="Páginas de recolectores" className="flex gap-2">
            <button type="button" className={button} disabled={offset === 0 || locked} onClick={() => setOffset((n) => n - pageSize)}>Anterior</button>
            <button type="button" className={button} disabled={!visible.hasMore || locked} onClick={() => setOffset((n) => n + pageSize)}>Siguiente</button>
          </nav>}
        </section>
      )}

      <Dialog.Root open={Boolean(action)} onOpenChange={(open) => { if (!open && !locked) { setError(''); setAction(null); } }}>
        <Dialog.Portal>
          <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1600] bg-ink-primary/45" />
          <Dialog.Content
            onInteractOutside={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => { if (locked) event.preventDefault(); }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const target = opener.current?.isConnected ? opener.current : heading.current;
              target?.focus({ preventScroll: true });
            }}
            className="geo-dialog-enter fixed inset-x-0 bottom-0 z-[1601] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-surface px-4 pt-5 text-ink-primary shadow-float sm:inset-0 sm:m-auto sm:h-fit sm:w-[calc(100%_-_2rem)] sm:max-w-lg sm:rounded-2xl sm:px-6"
            style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}>
            <Dialog.Title className="font-display text-lg font-bold">{dialogTitle}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-ink-secondary">{dialogText}</Dialog.Description>
            {error && <p role="alert" className="mt-3 rounded-lg bg-status-error-bg p-3 text-sm text-status-error">{error}</p>}

            {(action?.kind === 'create' || action?.kind === 'edit') && (
              <form key={editing?.id || 'create'} onSubmit={onSave} className="mt-4 grid gap-3">
                <label className="text-sm font-medium">Nombre
                  <input className={field} name="nombre" defaultValue={editing?.nombre || ''} required minLength={2} maxLength={255} autoComplete="off" disabled={busy} />
                </label>
                <label className="text-sm font-medium">Correo electrónico
                  <input className={field} name="email" type="email" defaultValue={editing?.email || ''} required maxLength={255} autoComplete="off" disabled={busy} />
                </label>
                {editing && (
                  <div className="space-y-2 border-t border-border-subtle pt-3">
                    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">Estado del acceso</p><AccountState active={editing.activo} /></div>
                    <div className="flex flex-wrap gap-2">
                      {editing.activo && <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setAction({ kind: 'confirm', action: 'reset', account: editing }); }}>Restablecer acceso</button>}
                      <button type="button" className={editing.activo ? `${button} !border-status-error/40 !text-status-error hover:!bg-status-error-bg` : button} disabled={busy} onClick={() => { setError(''); setAction({ kind: 'confirm', action: editing.activo ? 'deactivate' : 'activate', account: editing }); }}>{editing.activo ? 'Desactivar cuenta' : 'Activar cuenta'}</button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Dialog.Close asChild><button type="button" className={button} disabled={busy}>Cancelar</button></Dialog.Close>
                  <button type="submit" className={primary} disabled={busy}>{editing ? 'Guardar cambios' : 'Crear recolector'}</button>
                </div>
              </form>
            )}
            {action?.kind === 'confirm' && (
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" ref={focusAfterTransition} className={button} disabled={busy} onClick={() => { setError(''); setAction({ kind: 'edit', account: action.account }); }}>Volver</button>
                <button type="button" className={primary} disabled={busy} onClick={applyConfirmation}>Confirmar</button>
              </div>
            )}
            {action?.kind === 'credential' && (
              <div className="mt-4 space-y-3">
                <code className="block select-all break-all rounded-lg bg-muted p-3 text-sm">{action.password}</code>
                <button type="button" ref={focusAfterTransition} className={primary} onClick={() => setAction(null)}>Ocultar contraseña</button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
