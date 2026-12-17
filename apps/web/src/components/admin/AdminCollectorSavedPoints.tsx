import { useEffect, useState } from 'react';
import { collectorAccounts, type CollectorSavedPoints } from '../../services/collectorAccounts';

const PAGE_SIZE = 25;
const pageButton = 'min-h-11 rounded-lg border border-border-strong px-3 text-sm font-medium text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';
const capturedDate = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' });

export function AdminCollectorSavedPoints({ token, collectorId, onInspect }: {
  token: string;
  collectorId: string;
  onInspect?: (id: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<(CollectorSavedPoints & { offset: number }) | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setError('');
    void collectorAccounts.savedPoints(token, collectorId, offset, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (offset > 0 && result.total <= offset) {
          setOffset(Math.max(0, Math.floor((result.total - 1) / PAGE_SIZE) * PAGE_SIZE));
          return;
        }
        setPage({ ...result, offset });
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'No se pudieron cargar las fichas.');
      },
    );
    return () => controller.abort();
  }, [token, collectorId, offset, reload]);

  const currentPage = page?.offset === offset ? page : null;

  return (
    <section aria-labelledby="collector-saved-points" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="collector-saved-points" className="font-display text-base font-bold">Fichas del recolector</h3>
        {currentPage && <p className="text-sm text-ink-secondary">{currentPage.total} {currentPage.total === 1 ? 'ficha guardada' : 'fichas guardadas'}</p>}
      </div>
      {error ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface p-3">
          <p role="alert" className="text-sm text-status-error">{error}</p>
          <button type="button" className={pageButton} onClick={() => setReload((n) => n + 1)}>Reintentar fichas</button>
        </div>
      ) : !currentPage ? (
        <p role="status" className="text-sm text-ink-secondary">Cargando fichas guardadas…</p>
      ) : currentPage.items.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-4 text-sm text-ink-secondary">Esta cuenta aún no tiene fichas guardadas.</p>
      ) : (
        <>
          <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-surface">
            {currentPage.items.map((point) => {
              const date = Date.parse(point.fecha_captura);
              const isActive = point.estado === 'activo';
              return (
                <li key={point.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold text-ink-primary">{point.nombre}</p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {point.codigo}{Number.isFinite(date) ? ` · ${capturedDate.format(date)}` : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${isActive ? 'bg-status-synced-bg text-status-synced' : 'bg-muted text-ink-secondary'}`}>
                    {isActive ? 'Activo' : 'Inactivo'}
                  </span>
                  {onInspect && <button type="button" className={pageButton} aria-label={`Inspeccionar ${point.nombre}`} onClick={() => onInspect(point.id)}>Inspeccionar</button>}
                </li>
              );
            })}
          </ul>
          {(offset > 0 || offset + PAGE_SIZE < currentPage.total) && (
            <nav aria-label="Páginas de fichas" className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
              <button type="button" className={pageButton} aria-label="Página anterior de fichas" disabled={offset === 0} onClick={() => setOffset((n) => Math.max(0, n - PAGE_SIZE))}>Anterior</button>
              <span>Página {Math.floor(offset / PAGE_SIZE) + 1} de {Math.ceil(currentPage.total / PAGE_SIZE)}</span>
              <button type="button" className={pageButton} aria-label="Siguiente página de fichas" disabled={offset + PAGE_SIZE >= currentPage.total} onClick={() => setOffset((n) => n + PAGE_SIZE)}>Siguiente</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
