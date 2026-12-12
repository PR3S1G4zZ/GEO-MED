import * as Dialog from '@radix-ui/react-dialog';
import {
  Clock,
  Menu,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { PublicEstablishment } from '../../types/establishment';
import { useAppStore } from '../../store/useAppStore';
import { TerritoryFilters } from './TerritoryFilters';
import { EstablishmentListItem } from './EstablishmentListItem';
import { EstablishmentDetailPanel } from './EstablishmentDetailPanel';
import { MobileBottomSheet } from './MobileBottomSheet';
import { ConnectivityPill } from '../common/SyncBadge';

interface MobileExplorerOverlayProps {
  establishments: PublicEstablishment[];
  pendingCount: number;
  isSyncing: boolean;
}

export function MobileExplorerOverlay({
  establishments,
  pendingCount,
  isSyncing,
}: MobileExplorerOverlayProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const selectedId = useAppStore((s) => s.selectedId);
  const selectEstablishment = useAppStore((s) => s.selectEstablishment);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const comunaFilter = useAppStore((s) => s.comunaFilter);
  const setComunaFilter = useAppStore((s) => s.setComunaFilter);
  const barrioFilter = useAppStore((s) => s.barrioFilter);
  const setBarrioFilter = useAppStore((s) => s.setBarrioFilter);
  const clearFilters = useAppStore((s) => s.clearFilters);
  const mobileSheetSnap = useAppStore((s) => s.mobileSheetSnap);
  const setMobileSheetSnap = useAppStore((s) => s.setMobileSheetSnap);
  const isOnline = useAppStore((s) => s.isOnline);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const authSession = useAppStore((s) => s.authSession);

  const selectedEstablishment = establishments.find((e) => e.id === selectedId) ?? null;
  const activeFilterCount = (comunaFilter ? 1 : 0) + (barrioFilter ? 1 : 0);

  return (
    <>
      {/* Top Floating Search & Controls Bar (iOS Safe-Area Compatible) */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[1050] px-2.5 pt-3 sm:px-3 md:hidden"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg bg-surface p-1 shadow-float">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menú principal"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-primary hover:bg-muted"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Nombre o código..."
              aria-label="Buscar establecimiento"
              className="h-10 w-full rounded-lg bg-muted/70 pl-7 pr-6 text-base text-ink-primary placeholder:text-ink-muted"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Borrar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label="Filtrar por comuna o barrio"
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
              activeFilterCount > 0 ? 'bg-accent-soft text-accent' : 'text-ink-primary hover:bg-muted'
            }`}
          >
            <SlidersHorizontal className="h-5 w-5" />
            {activeFilterCount > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Status Row */}
        <div className="pointer-events-auto mt-1 flex items-center justify-between gap-1 rounded-md bg-surface pl-2.5 pr-1 shadow-float">
          <h1 className="min-w-0 text-[15px] font-semibold leading-tight tracking-tight text-ink-primary">
            GeoEstablecimientos
          </h1>
          <ConnectivityPill
            isOnline={isOnline}
            pendingCount={pendingCount}
            isSyncing={isSyncing}
            onClick={() => setSyncDrawerOpen(true)}
          />
        </div>
      </div>

      {/* Bottom Sheet */}
      <MobileBottomSheet
        snap={mobileSheetSnap}
        onSnapChange={setMobileSheetSnap}
        hasSelection={Boolean(selectedEstablishment)}
        title={
          selectedEstablishment
            ? mobileSheetSnap === 'peek' ? selectedEstablishment.nombre : 'Ficha del establecimiento'
            : `${establishments.length} ${establishments.length === 1 ? 'establecimiento' : 'establecimientos'}`
        }
      >
        {selectedEstablishment ? (
          <EstablishmentDetailPanel
            establishment={selectedEstablishment}
            onClose={() => {
              selectEstablishment(null);
              setMobileSheetSnap('peek');
            }}
            onCenterMap={() => setMobileSheetSnap('peek')}
            onOpenAdminAction={() => setViewMode('admin')}
          />
        ) : mobileSheetSnap === 'peek' ? (
          <div className="flex gap-2.5 overflow-x-auto px-3 py-2">
            {establishments.slice(0, 6).map((est) => (
              <button
                key={est.id}
                type="button"
                onClick={() => {
                  selectEstablishment(est.id, {
                    lat: est.latitud,
                    lng: est.longitud,
                    zoom: 16,
                  });
                  setMobileSheetSnap('half');
                }}
                className="flex w-52 shrink-0 items-center gap-2.5 geo-press rounded-md bg-canvas p-2 text-left"
              >
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {est.miniatura_url ? (
                    <img src={est.miniatura_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                      <Store aria-hidden="true" className="h-4 w-4" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-primary">
                    {est.nombre}
                  </span>
                  <span className="block truncate text-xs text-ink-secondary">
                    {est.barrio_nombre || est.comuna_nombre}
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-border-subtle px-3">
            {establishments.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface p-4 text-center text-sm text-ink-secondary">
                Sin establecimientos con estos filtros.
              </div>
            ) : (
              establishments.map((est) => (
                <EstablishmentListItem
                  key={est.id}
                  establishment={est}
                  isSelected={est.id === selectedId}
                  compact
                  onSelect={() => {
                    selectEstablishment(est.id, {
                      lat: est.latitud,
                      lng: est.longitud,
                      zoom: 16,
                    });
                    setMobileSheetSnap('half');
                  }}
                />
              ))
            )}
          </div>
        )}
      </MobileBottomSheet>

      {/* Mobile Territory Filter Modal */}
      <Dialog.Root open={filterOpen} onOpenChange={setFilterOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[1500] bg-ink-primary/40" />
          <Dialog.Content className="fixed inset-x-3 top-1/2 z-[1510] max-h-[calc(100dvh-24px)] -translate-y-1/2 overflow-y-auto rounded-2xl border border-border-subtle bg-surface p-4 shadow-float">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-xl font-semibold tracking-tight text-ink-primary">
                Filtrar por territorio
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar filtros"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-muted"
                >
                  <X className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>
            <TerritoryFilters
              comunaCodigo={comunaFilter}
              barrioCodigo={barrioFilter}
              onComunaChange={setComunaFilter}
              onBarrioChange={setBarrioFilter}
              compact
            />
            <div className="mt-4 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  clearFilters();
                  setFilterOpen(false);
                }}
                className="min-h-[44px] rounded-xl border border-border-strong px-4 text-sm font-semibold text-ink-primary"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl bg-accent px-4 text-sm font-semibold text-white"
              >
                Aplicar ({establishments.length})
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Mobile Navigation Drawer */}
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[1500] bg-ink-primary/40" />
          <Dialog.Content
            className="fixed inset-y-0 left-0 z-[1510] flex w-72 max-w-[85vw] flex-col border-r border-border-subtle bg-surface p-4 shadow-float"
            style={{
              paddingTop: 'max(16px, var(--safe-top))',
              paddingBottom: 'max(16px, var(--safe-bottom))',
              paddingLeft: 'max(16px, var(--safe-left))',
            }}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <div>
                <Dialog.Title className="text-base font-semibold text-ink-primary">
                  GeoEstablecimientos
                </Dialog.Title>
                <p className="text-xs text-ink-secondary">Medellín y Santa Elena</p>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar menú"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary"
                >
                  <X className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>

            <nav className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setSyncDrawerOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-border-subtle px-3 text-sm font-semibold text-ink-primary"
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-accent" />
                  Cola de sincronización
                </span>
                {pendingCount > 0 && (
                  <span className="text-xs font-semibold text-status-pending tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>

              {authSession?.user.rol === 'administrador' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setViewMode('admin');
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-border-subtle px-3 text-sm font-semibold text-ink-primary"
                >
                  <ShieldCheck className="h-4 w-4 text-accent" />
                  <span>Panel administrativo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setLoginModalOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-border-subtle px-3 text-sm font-semibold text-ink-primary"
                >
                  <ShieldCheck className="h-4 w-4 text-ink-secondary" />
                  <span>{authSession ? authSession.user.nombre : 'Acceso institucional'}</span>
                </button>
              )}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
