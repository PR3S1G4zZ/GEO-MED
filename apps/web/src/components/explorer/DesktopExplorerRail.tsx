import { ChevronLeft, ChevronRight, Map as MapIcon, RotateCcw, Search, X } from 'lucide-react';
import type { PublicEstablishment } from '../../types/establishment';
import { useAppStore } from '../../store/useAppStore';
import { ConnectivityPill } from '../common/SyncBadge';
import { TerritoryFilters } from './TerritoryFilters';
import { EstablishmentListItem } from './EstablishmentListItem';
import { EstablishmentDetailPanel } from './EstablishmentDetailPanel';

interface DesktopExplorerRailProps {
  establishments: PublicEstablishment[];
  isLoading: boolean;
  errorMessage: string | null;
  isSyncing: boolean;
  onRetry: () => void;
}

export function DesktopExplorerRail({
  establishments,
  isLoading,
  errorMessage,
  isSyncing,
  onRetry,
}: DesktopExplorerRailProps) {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const selectedId = useAppStore((s) => s.selectedId);
  const selectEstablishment = useAppStore((s) => s.selectEstablishment);
  const setHoveredId = useAppStore((s) => s.setHoveredId);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const comunaFilter = useAppStore((s) => s.comunaFilter);
  const setComunaFilter = useAppStore((s) => s.setComunaFilter);
  const barrioFilter = useAppStore((s) => s.barrioFilter);
  const setBarrioFilter = useAppStore((s) => s.setBarrioFilter);
  const clearFilters = useAppStore((s) => s.clearFilters);
  const isOnline = useAppStore((s) => s.isOnline);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);

  const selectedEstablishment = establishments.find((e) => e.id === selectedId) ?? null;
  const hasFilters = Boolean(searchQuery || comunaFilter || barrioFilter);

  if (!sidebarOpen) {
    return (
      <div className="pointer-events-none fixed left-4 top-4 z-[950] hidden max-w-[calc(100vw-380px)] items-center gap-1.5 rounded-full border border-border-subtle/80 bg-surface/95 p-1 shadow-float backdrop-blur-sm md:flex">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="pointer-events-auto inline-flex geo-press min-h-[40px] items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold text-ink-primary hover:bg-accent-soft hover:text-accent"
        >
          <ChevronRight className="h-4 w-4 text-brand-blue" />
          <span>Explorar ({establishments.length})</span>
        </button>
        <div className="pointer-events-auto pr-1">
          <ConnectivityPill
            isOnline={isOnline}
            isSyncing={isSyncing}
            onClick={() => setSyncDrawerOpen(true)}
          />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Panel de exploración cartográfica"
      className="relative z-[950] flex h-full w-[288px] lg:w-[360px] xl:w-[380px] shrink-0 flex-col border-r border-border-subtle bg-surface"
    >
      {/* Franja superior corporativa (sin escudos ni marcas oficiales) */}

      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-border-subtle bg-surface px-4 py-3.5 lg:px-5 lg:py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm">
            <MapIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-semibold leading-tight tracking-tight text-ink-primary lg:text-lg">
              <span className="font-bold text-accent">Geo</span>
              <span className="font-semibold text-ink-primary">Establecimientos</span>
            </h1>
            <p className="truncate text-xs text-ink-secondary">Medellín y Santa Elena</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Ocultar panel lateral"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition hover:bg-surface/80 hover:text-accent"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      </div>

      {/* Connectivity Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-canvas px-4 py-1">
        <ConnectivityPill
          isOnline={isOnline}
          isSyncing={isSyncing}
          onClick={() => setSyncDrawerOpen(true)}
        />
        <button type="button" onClick={() => setSyncDrawerOpen(true)}
          className="min-h-11 shrink-0 px-1 text-xs font-semibold text-accent hover:underline">
          Mis registros
        </button>
        <span className="text-right text-xs text-ink-secondary tabular-nums">
          {establishments.length} {establishments.length === 1 ? 'establecimiento' : 'establecimientos'}
        </span>
      </div>

      {selectedEstablishment ? (
        <div className="min-h-0 flex-1">
          <EstablishmentDetailPanel
            establishment={selectedEstablishment}
            onClose={() => selectEstablishment(null)}
            onOpenAdminAction={() => setViewMode('admin')}
          />
        </div>
      ) : (
        <>
          {/* Search & Territorial Filters */}
          <div className="space-y-3 border-b border-border-subtle p-4 lg:p-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-blue" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nombre o código"
                aria-label="Buscar establecimiento por nombre o código"
                className="min-h-[42px] w-full rounded-full border border-border-strong bg-canvas/60 pl-10 pr-9 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-blue focus:bg-surface"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-muted hover:text-ink-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <TerritoryFilters
              comunaCodigo={comunaFilter}
              barrioCodigo={barrioFilter}
              onComunaChange={setComunaFilter}
              onBarrioChange={setBarrioFilter}
            />

            {hasFilters && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Limpiar filtros activos
                </button>
              </div>
            )}
          </div>

          {/* Synchronized Scrollable List */}
          <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto px-3">
            {isLoading && (
              <div className="space-y-2" aria-label="Cargando establecimientos">
                {[1, 2, 3, 4].map((k) => (
                  <div
                    key={k}
                    className="flex items-center gap-3 p-2.5"
                  >
                    <div className="h-14 w-14 rounded-lg bg-muted" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-16 rounded bg-muted" />
                      <div className="h-4 w-3/4 rounded bg-muted" />
                      <div className="h-3 w-1/2 rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!isLoading && errorMessage && (
              <div className="rounded-xl border border-status-error/30 bg-status-error-bg p-4 text-sm text-status-error">
                <p className="font-semibold">Error al consultar registros</p>
                <p className="mt-1 text-xs">{errorMessage}</p>
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reintentar</span>
                </button>
              </div>
            )}

            {!isLoading && !errorMessage && establishments.length === 0 && (
              <div className="px-2 py-5">
                <p className="text-sm font-semibold text-ink-primary">
                  Sin establecimientos en esta vista
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Ajusta la búsqueda, cambia el filtro territorial o registra un nuevo establecimiento en esta zona.
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-3 inline-flex min-h-[36px] items-center rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-muted"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}

            {!isLoading &&
              !errorMessage &&
              establishments.map((est) => (
                <EstablishmentListItem
                  key={est.id}
                  establishment={est}
                  isSelected={est.id === selectedId}
                  onSelect={() =>
                    selectEstablishment(est.id, {
                      lat: est.latitud,
                      lng: est.longitud,
                      zoom: 16,
                    })
                  }
                  onHover={(hovered) => setHoveredId(hovered ? est.id : null)}
                />
              ))}
          </div>
        </>
      )}
    </aside>
  );
}
