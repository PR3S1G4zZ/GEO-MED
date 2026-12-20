import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { apiClient } from './services/apiClient';
import { mergePrivateInventoryDetail } from './services/inventoryPrivateView';
import { localDb, requestPersistentStorageInfo, type LocalEstablishmentRecord } from './db/localDb';
import {
  loadLocalEstablishmentsForMap,
  saveLocalInventoryCharacterization,
  saveLocalInventoryDraft,
  saveLocalInventoryEdit,
  runPendingSyncQueue,
  saveLocalCharacterization,
  saveLocalDraft,
  syncOneRecord,
} from './services/syncEngine';
import { loadLocalInventoryExplorerRecords } from './services/inventoryRecords';
import { loadInventoryEditSubmission } from './services/inventoryEditLoader';
import { useAppStore, type AuthSession } from './store/useAppStore';
import { isTokenExpired } from './utils/session';
import { useIsMobile } from './hooks/useIsMobile';
import { CartographicMap } from './components/map/CartographicMap';
import { useBoundaryData } from './components/map/useTerritorialBoundaries';
import { isInsideTerritory } from './data/territorialGeometry';
import { DesktopExplorerRail } from './components/explorer/DesktopExplorerRail';
import { MobileExplorerOverlay } from './components/explorer/MobileExplorerOverlay';
import { InventoryExplorer, toInventoryViewerItem, toPublicInventoryViewerItem, type InventoryViewerItem } from './components/inventory/InventoryExplorer';
import { InventoryDetailPanel } from './components/inventory/InventoryDetailPanel';
import {
  InventoryFormDialog,
  type InventoryEditableRecord,
  type InventoryResumableDraft,
} from './components/inventory/InventoryFormDialog';
import {
  CharacterizationFormDialog,
  type CharacterizationSubmission,
} from './components/form/CharacterizationFormDialog';
import { SyncQueueDrawer } from './components/sync/SyncQueueDrawer';
import { AuthLoginDialog } from './components/auth/AuthLoginDialog';
import { ChangePasswordDialog } from './components/auth/ChangePasswordDialog';
import type { InventoryCaptureDraft, InventoryCaptureSubmission, InventoryExplorerRecord } from './types/inventory';
import type { PublicEstablishment } from './types/establishment';

const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

function canAccessLocalRecord(record: LocalEstablishmentRecord | undefined, session: AuthSession | null): boolean {
  if (!record || !session?.token || !session.user.id) return false;
  if (record.capturado_por_id) {
    return record.capturado_por_id === session.user.id ||
      (record.sync_state !== 'draft' && session.user.rol === 'administrador' &&
        record.ultimo_editor_por_id === session.user.id);
  }
  // The legacy form did not record an owner. Only an administrator can recover these drafts.
  return session.user.rol === 'administrador' && !record.es_inventario && !record.sector_codigo;
}

export function App() {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  const searchQuery = useAppStore((s) => s.searchQuery);
  const comunaFilter = useAppStore((s) => s.comunaFilter);
  const barrioFilter = useAppStore((s) => s.barrioFilter);
  const veredaFilter = useAppStore((s) => s.veredaFilter);
  const boundaries = useBoundaryData('barrios-veredas', Boolean(veredaFilter));
  const selectedVereda = boundaries.data?.features.find(({ properties }) =>
    properties.codigo === veredaFilter && properties.comunaCodigo === comunaFilter);
  const setIsOnline = useAppStore((s) => s.setIsOnline);
  const isOnline = useAppStore((s) => s.isOnline);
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
  const [inventoryWorkspaceOpen, setInventoryWorkspaceOpen] = useState(false);
  const [selectedInventoryId, setSelectedInventoryId] = useState<string | null>(null);
  const [filteredInventoryRecords, setFilteredInventoryRecords] = useState<InventoryViewerItem[] | null>(null);
  const [inventoryFormOpen, setInventoryFormOpen] = useState(false);
  const [inventoryInitialDraft, setInventoryInitialDraft] = useState<InventoryResumableDraft | null>(null);
  const [inventoryInitialRecord, setInventoryInitialRecord] = useState<InventoryEditableRecord | null>(null);
  const closingPolicy = useQuery({
    queryKey: ['inventory-closing-policy'],
    queryFn: ({ signal }) => apiClient.fetchInventoryClosingPolicy(signal),
    enabled: inventoryFormOpen && !inventoryInitialRecord && isOnline,
    refetchOnReconnect: true,
    retry: false,
    staleTime: 0,
    gcTime: 60 * 60 * 1000,
  });
  const [inventoryEditLoading, setInventoryEditLoading] = useState(false);
  const [inventoryEditError, setInventoryEditError] = useState<string | null>(null);
  const [legacyDraftId, setLegacyDraftId] = useState<string | null>(null);
  const inventoryEditRequestRef = useRef(0);
  const formSessionRef = useRef<AuthSession | null>(null);
  const privateFormSessionMatches = Boolean(authSession?.token &&
    formSessionRef.current?.token === authSession.token &&
    formSessionRef.current?.user.id === authSession.user.id &&
    formSessionRef.current?.user.rol === authSession.user.rol);

  useEffect(() => {
    inventoryEditRequestRef.current += 1;
    setInventoryEditLoading(false);
    setInventoryEditError(null);
    // A fresh form can stay open through login; hydrated forms belong to one session.
    if (formSessionRef.current && !privateFormSessionMatches) {
      formSessionRef.current = null;
      setInventoryFormOpen(false);
      setInventoryInitialDraft(null);
      setInventoryInitialRecord(null);
      setLegacyDraftId(null);
    }
  }, [authSession?.token, authSession?.user.id, authSession?.user.rol, privateFormSessionMatches]);

  const localRecords = useLiveQuery(
    () => localDb.establishments.orderBy('updated_at').reverse().toArray(),
    [],
    []
  );

  // Unsent records stay listed with no session or under another account, so nothing captured on
  // this device looks lost; drafts, synced rows and every action stay limited to their owner.
  const visibleLocalRecords = useMemo(
    () =>
      localRecords.filter(
        (record) =>
          ['pending', 'failed', 'syncing'].includes(record.sync_state) ||
          canAccessLocalRecord(record, authSession)
      ),
    [localRecords, authSession]
  );

  useEffect(() => {
    const token = authSession?.token;
    if (!token) return undefined;
    const check = () => {
      if (isTokenExpired(token)) useAppStore.getState().expireSession(undefined, token);
    };
    check();
    const timer = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [authSession?.token]);

  const localMapRecords = useLiveQuery(
    () => loadLocalEstablishmentsForMap(),
    [localRecords],
    [] as PublicEstablishment[]
  );

  const localInventoryRecords = useLiveQuery(
    () => loadLocalInventoryExplorerRecords(),
    [],
    [] as InventoryExplorerRecord[]
  );

  const localRecordById = useMemo(
    () => new Map(localRecords.map((record) => [record.id.toLowerCase(), record])),
    [localRecords]
  );

  const query = useQuery({
    queryKey: ['public-establishments'],
    queryFn: async (): Promise<PublicEstablishment[]> => {
      const res = await apiClient.fetchPublicEstablishments();
      return res.items;
    },
    retry: 1,
  });

  // Public inventory rows come from the public API projection. Local private fields
  // are overlaid only when the signed-in user owns the row or is an administrator.
  const inventoryViewerRecords = useMemo(() => {
    const recordsById = new Map<string, InventoryViewerItem>();
    for (const remote of query.data ?? []) {
      const projected = toPublicInventoryViewerItem(remote);
      if (projected) recordsById.set(projected.id, projected);
    }

    const user = authSession?.user;
    if (user?.id) {
      for (const record of localInventoryRecords) {
        const source = localRecordById.get(record.id.toLowerCase());
        if (!source?.capturado_por_id) continue;
        const isOwner = source.capturado_por_id === user.id;
        if (!isOwner && user.rol !== 'administrador') continue;

        const local = toInventoryViewerItem(record, source.direccion ?? null);
        const existing = recordsById.get(local.id);
        if (!existing || record.sync_state !== 'synced') {
          recordsById.set(local.id, local);
          continue;
        }

        // Keep server routing, coordinates and public photo canonical for synced
        // rows, while retaining fields available only on this authorized device.
        recordsById.set(local.id, {
          ...existing,
          ruta: existing.ruta ?? local.ruta,
          subruta: existing.subruta ?? local.subruta,
          categoria: local.categoria,
          descripcion: local.descripcion,
          direccion_autorizada: local.direccion_autorizada,
          comuna_nombre: existing.comuna_nombre ?? local.comuna_nombre,
          barrio_nombre: existing.barrio_nombre ?? local.barrio_nombre,
          gps: existing.gps ?? local.gps,
          priorizacion: local.priorizacion,
          priorizacion_resultado: local.priorizacion_resultado,
          foto_portada_blob: local.foto_portada_blob,
          operacion: local.operacion,
          operacion_detalle: local.operacion_detalle,
          servicios: local.servicios,
          servicios_detalle: local.servicios_detalle,
          accesibilidad: local.accesibilidad,
          accesibilidad_detalle: local.accesibilidad_detalle,
          seguridad: local.seguridad,
          seguridad_detalle: local.seguridad_detalle,
          sostenibilidad: local.sostenibilidad,
          sostenibilidad_detalle: local.sostenibilidad_detalle,
        });
      }
    }

    return Array.from(recordsById.values());
  }, [authSession?.user, query.data, localInventoryRecords, localRecordById]);

  const selectedInventory = useMemo(
    () => inventoryViewerRecords.find((record) => record.id === selectedInventoryId) ?? null,
    [inventoryViewerRecords, selectedInventoryId]
  );

  const pendingCount = useMemo(
    () =>
      visibleLocalRecords.filter(
        (r) =>
          r.sync_state === 'pending' ||
          r.sync_state === 'failed' ||
          r.sync_state === 'syncing' ||
          r.sync_state === 'draft'
      ).length,
    [visibleLocalRecords]
  );

  const triggerSync = useCallback(
    async (forceAll = false) => {
      if (!authSession?.token || !navigator.onLine) return;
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
    [authSession?.token, queryClient]
  );

  // Request persistent storage & wire resilient Safari-safe sync triggers (online, visibilitychange, interval)
  useEffect(() => {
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
  }, [setIsOnline, triggerSync]);

  // Merge remote establishments + local unsynced/local-first records without UUID duplicates
  const mergedEstablishments = useMemo(() => {
    const mapById = new Map<string, PublicEstablishment>();
    const inventoryIds = new Set(
      localRecords.filter((record) => Boolean(record.sector_codigo)).map((record) => record.id.toLowerCase())
    );
    for (const remote of query.data ?? []) {
      if (remote.sector_codigo || inventoryIds.has(remote.id.toLowerCase())) continue;
      mapById.set(remote.id, remote);
    }
    for (const local of localMapRecords) {
      if (local.sector_codigo || inventoryIds.has(local.id.toLowerCase())) continue;
      const existing = mapById.get(local.id);
      if (!existing || local.sync_state !== 'synced') {
        mapById.set(local.id, local);
      }
    }
    return Array.from(mapById.values());
  }, [query.data, localMapRecords, localRecords]);

  const filteredEstablishments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedEstablishments.filter((item) => {
      if (item.estado !== 'activo') return false;
      if (comunaFilter && item.comuna_codigo !== comunaFilter) return false;
      if (barrioFilter && item.barrio_codigo !== barrioFilter) return false;
      if (veredaFilter && (!selectedVereda || !isInsideTerritory(selectedVereda.geometry, item.longitud, item.latitud))) return false;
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
  }, [mergedEstablishments, searchQuery, comunaFilter, barrioFilter, veredaFilter, selectedVereda]);

  const inventoryInTerritory = useMemo(() => {
    if (!veredaFilter) return inventoryViewerRecords;
    if (!selectedVereda) return [];
    return inventoryViewerRecords.filter(({ gps }) =>
      gps && isInsideTerritory(selectedVereda.geometry, gps.longitud, gps.latitud));
  }, [inventoryViewerRecords, veredaFilter, selectedVereda]);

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

  const handleInventorySubmit = async (submission: InventoryCaptureSubmission) => {
    await saveLocalInventoryCharacterization(submission);
    setInventoryWorkspaceOpen(true);
    setSelectedInventoryId(submission.id);
    selectEstablishment(submission.id, {
      lat: submission.gps.latitud,
      lng: submission.gps.longitud,
      zoom: 16,
    });
    if (navigator.onLine && authSession?.token) {
      void triggerSync(true);
    }
  };

  const handleInventorySaveDraft = async (draft: InventoryCaptureDraft & { id: string; nombre: string }) => {
    await saveLocalInventoryDraft(draft);
    setInventoryWorkspaceOpen(true);
    setSelectedInventoryId(draft.id);
    if (draft.gps) {
      selectEstablishment(draft.id, { lat: draft.gps.latitud, lng: draft.gps.longitud, zoom: 16 });
    }
  };

  const handleInventoryUpdate = async (submission: Parameters<typeof saveLocalInventoryEdit>[0]) => {
    await saveLocalInventoryEdit(submission);
    setInventoryWorkspaceOpen(true);
    setSelectedInventoryId(submission.id);
    if (navigator.onLine && authSession?.token) {
      void triggerSync(true);
    }
  };

  const handleInventoryFilteredRecordsChange = useCallback((records: InventoryViewerItem[]) => {
    setFilteredInventoryRecords(records);
  }, []);

  const closeInventoryWorkspace = useCallback(() => {
    inventoryEditRequestRef.current += 1;
    setInventoryEditLoading(false);
    setInventoryEditError(null);
    setInventoryWorkspaceOpen(false);
    setSelectedInventoryId(null);
    setFilteredInventoryRecords(null);
    selectEstablishment(null);
  }, [selectEstablishment]);

  const selectInventory = useCallback((record: InventoryViewerItem) => {
    inventoryEditRequestRef.current += 1;
    setInventoryEditLoading(false);
    setInventoryEditError(null);
    setSelectedInventoryId(record.id);
    setInventoryWorkspaceOpen(true);
    const gps = record.gps;
    selectEstablishment(
      record.id,
      gps && Number.isFinite(gps.latitud) && Number.isFinite(gps.longitud)
        ? { lat: gps.latitud, lng: gps.longitud, zoom: 16 }
        : undefined
    );
  }, [selectEstablishment]);

  const closeInventoryDetail = useCallback(() => {
    inventoryEditRequestRef.current += 1;
    setInventoryEditLoading(false);
    setInventoryEditError(null);
    setSelectedInventoryId(null);
    selectEstablishment(null);
  }, [selectEstablishment]);

  const centerInventoryOnMap = useCallback((record: InventoryViewerItem) => {
    const gps = record.gps;
    if (!gps || !Number.isFinite(gps.latitud) || !Number.isFinite(gps.longitud)) return;
    inventoryEditRequestRef.current += 1;
    setInventoryEditLoading(false);
    setInventoryEditError(null);
    selectEstablishment(record.id, { lat: gps.latitud, lng: gps.longitud, zoom: 16 });
    setSelectedInventoryId(null);
    setInventoryWorkspaceOpen(false);
    setFilteredInventoryRecords(null);
  }, [selectEstablishment]);

  const startInventoryCapture = useCallback(() => {
    formSessionRef.current = null;
    setInventoryInitialDraft(null);
    setInventoryInitialRecord(null);
    setInventoryFormOpen(true);
  }, []);

  useEffect(() => {
    if (createModalOpen) {
      setCreateModalOpen(false);
      startInventoryCapture();
    }
  }, [createModalOpen, setCreateModalOpen, startInventoryCapture]);

  const handleResumeDraft = useCallback(
    async (id: string) => {
      const source = localRecordById.get(id.toLowerCase());
      const session = useAppStore.getState().authSession;
      if (!source || source.sync_state !== 'draft' || !canAccessLocalRecord(source, session)) return;
      const isLegacyDraft = !source.es_inventario && !source.sector_codigo;
      setSyncDrawerOpen(false);
      if (isLegacyDraft) {
        formSessionRef.current = session;
        setLegacyDraftId(source.id);
        return;
      }
      const details = localInventoryRecords.find(
        (record) => record.id.toLowerCase() === source.id.toLowerCase()
      );
      let fotografias = details?.fotografias.map(({ id: photoId, orden, blob }) => ({
        id: photoId,
        orden,
        blob,
      }));
      if (!fotografias) {
        const localPhotos = await localDb.fileBlobs
          .where('establecimiento_id')
          .equals(source.id)
          .filter((file) => file.tipo === 'fotografia' || file.tipo === 'fotografia_galeria')
          .toArray();
        fotografias = localPhotos
          .filter((file) => Boolean(file.foto_id) && typeof file.orden === 'number')
          .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
          .map((file) => ({ id: file.foto_id!, orden: file.orden!, blob: file.blob }));
      }
      const currentSession = useAppStore.getState().authSession;
      if (currentSession !== session || !canAccessLocalRecord(source, currentSession)) return;
      formSessionRef.current = session;
      setInventoryInitialRecord(null);
      setInventoryInitialDraft(toInventoryResumableDraft(source, { fotografias }));
      setInventoryFormOpen(true);
    },
    [localRecordById, localInventoryRecords, setSyncDrawerOpen]
  );

  const resumeSelectedInventory = useCallback(async () => {
    if (!selectedInventory) return;
    const source = localRecordById.get(selectedInventory.id.toLowerCase());
    const user = authSession?.user;
    if (!user || !authSession?.token) return;

    if (source?.sync_state === 'draft') {
      await handleResumeDraft(source.id);
      return;
    }

    if (user.rol !== 'administrador' ||
      (source && source.sync_state !== 'synced') ||
      (!source && !selectedInventory.sector_codigo)) return;
    const requestId = ++inventoryEditRequestRef.current;
    setInventoryEditLoading(true);
    setInventoryEditError(null);
    try {
      const loadedRecord = await loadInventoryEditSubmission(
        selectedInventory.id,
        { id: user.id, nombre: user.nombre, rol: user.rol },
        authSession.token
      );
      if (inventoryEditRequestRef.current !== requestId || useAppStore.getState().authSession !== authSession) return;
      formSessionRef.current = authSession;
      setInventoryInitialDraft(null);
      setInventoryInitialRecord({
        ...loadedRecord,
        creado_por_nombre: loadedRecord.capturado_por_nombre,
        fecha_captura: source?.fecha_captura ?? loadedRecord.gps.fecha_captura,
        updated_at: source?.updated_at,
        sync_state: 'synced',
      });
      setInventoryFormOpen(true);
    } catch (error) {
      if (inventoryEditRequestRef.current === requestId) {
        setInventoryEditError(
          error instanceof Error
            ? error.message
            : 'No se pudo consultar la ficha privada en el servidor.'
        );
      }
    } finally {
      if (inventoryEditRequestRef.current === requestId) setInventoryEditLoading(false);
    }
  }, [selectedInventory, localRecordById, authSession, handleResumeDraft]);

  const canEditSelectedInventory = (() => {
    if (!selectedInventory || !authSession?.user.id) return false;
    const source = localRecordById.get(selectedInventory.id.toLowerCase());
    if (source?.sync_state === 'draft') return canAccessLocalRecord(source, authSession);
    if (authSession.user.rol !== 'administrador') return false;
    return source ? source.sync_state === 'synced' : Boolean(selectedInventory.sector_codigo);
  })();

  const inventoryMapRecords = inventoryWorkspaceOpen
    ? (filteredInventoryRecords
        ? inventoryInTerritory.filter((record) => filteredInventoryRecords.some(({ id }) => id === record.id))
        : inventoryInTerritory)
    // Historical rows already go through the main map's search and territory filters.
    : inventoryInTerritory.filter((record) => record.sector_codigo !== null);

  const establishmentIdsOnMap = useMemo(
    () => new Set(filteredEstablishments.map((item) => item.id.toLowerCase())),
    [filteredEstablishments]
  );

  const deduplicatedInventoryMapRecords = useMemo(
    () => inventoryMapRecords
      .filter((record) => !establishmentIdsOnMap.has(record.id.toLowerCase()))
      // An offline draft can preview its local cover; a synced point must not show a stale local photo.
      .map((record) => record.foto_portada_blob && localRecordById.get(record.id.toLowerCase())?.sync_state === 'synced'
        ? { ...record, foto_portada_blob: null }
        : record),
    [inventoryMapRecords, establishmentIdsOnMap, localRecordById]
  );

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
        <ChangePasswordDialog />
      </>
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-canvas text-ink-primary">
      {!isMobile && (
        inventoryWorkspaceOpen ? (
          <aside className="relative z-[950] flex h-full w-[288px] shrink-0 flex-col border-r border-border-subtle bg-surface lg:w-[360px] xl:w-[380px]">
            {selectedInventory ? (
              <InventoryDetailWorkspace
                record={selectedInventory}
                token={authSession?.token}
                onClose={closeInventoryDetail}
                onCenterMap={() => centerInventoryOnMap(selectedInventory)}
                onEdit={canEditSelectedInventory && !inventoryEditLoading ? resumeSelectedInventory : undefined}
                isLoadingEdit={inventoryEditLoading}
                editError={inventoryEditError}
              />
            ) : (
              <>
                <header className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-border-subtle px-3 py-2.5">
                  <button type="button" onClick={closeInventoryWorkspace} className="min-h-11 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-ink-secondary hover:bg-muted">Volver al mapa</button>
                  <button type="button" onClick={() => setSyncDrawerOpen(true)} className="min-h-11 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-accent hover:bg-accent-soft">Mis registros</button>
                  <button type="button" onClick={startInventoryCapture} className="min-h-11 whitespace-nowrap rounded-full bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover">Registrar punto</button>
                </header>
                {!authSession?.user && <p role="status" className="border-b border-border-subtle bg-canvas px-4 py-2 text-xs leading-relaxed text-ink-secondary">Inicia sesión institucional para consultar las fichas guardadas en este dispositivo.</p>}
                <InventoryExplorer
                  records={inventoryInTerritory}
                  selectedId={selectedInventoryId}
                  onSelect={selectInventory}
                  onCenterMap={centerInventoryOnMap}
                  onFilteredRecordsChange={handleInventoryFilteredRecordsChange}
                />
              </>
            )}
          </aside>
        ) : (
          <DesktopExplorerRail
            establishments={filteredEstablishments}
            inventoryInVereda={veredaFilter ? inventoryInTerritory.length : undefined}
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
        )
      )}

      <main className="relative h-full min-w-0 flex-1">
        <CartographicMap
          establishments={filteredEstablishments}
          pendingCount={pendingCount}
          comunaCodigo={comunaFilter}
          barrioCodigo={veredaFilter || barrioFilter}
          inventoryRecords={deduplicatedInventoryMapRecords}
          onSelectInventory={selectInventory}
        />
      </main>

      {!inventoryWorkspaceOpen && (
        <div
          className="pointer-events-none absolute right-3 z-[1100] flex gap-2 md:right-4"
          style={{ top: isMobile ? 'calc(116px + var(--safe-top))' : '68px' }}
        >
          <button
            type="button"
            onClick={() => setInventoryWorkspaceOpen(true)}
            className="pointer-events-auto inline-flex min-h-10 items-center rounded-full border border-brand-purple/40 bg-surface/95 px-3.5 text-xs font-semibold text-ink-primary shadow-float backdrop-blur-sm transition hover:border-brand-purple hover:bg-accent-soft hover:text-accent sm:text-sm"
          >
            Inventario ({inventoryInTerritory.length})
          </button>
        </div>
      )}

      {isMobile && inventoryWorkspaceOpen && (
        <aside className="fixed inset-0 z-[1200] flex min-h-0 flex-col bg-surface text-ink-primary" style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}>
          {selectedInventory ? (
            <InventoryDetailWorkspace
              record={selectedInventory}
              token={authSession?.token}
              onClose={closeInventoryDetail}
              onCenterMap={() => centerInventoryOnMap(selectedInventory)}
              onEdit={canEditSelectedInventory && !inventoryEditLoading ? resumeSelectedInventory : undefined}
              isLoadingEdit={inventoryEditLoading}
              editError={inventoryEditError}
            />
          ) : (
            <>
              <header className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-border-subtle px-3 py-2">
                <button type="button" onClick={closeInventoryWorkspace} className="min-h-11 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-ink-secondary hover:bg-muted">Volver al mapa</button>
                <button type="button" onClick={() => setSyncDrawerOpen(true)} className="min-h-11 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-accent hover:bg-accent-soft">Mis registros</button>
                <button type="button" onClick={startInventoryCapture} className="min-h-11 whitespace-nowrap rounded-full bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover">Registrar punto</button>
              </header>
              {!authSession?.user && <p role="status" className="border-b border-border-subtle bg-canvas px-4 py-2 text-xs leading-relaxed text-ink-secondary">Inicia sesión institucional para consultar las fichas guardadas en este dispositivo.</p>}
              <InventoryExplorer
                records={inventoryInTerritory}
                selectedId={selectedInventoryId}
                onSelect={selectInventory}
                onCenterMap={centerInventoryOnMap}
                onFilteredRecordsChange={handleInventoryFilteredRecordsChange}
              />
            </>
          )}
        </aside>
      )}

      {isMobile && (
        <MobileExplorerOverlay
          establishments={filteredEstablishments}
          inventoryInVereda={veredaFilter ? inventoryInTerritory.length : undefined}
          pendingCount={pendingCount}
          isSyncing={isSyncing}
        />
      )}

      <CharacterizationFormDialog
        open={Boolean(legacyDraftId) && privateFormSessionMatches}
        isOnline={isOnline}
        initialDraftId={privateFormSessionMatches ? legacyDraftId : null}
        onOpenChange={(open) => {
          if (!open) {
            formSessionRef.current = null;
            setLegacyDraftId(null);
          }
        }}
        onSubmitRecord={handleCreateSubmit}
        onSaveDraft={async (draft) => {
          await saveLocalDraft(draft);
        }}
      />

      <InventoryFormDialog
        open={inventoryFormOpen && (!(inventoryInitialDraft || inventoryInitialRecord) || privateFormSessionMatches)}
        isOnline={isOnline}
        onOpenChange={(open) => {
          setInventoryFormOpen(open);
          if (!open) {
            formSessionRef.current = null;
            setInventoryInitialDraft(null);
            setInventoryInitialRecord(null);
          }
        }}
        initialDraft={privateFormSessionMatches ? inventoryInitialDraft : null}
        initialRecord={privateFormSessionMatches ? inventoryInitialRecord : null}
        onSubmitRecord={handleInventorySubmit}
        onSaveDraft={handleInventorySaveDraft}
        closingPolicy={closingPolicy.isError && isOnline ? undefined : closingPolicy.data}
        onUpdateRecord={handleInventoryUpdate}
        onRequestLogin={() => setLoginModalOpen(true)}
        externalModalOpen={loginModalOpen}
      />

      <SyncQueueDrawer
        open={syncDrawerOpen}
        onOpenChange={setSyncDrawerOpen}
        records={visibleLocalRecords}
        canManage={(record) => canAccessLocalRecord(record, authSession)}
        collectorAccess={authSession?.user.rol === 'recolector'
          ? { userId: authSession.user.id, token: authSession.token }
          : undefined}
        isOnline={isOnline}
        isSyncing={isSyncing}
        isAuthenticated={Boolean(authSession?.token)}
        onSyncAll={() => triggerSync(true)}
        onRetryOne={async (id) => {
          const session = useAppStore.getState().authSession;
          if (!session?.token || !canAccessLocalRecord(localRecordById.get(id.toLowerCase()), session)) return;
          setIsSyncing(true);
          try {
            await syncOneRecord(id, session.token);
            await queryClient.invalidateQueries({ queryKey: ['public-establishments'] });
          } finally {
            setIsSyncing(false);
          }
        }}
        onResumeDraft={(id) => {
          void handleResumeDraft(id);
        }}
        onDeleteDraft={async (id) => {
          const source = localRecordById.get(id.toLowerCase());
          if (source?.sync_state !== 'draft' || !canAccessLocalRecord(source, useAppStore.getState().authSession)) return;
          if (legacyDraftId === id) setLegacyDraftId(null);
          if (inventoryInitialDraft?.id === id) setInventoryInitialDraft(null);
          await localDb.transaction('rw', localDb.establishments, localDb.fileBlobs, localDb.syncQueue, async () => {
            await localDb.establishments.delete(id);
            await localDb.fileBlobs.where('establecimiento_id').equals(id).delete();
            await localDb.syncQueue.delete(id);
          });
        }}
        onOpenLogin={() => setLoginModalOpen(true)}
      />

      <AuthLoginDialog open={loginModalOpen} onOpenChange={setLoginModalOpen} />
      <ChangePasswordDialog />
    </div>
  );
}

function toInventoryResumableDraft(
  source: LocalEstablishmentRecord,
  details: { fotografias?: Array<{ id: string; orden: number; blob: Blob }> }
): InventoryResumableDraft {
  return {
    id: source.id,
    nombre: source.nombre,
    capturado_por_id: source.capturado_por_id ?? '',
    capturado_por_nombre: source.capturado_por_nombre ?? '',
    creado_por_nombre: source.capturado_por_nombre ?? null,
    fecha_captura: source.fecha_captura ?? source.gps?.fecha_captura ?? source.created_at ?? null,
    updated_at: source.updated_at ?? null,
    sync_state: source.sync_state,
    ...(source.sector_codigo ? { sector_codigo: source.sector_codigo } : {}),
    tipo: source.tipo,
    comuna_codigo: source.comuna_codigo,
    comuna_nombre: source.comuna_nombre,
    barrio_codigo: source.barrio_codigo,
    barrio_nombre: source.barrio_nombre,
    ruta: source.ruta,
    subruta: source.subruta,
    descripcion: source.descripcion,
    categoria: source.categoria,
    direccion: source.direccion,
    barrio_vereda_texto: source.barrio_vereda_texto,
    contacto_privado: source.contacto_privado,
    responsable_nombre: source.responsable_nombre ?? null,
    responsable_cargo: source.responsable_cargo ?? null,
    responsable_telefono: source.responsable_telefono ?? null,
    responsable_correo: source.responsable_correo ?? null,
    formalidad_estado: source.formalidad_estado ?? null,
    rnt_estado: source.rnt_estado ?? null,
    rnt: source.rnt,
    operacion: source.operacion,
    operacion_detalle: source.operacion_detalle ?? null,
    servicios: source.servicios,
    servicios_detalle: source.servicios_detalle ?? null,
    accesibilidad: source.accesibilidad,
    accesibilidad_detalle: source.accesibilidad_detalle ?? null,
    seguridad: source.seguridad,
    seguridad_detalle: source.seguridad_detalle ?? null,
    sostenibilidad: source.sostenibilidad,
    sostenibilidad_detalle: source.sostenibilidad_detalle ?? null,
    acuerdos: source.acuerdos,
    encuesta_actor: source.encuesta_actor ?? null,
    acuerdos_autorizacion_detalle: source.acuerdos_autorizacion_detalle ?? null,
    gps: source.gps ?? null,
    priorizacion: source.priorizacion ?? undefined,
    priorizacion_observaciones: source.priorizacion_observaciones ?? null,
    version_formula: source.version_formula ?? 'v1',
    fotografias: details.fotografias?.map(({ id, orden, blob }) => ({ id, orden, blob })) ?? [],
  };
}

function InventoryDetailWorkspace({
  record,
  token,
  onClose,
  onCenterMap,
  onEdit,
  isLoadingEdit,
  editError,
}: {
  record: InventoryViewerItem;
  token: string | undefined;
  onClose: () => void;
  onCenterMap: () => void;
  onEdit?: () => void;
  isLoadingEdit: boolean;
  editError: string | null;
}) {
  // Sin copia local (otro dispositivo o datos borrados) la ficha pública solo trae coordenadas:
  // el detalle privado del servidor aporta la priorización y el resto de la ficha.
  const isCommitted = Boolean(record.codigo) && record.codigo !== 'PEND' && record.codigo !== 'BORR';
  const privateDetail = useQuery({
    queryKey: ['inventory-private-detail', record.id, token],
    queryFn: ({ signal }) => apiClient.fetchInventoryDetail(record.id, token as string, signal),
    enabled: Boolean(token) && isCommitted,
    retry: false,
    staleTime: 30_000,
  });
  const detailRecord = useMemo(
    () => (privateDetail.data ? mergePrivateInventoryDetail(record, privateDetail.data.establishment) : record),
    [record, privateDetail.data]
  );

  return (
    <div className="relative min-h-0 flex-1">
      <InventoryDetailPanel
        record={detailRecord}
        onClose={onClose}
        onCenterMap={onCenterMap}
        onEdit={onEdit}
      />
      {isLoadingEdit && (
        <p role="status" className="absolute inset-x-3 bottom-3 z-10 rounded-xl border border-border-subtle bg-surface/95 px-4 py-3 text-xs font-semibold text-ink-secondary shadow-float">
          Consultando la ficha privada y sus fotos con tu sesión institucional…
        </p>
      )}
      {editError && (
        <p role="alert" className="absolute inset-x-3 bottom-3 z-10 rounded-xl border border-status-error/30 bg-status-error-bg px-4 py-3 text-xs font-semibold text-status-error shadow-float">
          {editError}
        </p>
      )}
    </div>
  );
}
