import * as Dialog from '@radix-ui/react-dialog';
import {
  Clock,
  KeyRound,
  LogIn,
  LogOut,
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
  inventoryInVereda?: number;
  pendingCount: number;
  isSyncing: boolean;
}

export function MobileExplorerOverlay({
  establishments,
  inventoryInVereda,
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
  const veredaFilter = useAppStore((s) => s.veredaFilter);
  const setVeredaFilter = useAppStore((s) => s.setVeredaFilter);
  const clearFilters = useAppStore((s) => s.clearFilters);
  const mobileSheetSnap = useAppStore((s) => s.mobileSheetSnap);
  const setMobileSheetSnap = useAppStore((s) => s.setMobileSheetSnap);
  const isOnline = useAppStore((s) => s.isOnline);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setPasswordModalOpen = useAppStore((s) => s.setPasswordModalOpen);
  const logout = useAppStore((s) => s.logout);
  const authSession = useAppStore((s) => s.authSession);

  const selectedEstablishment = establishments.find((e) => e.id === selectedId) ?? null;
  const activeFilterCount = (comunaFilter ? 1 : 0) + ((barrioFilter || veredaFilter) ? 1 : 0);

  return (
    <>
      {/* Top Floating Search & Controls Bar (iOS Safe-Area Compatible) */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[1050] px-2.5 pt-3 sm:px-3 md:hidden"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <div className="pointer-events-auto overflow-hidden rounded-2xl border border-border-subtle/80 bg-surface shadow-float">
          <div className="flex items-center gap-1 p-1">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú principal"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-primary hover:bg-accent-soft hover:text-accent"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-blue" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nombre o código"
                aria-label="Buscar establecimiento"
                className="h-10 w-full rounded-md border border-border-subtle bg-canvas pl-8 pr-6 text-base text-ink-primary placeholder:text-ink-muted"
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
              aria-label="Abrir filtros territoriales"
              className={`relative flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition ${
                activeFilterCount > 0 ? 'bg-accent-soft text-accent' : 'text-ink-primary hover:bg-accent-soft hover:text-accent'
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-purple text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Compact Status Row */}
        <div className="pointer-events-auto mt-1.5 flex items-center justify-between gap-1 rounded-xl border border-border-subtle/80 bg-surface/95 pl-3 pr-1.5 shadow-float backdrop-blur-sm">
          <h1 className="min-w-0 font-display text-[15px] leading-tight tracking-tight">
            <span className="font-bold text-ink-primary">GEO-MED</span>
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
        onBack={
          selectedEstablishment
            ? () => {
                selectEstablishment(null);
                setMobileSheetSnap('peek');
              }
            : undefined
        }
        title={
          selectedEstablishment
            ? mobileSheetSnap === 'peek' ? selectedEstablishment.nombre : 'Ficha del establecimiento'
            : `${establishments.length} ${establishments.length === 1 ? 'establecimiento' : 'establecimientos'}`
        }
      >
        {selectedEstablishment && mobileSheetSnap === 'peek' ? (
          <button type="button" onClick={() => setMobileSheetSnap('half')}
            className="flex w-full items-center gap-3 px-3 py-2 text-left"
            aria-label="Abrir ficha del establecimiento">
            {selectedEstablishment.miniatura_url && (
              <img src={selectedEstablishment.miniatura_url} alt="" className="h-12 w-14 shrink-0 rounded-md object-cover" />
            )}
            <span className="min-w-0 text-xs text-ink-secondary">
              <span className="block truncate">{selectedEstablishment.barrio_nombre || selectedEstablishment.comuna_nombre}</span>
              <span className="block">
                {selectedEstablishment.codigo === 'PEND' ? 'Código por asignar' : `Código ${selectedEstablishment.codigo}`}
              </span>
            </span>
          </button>
        ) : selectedEstablishment ? (
          <EstablishmentDetailPanel
            establishment={selectedEstablishment}
            hideBackBar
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
                className="flex w-52 shrink-0 items-center gap-2.5 geo-press rounded-xl border border-border-subtle border-b-2 border-b-brand-cyan/70 bg-surface p-2 text-left shadow-sm"
              >
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {est.miniatura_url ? (
                    <img src={est.miniatura_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-accent-soft text-accent">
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
          <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1500] bg-ink-primary/40" />
          <Dialog.Content className="geo-dialog-enter fixed inset-x-3 top-1/2 z-[1510] max-h-[calc(100dvh-24px)] -translate-y-1/2 overflow-y-auto rounded-2xl border border-border-subtle bg-surface p-4 shadow-float">
            <div className="mb-3 flex items-center justify-between section-underline">
              <Dialog.Title className="font-display text-lg font-semibold tracking-tight text-ink-primary">
                Filtrar por territorio
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar filtros"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-ink-secondary hover:bg-accent-soft hover:text-accent"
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
              veredaCodigo={veredaFilter}
              onVeredaChange={setVeredaFilter}
              inventoryInVereda={inventoryInVereda}
              compact
            />
            <div className="mt-4 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  clearFilters();
                  setFilterOpen(false);
                }}
                className="min-h-[44px] rounded-full border border-border-strong px-4 text-sm font-semibold text-ink-primary hover:bg-muted"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="min-h-[44px] flex-1 rounded-full bg-accent px-4 text-sm font-semibold text-white shadow-sm hover:opacity-95"
              >
                {veredaFilter ? 'Aplicar filtro' : `Aplicar (${establishments.length})`}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Mobile Navigation Drawer */}
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1500] bg-ink-primary/40" />
          <Dialog.Content
            className="geo-drawer-left-enter fixed inset-y-0 left-0 z-[1510] flex w-72 max-w-[85vw] flex-col border-r border-border-subtle bg-surface shadow-float"
            style={{
              paddingBottom: 'max(16px, var(--safe-bottom))',
              paddingLeft: 'var(--safe-left)',
            }}
          >
            <div
              className="flex items-center justify-between border-b border-border-subtle bg-surface px-4 pb-3 text-ink-primary"
              style={{ paddingTop: 'max(16px, var(--safe-top))' }}
            >
              <div>
                <Dialog.Title className="font-display text-base font-semibold text-ink-primary">
                  GEO-MED
                </Dialog.Title>
                <p className="text-xs text-ink-secondary">Medellín y Santa Elena</p>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar menú"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-muted"
                >
                  <X className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>

            <nav className="mt-4 space-y-2.5 px-4">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setSyncDrawerOpen(true);
                }}
                className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-border-subtle px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-cyan/60 hover:bg-accent-soft/50"
              >
                <span className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 text-brand-blue" />
                  Mis registros
                </span>
                {pendingCount > 0 && (
                  <span className="rounded-full bg-status-pending-bg px-2 py-0.5 text-xs font-semibold text-status-pending tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>

              {authSession ? (
                <>
                  <div className="rounded-xl bg-muted/60 px-3.5 py-2.5">
                    <p className="truncate text-sm font-semibold text-ink-primary">{authSession.user.nombre}</p>
                    <p className="text-xs text-ink-secondary">
                      {authSession.user.rol === 'administrador' ? 'Administrador' : 'Recolector'}
                    </p>
                  </div>
                  {authSession.user.rol === 'administrador' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setViewMode('admin');
                      }}
                      className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border border-border-subtle px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-cyan/60 hover:bg-accent-soft/50"
                    >
                      <ShieldCheck className="h-4 w-4 text-accent" />
                      <span>Panel administrativo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setPasswordModalOpen(true);
                    }}
                    className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border border-border-subtle px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-cyan/60 hover:bg-accent-soft/50"
                  >
                    <KeyRound className="h-4 w-4 text-ink-secondary" />
                    <span>Cambiar contraseña</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                    className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border border-border-subtle px-3.5 text-sm font-semibold text-status-error hover:bg-status-error-bg"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Cerrar sesión</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setLoginModalOpen(true);
                  }}
                  className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border border-border-subtle px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-cyan/60 hover:bg-accent-soft/50"
                >
                  <LogIn className="h-4 w-4 text-accent" />
                  <span>Acceso</span>
                </button>
              )}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
