import { AlertCircle, CheckCircle2, Clock, RefreshCw, WifiOff, FileEdit } from 'lucide-react';
import type { SyncState } from '../../types/establishment';

const STATE_CONFIG: Record<
  SyncState,
  { label: string; classes: string; icon: typeof CheckCircle2 }
> = {
  synced: {
    label: 'Sincronizado',
    classes: 'bg-status-synced-bg text-status-synced border-status-synced/20',
    icon: CheckCircle2,
  },
  pending: {
    label: 'Pendiente',
    classes: 'bg-status-pending-bg text-status-pending border-status-pending/20',
    icon: Clock,
  },
  syncing: {
    label: 'Sincronizando',
    classes: 'bg-status-syncing-bg text-status-syncing border-status-syncing/20',
    icon: RefreshCw,
  },
  failed: {
    label: 'Error de envío',
    classes: 'bg-status-error-bg text-status-error border-status-error/20',
    icon: AlertCircle,
  },
  draft: {
    label: 'Borrador local',
    classes: 'bg-status-offline-bg text-status-offline border-status-offline/20',
    icon: FileEdit,
  },
};

export function SyncBadge({ state, compact = false }: { state: SyncState; compact?: boolean }) {
  const cfg = STATE_CONFIG[state];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${cfg.classes}`}
    >
      <Icon className={`h-3 w-3 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`} />
      {!compact && <span>{cfg.label}</span>}
    </span>
  );
}

export function ConnectivityPill({
  isOnline,
  pendingCount,
  isSyncing,
  onClick,
}: {
  isOnline: boolean;
  pendingCount: number;
  isSyncing?: boolean;
  onClick?: () => void;
}) {
  const label = !isOnline
    ? pendingCount > 0
      ? `Sin conexión · ${pendingCount} pend.`
      : 'Sin conexión'
    : isSyncing
      ? 'Sincronizando...'
      : pendingCount > 0
        ? `En línea · ${pendingCount} pend.`
        : 'En línea';

  const tone = !isOnline
    ? 'bg-status-offline-bg text-status-offline border-border-strong'
    : isSyncing
      ? 'bg-status-syncing-bg text-status-syncing border-status-syncing/25'
      : pendingCount > 0
        ? 'bg-status-pending-bg text-status-pending border-status-pending/25'
        : 'bg-status-synced-bg text-status-synced border-status-synced/25';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition hover:opacity-90 ${tone}`}
      title="Abrir estado de sincronización local"
    >
      {!isOnline ? (
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
      ) : isSyncing ? (
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
      ) : (
        <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}
