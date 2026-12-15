import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEMO_ESTABLISHMENTS } from './data/demoEstablishments';
import { apiClient } from './services/apiClient';
import { localDb, requestPersistentStorageInfo } from './db/localDb';
import {
  loadLocalEstablishmentsForMap,
  runPendingSyncQueue,
  saveLocalCharacterization,
  saveLocalDraft,
  syncOneRecord,
} from './services/syncEngine';
import { useAppStore } from './store/useAppStore';
import { useIsMobile } from './hooks/useIsMobile';
import { CartographicMap } from './components/map/CartographicMap';
import { DesktopExplorerRail } from './components/explorer/DesktopExplorerRail';
import { MobileExplorerOverlay } from './components/explorer/MobileExplorerOverlay';
import {
  CharacterizationFormDialog,
  type CharacterizationSubmission,
} from './components/form/CharacterizationFormDialog';
import { SyncQueueDrawer } from './components/sync/SyncQueueDrawer';
import { AuthLoginDialog } from './components/auth/AuthLoginDialog';
import { PilotDemo } from './components/pilot/PilotDemo';
import type { PublicEstablishment } from './types/establishment';

const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

export function App() {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  const searchQuery = useAppStore((s) => s.searchQuery);
  const comunaFilter = useAppStore((s) => s.comunaFilter);
  const barrioFilter = useAppStore((s) => s.barrioFilter);
  const setIsOnline = useAppStore((s) => s.setIsOnline);
  const isOnline = useAppStore((s) => s.isOnline);
  const demoModeEnabled = useAppStore((s) => s.demoModeEnabled);
  const createModalOpen = useAppStore((s) => s.createModalOpen);
  const setCreateModalOpen = useAppStore((s) => s.setCreateModalOpen);
  const loginModalOpen = useAppStore((s) => s.loginModalOpen);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const syncDrawerOpen = useAppStore((s) => s.syncDrawerOpen);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const authSession = useAppStore((s) => s.authSession);
  const selectEstablishment = useAppStore((s) => s.selectEstablishment);
  const viewMode = useAppStore((s) => s.viewMode);

  const [isSyncing, setIsSyncing] = useState(false);
  const [pilotDemoOpen, setPilotDemoOpen] = useState(false);

  const localRecords = useLiveQuery(
    () => localDb.establishments.orderBy('updated_at').reverse().toArray(),
    [],
    []
  );

  const localMapRecords = useLiveQuery(
    () => loadLocalEstablishmentsForMap(),
    [localRecords],
    [] as PublicEstablishment[]
  );

  const pendingCount = useMemo(
    () =>
      localRecords.filter(
        (r) =>
          r.sync_state === 'pending' ||
          r.sync_state === 'failed' ||
          r.sync_state === 'syncing' ||
          r.sync_state === 'draft'
      ).length,
    [localRecords]
  );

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

  const triggerSync = useCallback(
    async (forceAll = false) => {
      if (pilotDemoOpen || !authSession?.token || !navigator.onLine) return;
      setIsSyncing(true);
      try {
        const res = await runPendingSyncQueue(authSession.token, { forceAll });
        if (res.synced > 0) {
          await queryClient.invalidateQueries({ queryKey: ['public-establishments'] });
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [authSession?.token, pilotDemoOpen, queryClient]
  );

  // Request persistent storage & wire resilient Safari-safe sync triggers (online, visibilitychange, interval)
  useEffect(() => {
    if (pilotDemoOpen) return;

    void requestPersistentStorageInfo();
    void triggerSync(false);

    const onOnline = () => {
      setIsOnline(true);
      void triggerSync(true);
    };
    const onOffline = () => setIsOnline(false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void triggerSync(false);
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void triggerSync(false);
      }
    }, 25_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [pilotDemoOpen, setIsOnline, triggerSync]);

  // Merge remote establishments + local unsynced/local-first records without UUID duplicates
  const mergedEstablishments = useMemo(() => {
    const mapById = new Map<string, PublicEstablishment>();
    for (const remote of query.data ?? []) {
      mapById.set(remote.id, remote);
    }
    for (const local of localMapRecords) {
      const existing = mapById.get(local.id);
      if (!existing || local.sync_state !== 'synced') {
        mapById.set(local.id, local);
      }
    }
    return Array.from(mapById.values());
  }, [query.data, localMapRecords]);

  const filteredEstablishments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedEstablishments.filter((item) => {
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
  }, [mergedEstablishments, searchQuery, comunaFilter, barrioFilter]);

  const handleCreateSubmit = async (submission: CharacterizationSubmission) => {
    await saveLocalCharacterization(submission);
    selectEstablishment(submission.id, {
      lat: submission.latitud,
      lng: submission.longitud,
      zoom: 17,
    });
    if (navigator.onLine && authSession?.token) {
      void triggerSync(true);
    }
  };

  if (pilotDemoOpen) {
    return <PilotDemo onClose={() => setPilotDemoOpen(false)} />;
  }

  if (viewMode === 'admin') {
    return (
      <>
        <Suspense
          fallback={
            <div className="flex h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
              Cargando módulo administrativo...
            </div>
          }
        >
          <AdminDashboard />
        </Suspense>
        <AuthLoginDialog open={loginModalOpen} onOpenChange={setLoginModalOpen} />
      </>
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-canvas text-ink-primary">
      {!isMobile && (
        <DesktopExplorerRail
          establishments={filteredEstablishments}
          isLoading={query.isLoading && mergedEstablishments.length === 0}
          errorMessage={
            query.isError && mergedEstablishments.length === 0
              ? query.error instanceof Error
                ? query.error.message
                : 'No fue posible conectar con el servidor.'
              : null
          }
          isSyncing={isSyncing}
          onRetry={() => void query.refetch()}
        />
      )}

      <main className="relative h-full min-w-0 flex-1">
        <CartographicMap
          establishments={filteredEstablishments}
          pendingCount={pendingCount}
          demoMode={demoModeEnabled}
          comunaCodigo={comunaFilter}
          barrioCodigo={barrioFilter}
        />
      </main>

      <div
        className="pointer-events-none absolute right-3 z-[1100] md:right-4"
        style={{ top: isMobile ? 'calc(116px + var(--safe-top))' : '68px' }}
      >
        <button
          type="button"
          onClick={() => setPilotDemoOpen(true)}
          className="pointer-events-auto inline-flex min-h-10 items-center rounded-full border border-brand-cyan/50 bg-surface/95 px-3.5 text-xs font-semibold text-ink-primary shadow-float backdrop-blur-sm transition hover:border-brand-blue hover:bg-accent-soft hover:text-accent sm:text-sm"
        >
          Demo piloto
        </button>
      </div>

      {isMobile && (
        <MobileExplorerOverlay
          establishments={filteredEstablishments}
          pendingCount={pendingCount}
          isSyncing={isSyncing}
        />
      )}

      <CharacterizationFormDialog
        open={createModalOpen}
        isOnline={isOnline}
        onOpenChange={setCreateModalOpen}
        onSubmitRecord={handleCreateSubmit}
        onSaveDraft={async (draft) => {
          await saveLocalDraft(draft);
        }}
      />

      <SyncQueueDrawer
        open={syncDrawerOpen}
        onOpenChange={setSyncDrawerOpen}
        records={localRecords}
        isOnline={isOnline}
        isSyncing={isSyncing}
        isAuthenticated={Boolean(authSession?.token)}
        onSyncAll={() => triggerSync(true)}
        onRetryOne={async (id) => {
          if (!authSession?.token) return;
          setIsSyncing(true);
          try {
            await syncOneRecord(id, authSession.token);
            await queryClient.invalidateQueries({ queryKey: ['public-establishments'] });
          } finally {
            setIsSyncing(false);
          }
        }}
        onDeleteDraft={async (id) => {
          await localDb.transaction('rw', localDb.establishments, localDb.fileBlobs, localDb.syncQueue, async () => {
            await localDb.establishments.delete(id);
            await localDb.fileBlobs.where('establecimiento_id').equals(id).delete();
            await localDb.syncQueue.delete(id);
          });
        }}
        onOpenLogin={() => setLoginModalOpen(true)}
      />

      <AuthLoginDialog open={loginModalOpen} onOpenChange={setLoginModalOpen} />
    </div>
  );
}
