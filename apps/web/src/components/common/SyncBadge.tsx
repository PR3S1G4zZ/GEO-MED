import { AlertCircle, CheckCircle2, Clock, RefreshCw, WifiOff, FileEdit } from 'lucide-react';
import type { SyncState } from '../../types/establishment';

const STATE_CONFIG: Record<
  SyncState,
  { label: string; classes: string; icon: typeof CheckCircle2 }
> = {
  synced: {
    label: 'Sincronizado',
    classes: 'text-ink-secondary',
    icon: CheckCircle2,
  },
  pending: {
    label: 'Pendiente de envío',
    classes: 'text-status-pending',
    icon: Clock,
  },
  syncing: {
    label: 'Sincronizando',
    classes: 'text-status-syncing',
    icon: RefreshCw,
  },
  failed: {
    label: 'Error de envío',
    classes: 'text-status-error',
    icon: AlertCircle,
  },
  draft: {
    label: 'Borrador local',
    classes: 'text-status-offline',
    icon: FileEdit,
  },
};

export function SyncBadge({ state, compact = false }: { state: SyncState; compact?: boolean }) {
  const cfg = STATE_CONFIG[state];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${cfg.classes}`}
      title={compact ? cfg.label : undefined}
    >
      <Icon aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`} />
      <span className={compact ? 'sr-only' : undefined}>{cfg.label}</span>
    </span>
  );
}

export function ConnectivityPill({
  isOnline,
  pendingCount = 0,
  isSyncing,
  onClick,
}: {
  isOnline: boolean;
  pendingCount?: number;
  isSyncing?: boolean;
  onClick?: () => void;
}) {
  const label = !isOnline ? 'Sin conexión' : isSyncing ? 'Enviando' : 'En línea';

  return (
    <button
      type="button"
      onClick={onClick}
      className="geo-press inline-flex min-h-[36px] shrink-0 flex-wrap items-center justify-end gap-x-1.5 rounded-md px-2 text-xs font-semibold text-ink-secondary hover:bg-muted"
      title="Abrir estado de sincronización local"
    >
      {!isOnline ? (
        <WifiOff aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      ) : isSyncing ? (
        <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin text-status-syncing" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-status-synced" aria-hidden="true" />
      )}
      <span>{label}</span>
      {pendingCount > 0 && (
        <span className="text-status-pending tabular-nums">
          <span aria-hidden="true">· </span>
          {pendingCount} por enviar
        </span>
      )}
    </button>
  );
}
