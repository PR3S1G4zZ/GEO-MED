import { useEffect, useState } from 'react';
import { collectorAccounts, type CollectorActivityItem } from '../../services/collectorAccounts';

const pageButton = 'min-h-11 rounded-lg border border-border-strong px-3 text-sm font-medium text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';
const stamp = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

const ACTIONS: Record<string, { label: string; tone: string }> = {
  CREACION_SINCRONIZACION: { label: 'Creó la ficha', tone: 'bg-status-synced' },
  ACTUALIZACION_FICHA: { label: 'Editó la ficha', tone: 'bg-brand-blue' },
  ACTUALIZACION_ADMIN: { label: 'Editó la ficha', tone: 'bg-brand-blue' },
  DESACTIVACION_ADMIN: { label: 'Desactivó la ficha', tone: 'bg-status-error' },
  REORDEN_FOTOGRAFIAS: { label: 'Reordenó las fotos', tone: 'bg-brand-purple' },
  ELIMINACION_FOTOGRAFIA: { label: 'Eliminó una foto', tone: 'bg-status-error' },
};

function describe(action: string) {
  return ACTIONS[action] ?? { label: action.charAt(0) + action.slice(1).toLowerCase().replaceAll('_', ' '), tone: 'bg-ink-muted' };
}

export function AdminCollectorActivity({ token, collectorId, onInspect }: {
  token: string;
  collectorId: string;
  onInspect?: (id: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<{ items: CollectorActivityItem[]; hasMore: boolean; offset: number } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setError('');
    void collectorAccounts.activity(token, collectorId, offset, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setPage({ items: result.items, hasMore: result.has_more, offset }); },
      (err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'No se pudo cargar la actividad.'); },
    );
    return () => controller.abort();
  }, [token, collectorId, offset, reload]);

  const current = page?.offset === offset ? page : null;

  return (
    <section aria-labelledby="collector-activity" className="space-y-3">
      <h3 id="collector-activity" className="font-display text-base font-bold">Actividad reciente</h3>
      {error ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface p-3">
          <p role="alert" className="text-sm text-status-error">{error}</p>
          <button type="button" className={pageButton} onClick={() => setReload((n) => n + 1)}>Reintentar actividad</button>
        </div>
      ) : !current ? (
        <p role="status" className="animate-pulse text-sm text-ink-secondary">Cargando actividad…</p>
      ) : current.items.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-surface p-4 text-sm text-ink-secondary">Esta cuenta aún no registra acciones.</p>
      ) : (
        <>
          <ol className="relative space-y-0 rounded-xl border border-border-subtle bg-surface p-4 shadow-panel">
            {current.items.map((entry, i) => {
              const { label, tone } = describe(entry.accion);
              const date = Date.parse(entry.creado_en);
              return (
                <li key={entry.id} className="geo-section-enter relative flex gap-3 pb-4 last:pb-0" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                  <span aria-hidden="true" className="relative flex flex-col items-center">
                    <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-surface ${tone}`} />
                    {i < current.items.length - 1 && <span className="absolute top-4 h-[calc(100%_-_0.25rem)] w-px bg-border-subtle" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-primary">{label}</p>
                    <p className="break-words text-sm text-ink-secondary">
                      {onInspect
                        ? <button type="button" className="rounded text-left font-medium text-accent underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Inspeccionar ${entry.nombre}`} onClick={() => onInspect(entry.establecimiento_id)}>{entry.nombre}</button>
                        : entry.nombre}
                      <span className="font-mono text-xs"> · {entry.codigo}</span>
                    </p>
                    {Number.isFinite(date) && <p className="text-xs text-ink-muted">{stamp.format(date)}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
          {(offset > 0 || current.hasMore) && (
            <nav aria-label="Páginas de actividad" className="flex gap-2">
              <button type="button" className={pageButton} disabled={offset === 0} onClick={() => setOffset((n) => Math.max(0, n - 20))}>Anterior</button>
              <button type="button" className={pageButton} disabled={!current.hasMore} onClick={() => setOffset((n) => n + 20)}>Siguiente</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
