import { CollectorRecords } from './CollectorRecords';
import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Download,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { LocalEstablishmentRecord } from '../../db/localDb';
import { requestPersistentStorageInfo } from '../../db/localDb';
import { SyncBadge } from '../common/SyncBadge';
import { usePwaInstall } from '../../hooks/usePwaInstall';

interface SyncQueueDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  records: LocalEstablishmentRecord[];
  canManage?: (record: LocalEstablishmentRecord) => boolean;
  collectorAccess?: { userId: string; token: string };
  isOnline: boolean;
  isSyncing: boolean;
  isAuthenticated: boolean;
  onSyncAll: () => Promise<void>;
  onRetryOne: (id: string) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onResumeDraft?: (id: string) => void;
  onPromoteDraft?: (id: string) => Promise<void>;
  onOpenLogin: () => void;
}

export function SyncQueueDrawer({
  open,
  onOpenChange,
  records,
  canManage = () => true,
  collectorAccess,
  isOnline,
  isSyncing,
  isAuthenticated,
  onSyncAll,
  onRetryOne,
  onDeleteDraft,
  onResumeDraft,
  onOpenLogin,
}: SyncQueueDrawerProps) {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePwaInstall();
  const [storageInfo, setStorageInfo] = useState<{
    supported: boolean;
    persisted: boolean;
    usageMB: number | null;
    quotaMB: number | null;
  } | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    void requestPersistentStorageInfo().then((info) => {
      if (!cancelled) setStorageInfo(info);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const [recordFilter, setRecordFilter] = useState<'all' | 'draft' | 'pending'>('all');
  const [remoteIds, setRemoteIds] = useState<Set<string>>(() => new Set());
  const deviceRecords = collectorAccess && isOnline && recordFilter === 'all'
    ? records.filter((row) => row.sync_state !== 'synced' || !remoteIds.has(row.id.toLowerCase()))
    : records;
  const visibleRecords = deviceRecords.filter((record) =>
    recordFilter === 'all' ||
    (recordFilter === 'draft' ? record.sync_state === 'draft' : ['pending', 'failed', 'syncing'].includes(record.sync_state))
  );
  const pendingOrFailed = records.filter(
    (r) => r.sync_state === 'pending' || r.sync_state === 'failed' || r.sync_state === 'syncing'
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1500] bg-ink-primary/40" />
        <Dialog.Content className="geo-drawer-right-enter fixed inset-y-0 right-0 z-[1520] flex w-full max-w-md flex-col border-l border-border-subtle bg-surface shadow-float">
          <div
            className="flex items-center justify-between gap-2 border-b border-border-subtle bg-surface px-5 py-4"
            style={{ paddingTop: 'max(16px, var(--safe-top))' }}
          >
            <div>
              <Dialog.Title className="font-display text-xl font-bold tracking-tight text-ink-primary">
                Mis registros
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[13px] text-ink-secondary">
                {collectorAccess ? 'Fichas sincronizadas y registros de este dispositivo.' : 'Registros guardados en este dispositivo.'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar cola de sincronización"
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-secondary hover:bg-surface/80 hover:text-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div
            className="flex-1 space-y-4 overflow-y-auto p-4"
            style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}
          >
            {/* Sync Action & Auth Guard */}
            <div className="space-y-3 border-b border-border-subtle pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink-primary">
                  {pendingOrFailed.length} por sincronizar
                </span>
                <button
                  type="button"
                  disabled={!isOnline || isSyncing || pendingOrFailed.length === 0 || !isAuthenticated}
                  onClick={() => void onSyncAll()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 geo-press rounded-full bg-accent px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
                </button>
              </div>

              {!isAuthenticated && pendingOrFailed.length > 0 && (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-status-pending/30 bg-status-pending-bg p-2.5 text-xs text-status-pending">
                  <span className="flex items-start gap-1.5">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    Inicia sesión institucional para enviar tus registros pendientes al servidor.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenLogin();
                    }}
                    className="shrink-0 rounded-md bg-surface px-2.5 py-1 font-semibold text-ink-primary shadow-sm"
                  >
                    Ingresar
                  </button>
                </div>
              )}

              {!isOnline && (
                <p className="text-xs text-ink-secondary">
                  Sin conexión actualmente. Los formularios y fotografías siguen guardados de forma segura en este dispositivo y se podrán sincronizar al volver a abrir la aplicación con conexión y sesión activa.
                </p>
              )}
            </div>

            <div role="group" aria-label="Filtrar mis registros" className="flex flex-wrap gap-2 border-b border-border-subtle">
              {([['all', 'Todos'], ['draft', 'Borradores'], ['pending', 'Por sincronizar']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={recordFilter === value}
                  className="min-h-11 border-b-2 border-transparent px-2 text-sm aria-pressed:border-accent aria-pressed:font-semibold aria-pressed:text-accent"
                  onClick={() => setRecordFilter(value)}>{label}</button>
              ))}
            </div>
            {open && collectorAccess && recordFilter === 'all' && (
              isOnline
                ? <CollectorRecords key={collectorAccess.userId} token={collectorAccess.token} onRowsChange={setRemoteIds} />
                : <p className="text-xs text-ink-secondary">Conéctate para consultar tus fichas sincronizadas en otros dispositivos.</p>
            )}
            {/* Records List */}
            {deviceRecords.length === 0 ? (
              <div className="py-3">
                <p className="text-sm font-semibold text-ink-primary">
                  No hay registros en este dispositivo
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Cuando captures un establecimiento con o sin señal, aparecerá aquí con su estado de envío.
                </p>
              </div>
            ) : visibleRecords.length === 0 ? (
              <p className="py-3 text-sm text-ink-secondary">No hay registros con este estado.</p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {visibleRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="space-y-2 py-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="break-words text-sm font-semibold text-ink-primary">
                          {rec.nombre}
                        </h3>
                        <p className="text-xs text-ink-secondary">
                          {rec.comuna_nombre}
                          {rec.barrio_nombre ? ` · ${rec.barrio_nombre}` : ''}
                        </p>
                      </div>
                      <SyncBadge state={rec.sync_state} />
                    </div>

                    {rec.sync_error && (
                      <p className="rounded-lg bg-status-error-bg px-2.5 py-1.5 text-xs font-semibold text-status-error">
                        {rec.sync_error}
                      </p>
                    )}

                    {!canManage(rec) && (
                      <p className="text-xs text-ink-secondary">
                        Capturada por {rec.capturado_por_nombre || 'otra cuenta'}. Inicia sesión con esa cuenta para enviarla; sigue guardada en este dispositivo.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {rec.sync_state === 'failed' && isAuthenticated && canManage(rec) && (
                        <button
                          type="button"
                          disabled={!isOnline || isSyncing}
                          onClick={() => void onRetryOne(rec.id)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border-strong px-3.5 text-xs font-semibold text-ink-primary hover:bg-muted disabled:opacity-50 sm:min-h-[36px]"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                          <span>Reintentar</span>
                        </button>
                      )}
                      {rec.sync_state === 'draft' && onResumeDraft && (
                        <button
                          type="button"
                          onClick={() => onResumeDraft(rec.id)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-accent hover:bg-accent-soft sm:min-h-[36px]"
                        >
                          <span>Retomar borrador</span>
                        </button>
                      )}
                      {rec.sync_state === 'draft' && (
                        <button
                          type="button"
                          onClick={() => void onDeleteDraft(rec.id)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-status-error/30 bg-status-error-bg px-3.5 text-xs font-semibold text-status-error sm:min-h-[36px]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Descartar borrador</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* PWA Install & Storage Persistence Status */}
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs text-ink-secondary">
              <div className="flex items-center gap-1.5 font-semibold text-ink-primary">
                <HardDrive className="h-4 w-4 text-accent" />
                <span>Almacenamiento y PWA</span>
              </div>
              {storageInfo?.supported && (
                <p>
                  Almacenamiento persistente:{' '}
                  <strong className="text-ink-primary">
                    {storageInfo.persisted ? 'Concedido' : 'Estándar del navegador'}
                  </strong>
                  {storageInfo.usageMB !== null && storageInfo.quotaMB !== null
                    ? ` · ${storageInfo.usageMB} MB usados de ${storageInfo.quotaMB} MB`
                    : ''}
                </p>
              )}
              <p className="leading-relaxed">
                En iOS Safari, si no instalas la aplicación en pantalla de inicio, el sistema puede depurar datos locales tras 7 días de inactividad. Sincroniza apenas tengas señal.
              </p>

              {!isInstalled && canPromptInstall && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-4 font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40"
                >
                  <Download className="h-3.5 w-3.5 text-brand-blue" />
                  <span>Instalar aplicación en este dispositivo</span>
                </button>
              )}
              {!isInstalled && isIOS && !canPromptInstall && (
                <p className="rounded-lg bg-surface p-2 text-ink-primary">
                  Para instalar en iPhone/iPad: pulsa <strong>Compartir</strong> y luego{' '}
                  <strong>Agregar a pantalla de inicio</strong>.
                </p>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
