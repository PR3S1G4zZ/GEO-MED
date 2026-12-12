import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEMO_ESTABLISHMENTS } from './data/demoEstablishments';
import { apiClient } from './services/apiClient';
import { useAppStore } from './store/useAppStore';
import { CartographicMap } from './components/map/CartographicMap';
import { DesktopExplorerRail } from './components/explorer/DesktopExplorerRail';
import { MobileExplorerOverlay } from './components/explorer/MobileExplorerOverlay';
import { useIsMobile } from './hooks/useIsMobile';
import type { PublicEstablishment } from './types/establishment';

export function App() {
  const isMobile = useIsMobile();
  const searchQuery = useAppStore((s) => s.searchQuery);
  const comunaFilter = useAppStore((s) => s.comunaFilter);
  const barrioFilter = useAppStore((s) => s.barrioFilter);
  const setIsOnline = useAppStore((s) => s.setIsOnline);
  const demoModeEnabled = useAppStore((s) => s.demoModeEnabled);
  const createModalOpen = useAppStore((s) => s.createModalOpen);
  const setCreateModalOpen = useAppStore((s) => s.setCreateModalOpen);
  const loginModalOpen = useAppStore((s) => s.loginModalOpen);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const syncDrawerOpen = useAppStore((s) => s.syncDrawerOpen);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);

  const [pendingCount] = useState(0);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setIsOnline]);

  const query = useQuery({
    queryKey: ['public-establishments', demoModeEnabled],
    queryFn: async (): Promise<PublicEstablishment[]> => {
      if (demoModeEnabled) {
        return DEMO_ESTABLISHMENTS;
      }
      const res = await apiClient.fetchPublicEstablishments();
      return res.items;
    },
    retry: demoModeEnabled ? false : 1,
  });

  const filteredEstablishments = useMemo(() => {
    const base = query.data ?? [];
    const q = searchQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (item.estado !== 'activo') return false;
      if (comunaFilter && item.comuna_codigo !== comunaFilter) return false;
      if (barrioFilter && item.barrio_codigo !== barrioFilter) return false;
      if (q) {
        const hay =
          item.nombre.toLowerCase().includes(q) ||
          item.codigo.toLowerCase().includes(q) ||
          item.comuna_nombre.toLowerCase().includes(q) ||
          (item.barrio_nombre ?? '').toLowerCase().includes(q);
        if (!hay) return false;
      }
      return true;
    });
  }, [query.data, searchQuery, comunaFilter, barrioFilter]);

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-canvas text-ink-primary">
      {/* Desktop/Tablet Left Exploration Rail */}
      {!isMobile && (
        <DesktopExplorerRail
          establishments={filteredEstablishments}
          isLoading={query.isLoading}
          errorMessage={
            query.isError
              ? query.error instanceof Error
                ? query.error.message
                : 'No fue posible conectar con el servidor.'
              : null
          }
          pendingCount={pendingCount}
          isSyncing={false}
          onRetry={() => void query.refetch()}
        />
      )}

      {/* Full-bleed Map Viewport */}
      <main className="relative h-full min-w-0 flex-1">
        <CartographicMap
          establishments={filteredEstablishments}
          pendingCount={pendingCount}
          demoMode={demoModeEnabled}
        />
      </main>

      {/* Mobile Floating Search + Bottom Sheet Experience */}
      {isMobile && (
        <MobileExplorerOverlay
          establishments={filteredEstablishments}
          pendingCount={pendingCount}
          isSyncing={false}
        />
      )}

      {/* Temporary F2 placeholders replaced in F3/F4/F6 */}
      {(createModalOpen || loginModalOpen || syncDrawerOpen) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1600] flex items-center justify-center bg-ink-primary/40 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-float">
            <h2 className="text-base font-semibold text-ink-primary">
              {createModalOpen
                ? 'Formulario de caracterización (Fase F3)'
                : syncDrawerOpen
                  ? 'Cola de sincronización local (Fase F4)'
                  : 'Acceso institucional (Fase F6)'}
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Este flujo se implementará en la fase correspondiente tras validar la auditoría visual cartográfica de F2.
            </p>
            <button
              type="button"
              onClick={() => {
                setCreateModalOpen(false);
                setSyncDrawerOpen(false);
                setLoginModalOpen(false);
              }}
              className="mt-4 min-h-[40px] rounded-lg bg-accent px-4 text-sm font-semibold text-white"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
