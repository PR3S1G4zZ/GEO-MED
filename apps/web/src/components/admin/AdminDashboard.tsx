import { AdminCollectorAccounts } from './AdminCollectorAccounts';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Tabs from '@radix-ui/react-tabs';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
  KeyRound,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useAppStore } from '../../store/useAppStore';
import { useIsMobile } from '../../hooks/useIsMobile';
import { TerritoryFilters } from '../explorer/TerritoryFilters';
import { CartographicMap } from '../map/CartographicMap';
import { AdminDetailDrawer, classificationLabel, sortEvaluationsNewestFirst } from './AdminDetailDrawer';
import { ActorSurveyPreview } from '../pilot/ActorSurveyPreview';
import {
  INVENTORY_SECTOR_CODES,
  INVENTORY_SECTOR_LABELS,
  type InventorySectorCode,
} from '../../types/inventory';
import type { AdminEstablishment, PublicEstablishment } from '../../types/establishment';
import type { InventoryPrivateFicha } from '../../types/sync';

const NO_CAPTURADO = 'No capturado';
const PAGE_SIZE = 100;

interface AdminEstablishmentRow extends AdminEstablishment {
  creado_por?: string | null;
  creado_por_nombre?: string;
  ficha?: InventoryPrivateFicha | null;
}

function isInventorySectorCode(value: unknown): value is InventorySectorCode {
  return typeof value === 'string' && (INVENTORY_SECTOR_CODES as readonly string[]).includes(value);
}

function resolveRowResponsible(row: AdminEstablishmentRow): string {
  const fichaResp = row.ficha?.responsable_nombre?.trim();
  if (fichaResp) return fichaResp;
  const legacyResp = row.responsable?.trim();
  return legacyResp || NO_CAPTURADO;
}

function resolveRowSector(row: AdminEstablishmentRow): string {
  return isInventorySectorCode(row.sector_codigo)
    ? INVENTORY_SECTOR_LABELS[row.sector_codigo]
    : 'Sin ruta asignada';
}

function resolveRowAuthor(row: AdminEstablishmentRow): string {
  return row.creado_por_nombre?.trim() || NO_CAPTURADO;
}

const CLASSIFICATION_TONE: Record<string, string> = {
  incluida: 'bg-status-synced-bg text-status-synced',
  complementaria: 'bg-status-pending-bg text-status-pending',
};

function PrioritizationSummary({ row }: { row: AdminEstablishmentRow }) {
  const evaluation = sortEvaluationsNewestFirst(row.priorizaciones ?? [])[0];
  const hasScore = evaluation && Number.isFinite(evaluation.puntaje_total);
  const tone = hasScore ? CLASSIFICATION_TONE[evaluation.clasificacion] ?? 'bg-muted text-ink-secondary' : 'bg-muted text-ink-secondary';
  return (
    <span className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>
      {hasScore
        ? `${evaluation.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 4 })} / 100 · ${classificationLabel(evaluation.clasificacion)}`
        : 'Sin evaluación'}
    </span>
  );
}

function formatCaptureDate(value: string | null | undefined): string {
  if (!value) return NO_CAPTURADO;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return NO_CAPTURADO;
  return new Date(parsed).toLocaleDateString('es-CO');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminDashboard() {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const authSession = useAppStore((s) => s.authSession);
  const logout = useAppStore((s) => s.logout);
  const setPasswordModalOpen = useAppStore((s) => s.setPasswordModalOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [retryingJob, setRetryingJob] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [adminSection, setAdminSection] = useState('records');
  const [collectorId, setCollectorId] = useState<string | null>(null);
  const [accountsLocked, setAccountsLocked] = useState(false);
  const recordsScroll = useRef(0);
  const accountsTabRef = useRef<HTMLButtonElement | null>(null);
  const focusAccountsAfterInspection = useRef(false);

  useLayoutEffect(() => {
    const position = adminSection === 'records' ? recordsScroll.current : 0;
    if (window.scrollY !== position) window.scrollTo(0, position);
    if (adminSection === 'accounts' && focusAccountsAfterInspection.current) {
      focusAccountsAfterInspection.current = false;
      accountsTabRef.current?.focus({ preventScroll: true });
    }
  }, [adminSection]);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const [comuna, setComuna] = useState('');
  const [barrio, setBarrio] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'map'>('table');
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => setPage(0), [search, comuna, barrio, estadoFilter]);

  const token = authSession?.token ?? '';
  const isAdmin = authSession?.user.rol === 'administrador';

  const metricsQuery = useQuery({
    queryKey: ['admin-metrics', token],
    queryFn: () => apiClient.fetchAdminMetrics(token),
    enabled: isAdmin && Boolean(token),
  });

  const listQuery = useQuery({
    queryKey: ['admin-establishments', token, search, comuna, barrio, estadoFilter, page],
    placeholderData: (previous) => previous,
    queryFn: () =>
      apiClient.fetchAdminEstablishments(token, {
        q: search || undefined,
        comuna: comuna || undefined,
        barrio: barrio || undefined,
        estado: estadoFilter || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    enabled: isAdmin && Boolean(token),
  });

  const jobsQuery = useQuery({
    queryKey: ['admin-arcgis-jobs', token],
    queryFn: () => apiClient.fetchSyncJobs(token),
    enabled: isAdmin && Boolean(token),
  });

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6 text-center">
        <div className="max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-float">
          <ShieldCheck className="mx-auto h-10 w-10 text-accent" />
          <h1 className="mt-3 text-lg font-semibold text-ink-primary">
            Módulo administrativo restringido
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Inicia sesión con una cuenta con rol de administrador institucional para consultar responsables, firmas, auditoría y exportaciones.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className="geo-press min-h-[42px] rounded-xl border border-border-strong px-4 text-sm font-semibold text-ink-primary"
            >
              Volver al mapa
            </button>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="geo-press min-h-[42px] rounded-xl bg-accent px-4 text-sm font-semibold text-white"
            >
              Iniciar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const items: AdminEstablishmentRow[] = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? items.length;
  const listEmptyText = listQuery.isError
    ? 'No se pudieron cargar los establecimientos.'
    : listQuery.isLoading
      ? 'Cargando establecimientos…'
      : 'No hay establecimientos que coincidan con los filtros actuales.';
  const jobs = jobsQuery.data?.items ?? [];
  const jobsEmptyText = jobsQuery.isError
    ? 'No se pudieron cargar los trabajos de integración.'
    : jobsQuery.isLoading
      ? 'Cargando trabajos de integración…'
      : 'No hay trabajos de integración pendientes.';

  const retryJob = async (jobId: string) => {
    if (retryingJob) return;
    setRetryingJob(jobId);
    setRetryError(null);
    try {
      await apiClient.retrySyncJob(jobId, token);
      await refreshAll();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'No se pudo reencolar el trabajo.');
    } finally {
      setRetryingJob(null);
    }
  };
  const mapItems: PublicEstablishment[] = items.map((i) => ({
    ...i,
    sync_state: 'synced',
  }));

  const handleExport = async (kind: 'geojson' | 'esri' | 'authorized-inventory') => {
    setExporting(true);
    setExportError(null);
    try {
      const filters = {
        q: searchInput.trim() || undefined,
        comuna: comuna || undefined,
        barrio: barrio || undefined,
        estado: estadoFilter || undefined,
      };
      if (kind === 'geojson') {
        const blob = await apiClient.exportGeoJSON(token, filters);
        triggerDownload(blob, 'establecimientos-medellin.geojson');
      } else if (kind === 'esri') {
        const blob = await apiClient.exportEsriJSON(token, filters);
        triggerDownload(blob, 'establecimientos-medellin.esri.json');
      } else {
        const blob = await apiClient.exportAuthorizedInventory(token, filters);
        triggerDownload(blob, 'inventario-autorizado-medellin.geojson');
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'No se pudo completar la exportación.');
    } finally {
      setExporting(false);
    }
  };

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-establishments'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-arcgis-jobs'] }),
      queryClient.invalidateQueries({ queryKey: ['public-establishments'] }),
    ]);
  };

  function changeSection(next: string) {
    if (adminSection === 'accounts' && next !== 'accounts' && accountsLocked) return;
    if (adminSection === 'records') recordsScroll.current = window.scrollY;
    setAdminSection(next);
  }

  function viewCollector(id: string) {
    setCollectorId(id);
    focusAccountsAfterInspection.current = true;
    setInspectId(null);
    changeSection('accounts');
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink-primary">
      {/* Top Bar */}
      <header
        className="border-b border-border-subtle bg-surface px-4 pb-4 shadow-panel md:px-6"
        style={{ paddingTop: 'max(12px, var(--safe-top))' }}
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/50 hover:text-accent"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Explorar mapa</span>
            </button>
            <div className="min-w-0 sm:border-l sm:border-border-subtle sm:pl-4">
              <p className="text-xs font-semibold text-accent">Administración</p>
              <h1 className="font-display text-xl font-bold tracking-tight text-ink-primary sm:text-2xl">
                Inventario territorial
              </h1>
              <p className="text-xs text-ink-secondary">
                Sesión: {authSession.user.nombre} ({authSession.user.rol})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3 sm:border-t-0 sm:pt-0">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-subtle px-3.5 text-xs font-semibold text-ink-secondary hover:bg-muted hover:text-ink-primary"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Cambiar contraseña</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-subtle bg-muted px-3.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 p-4 md:p-6">
        <Tabs.Root value={adminSection} onValueChange={changeSection} activationMode="manual" className="space-y-4">
          <Tabs.List aria-label="Secciones administrativas" className="flex w-full items-stretch gap-1 overflow-x-auto rounded-xl border border-border-subtle bg-surface p-1 shadow-panel sm:w-fit">
            <Tabs.Trigger
              value="records"
              disabled={accountsLocked}
              className="min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-ink-secondary transition-[background-color,color,box-shadow] duration-200 hover:bg-muted data-[state=active]:bg-accent-soft data-[state=active]:text-accent data-[state=active]:shadow-sm sm:flex-none sm:px-4 sm:text-sm"
            >
              Establecimientos ({total})
            </Tabs.Trigger>
            <Tabs.Trigger
              ref={accountsTabRef}
              value="accounts"
              className="min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-ink-secondary transition-[background-color,color,box-shadow] duration-200 hover:bg-muted data-[state=active]:bg-accent-soft data-[state=active]:text-accent data-[state=active]:shadow-sm sm:flex-none sm:px-4 sm:text-sm"
            >
              Usuarios
            </Tabs.Trigger>
            <Tabs.Trigger
              value="arcgis"
              disabled={accountsLocked}
              className="min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-ink-secondary transition-[background-color,color,box-shadow] duration-200 hover:bg-muted data-[state=active]:bg-accent-soft data-[state=active]:text-accent data-[state=active]:shadow-sm sm:flex-none sm:px-4 sm:text-sm"
            >
              Integración ArcGIS ({jobs.length})
            </Tabs.Trigger>
            <Tabs.Trigger
              value="annex-b"
              disabled={accountsLocked}
              className="min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-ink-secondary transition-[background-color,color,box-shadow] duration-200 hover:bg-muted data-[state=active]:bg-accent-soft data-[state=active]:text-accent data-[state=active]:shadow-sm sm:flex-none sm:px-4 sm:text-sm"
            >
              Anexo B
            </Tabs.Trigger>
          </Tabs.List>

          {/* Anexo B (encuesta del actor): segunda fase, solo para los puntos que cumplen.
              Se conserva aquí, visible solo para el administrador, mientras se define si va en esta app o en otra. */}
          <Tabs.Content value="annex-b" className="geo-section-enter space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending-bg p-3.5 text-xs text-status-pending">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                El Anexo B se aplica en una segunda fase, solo a los puntos que cumplen según la priorización técnica. Por ahora queda guardado aquí y solo lo ve el administrador: los recolectores no lo ven en la ficha y estas respuestas no se guardan.
              </span>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-panel">
              <ActorSurveyPreview />
            </div>
          </Tabs.Content>

          <Tabs.Content value="accounts" className="geo-section-enter">
            <AdminCollectorAccounts key={token} token={token} selectedCollectorId={collectorId} onSelectCollector={setCollectorId}
              onClearSelection={() => setCollectorId(null)} onNavigationLock={setAccountsLocked} onInspectEstablishment={setInspectId} />
          </Tabs.Content>

          <Tabs.Content value="records" forceMount hidden={adminSection !== 'records'} className="geo-section-enter space-y-4 data-[state=inactive]:hidden">
            {/* Operational KPIs */}
            <section aria-label="Indicadores operativos" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border-subtle bg-border-subtle shadow-panel lg:grid-cols-4">
              <MetricCard
                label="Establecimientos activos"
                value={metricsQuery.data?.total_activos ?? null}
                sub={
                  (metricsQuery.data?.total_activos ?? 0) === 0 && (metricsQuery.data?.total_inactivos ?? 0) > 0
                    ? `${metricsQuery.data?.total_inactivos} inactivos: no se ven en el mapa público`
                    : `${metricsQuery.data?.total_inactivos ?? 0} inactivos`
                }
              />
              <MetricCard
                label="Registros recientes (7 días)"
                value={metricsQuery.data?.recientes_7_dias ?? null}
                sub="Caracterizados en campo"
              />
              <MetricCard
                label="Pendientes ArcGIS"
                value={metricsQuery.data?.pendientes_arcgis ?? null}
                sub="Etapa 2 en espera"
              />
              <MetricCard
                label="Errores de integración"
                value={metricsQuery.data?.errores_sync ?? null}
                sub="Requieren revisión"
                highlightError={(metricsQuery.data?.errores_sync ?? 0) > 0}
              />
            </section>

            {/* Territory Summary Strip */}
            {(metricsQuery.data?.por_territorio?.length ?? 0) > 0 && (
              <section className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-panel">
                <h2 className="section-underline mb-3 font-display text-sm font-semibold text-ink-primary">
                  Distribución por comuna o corregimiento
                </h2>
                <ul className="space-y-2.5">
                  {metricsQuery.data?.por_territorio.map((t) => {
                    const max = Math.max(...(metricsQuery.data?.por_territorio.map((x) => x.cantidad) ?? [1]), 1);
                    return (
                      <li key={t.comuna_codigo} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-xs sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                        <span className="min-w-0 truncate text-ink-primary">
                          <span className="mr-1.5 font-mono font-semibold text-accent">{t.comuna_codigo}</span>{t.comuna_nombre}
                        </span>
                        <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
                          <span className="geo-bar-grow block h-full rounded-full bg-brand-cta" style={{ width: `${Math.max((t.cantidad / max) * 100, 6)}%` }} />
                        </span>
                        <strong className="font-mono tabular-nums text-ink-primary">{t.cantidad}</strong>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {exporting && (
              <p role="status" className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-xs font-semibold text-ink-secondary">
                Preparando descarga de exportación...
              </p>
            )}
            {exportError && (
              <p role="alert" className="rounded-xl border border-status-error/30 bg-status-error-bg px-4 py-2.5 text-xs font-semibold text-status-error">
                {exportError}
              </p>
            )}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Exportaciones del inventario">
              <button
                type="button"
                disabled={exporting}
                aria-busy={exporting}
                onClick={() => void handleExport('authorized-inventory')}
                className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-accent hover:bg-accent-soft/40 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Exportar inventario autorizado</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                aria-busy={exporting}
                onClick={() => void handleExport('geojson')}
                className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5 text-brand-blue" aria-hidden="true" />
                <span>Exportar GeoJSON</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                aria-busy={exporting}
                onClick={() => void handleExport('esri')}
                className="geo-press inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-cyan hover:bg-accent-soft/40 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5 text-brand-cyan" aria-hidden="true" />
                <span>Exportar Esri JSON</span>
              </button>
            </div>
            {/* Filters & View Switcher */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-subtle bg-surface p-3 shadow-panel md:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Buscar por código, nombre o responsable
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-blue" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Ej. 1001 o Café..."
                    className="min-h-[42px] w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-base md:text-sm"
                  />
                </div>
              </div>

              <div className="lg:col-span-5">
                <TerritoryFilters
                  comunaCodigo={comuna}
                  barrioCodigo={barrio}
                  onComunaChange={setComuna}
                  onBarrioChange={setBarrio}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2 lg:col-span-3 lg:justify-end">
                <select
                  aria-label="Filtrar por estado"
                  value={estadoFilter}
                  onChange={(e) => setEstadoFilter(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-border-strong bg-surface px-3 text-base md:text-sm"
                >
                  <option value="">Todos</option>
                  <option value="activo">Activos</option>
                  <option value="inactivo">Inactivos</option>
                </select>

                <div className="inline-flex rounded-xl border border-border-subtle bg-canvas p-0.5">
                  <button
                    type="button"
                    onClick={() => setLayoutMode('table')}
                    aria-label="Vista en tabla"
                    aria-pressed={layoutMode === 'table'}
                    className={`geo-press flex min-h-10 min-w-10 items-center justify-center rounded-lg ${
                      layoutMode === 'table' ? 'bg-surface text-accent shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    <Table2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('map')}
                    aria-label="Vista en mapa"
                    aria-pressed={layoutMode === 'map'}
                    className={`geo-press flex min-h-10 min-w-10 items-center justify-center rounded-lg ${
                      layoutMode === 'map' ? 'bg-surface text-accent shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    <MapIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {layoutMode === 'map' ? (
              <div className="h-[520px] overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-panel">
                <CartographicMap
                  establishments={mapItems}
                  pendingCount={0}
                  comunaCodigo={comuna}
                  barrioCodigo={barrio}
                  hasBottomSheet={false}
                />
              </div>
            ) : isMobile ? (
              <div className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-panel">
                {items.length === 0 ? (
                  <div role={listQuery.isError ? 'alert' : 'status'} className="rounded-2xl border border-border-subtle bg-surface p-6 text-center text-sm text-ink-secondary">
                    {listEmptyText}
                  </div>
                ) : (
                  items.map((row) => (
                    <div
                      key={row.id}
                      className="space-y-2 px-2 py-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-accent">
                            {row.codigo}
                          </span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                            {resolveRowSector(row)}
                          </span>
                        </div>
                        <EstadoBadge estado={row.estado} />
                      </div>
                      <h3 className="font-display text-sm font-semibold text-ink-primary">{row.nombre}</h3>
                      <PrioritizationSummary row={row} />
                      <p className="text-xs text-ink-secondary">
                        Responsable: {resolveRowResponsible(row)} · Autoría: {resolveRowAuthor(row)}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {row.comuna_codigo} · {row.comuna_nombre}
                        {row.barrio_nombre ? ` / ${row.barrio_nombre}` : ''}
                      </p>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setInspectId(row.id)}
                          className="geo-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-border-strong px-3 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40 hover:text-accent"
                        >
                          <Eye className="h-3.5 w-3.5 text-brand-blue" />
                          <span>Inspeccionar evidencias</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface shadow-panel">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-border-subtle bg-muted text-xs font-semibold text-ink-secondary">
                    <tr>
                      <th className="px-3 py-3 lg:px-4">Código / Sector</th>
                      <th className="px-3 py-3 lg:px-4">Establecimiento</th>
                      <th className="px-3 py-3 lg:px-4">Responsable</th>
                      <th className="px-3 py-3 lg:px-4">Autoría</th>
                      <th className="px-3 py-3 lg:px-4">Territorio</th>
                      <th className="px-3 py-3 lg:px-4">Estado</th>
                      <th className="hidden px-4 py-3 lg:table-cell">Captura</th>
                      <th className="px-3 py-3 text-right lg:px-4">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-sm text-ink-secondary">
                          {listEmptyText}
                        </td>
                      </tr>
                    ) : (
                      items.map((row) => (
                        <tr key={row.id} className="transition-colors duration-150 hover:bg-accent-soft/30">
                          <td className="px-3 py-3 lg:px-4">
                            <span className="block font-mono text-xs font-semibold text-accent">
                              {row.codigo}
                            </span>
                            <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                              {resolveRowSector(row)}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-semibold text-ink-primary lg:px-4">
                            {row.nombre}
                            <PrioritizationSummary row={row} />
                          </td>
                          <td className="px-3 py-3 text-ink-secondary lg:px-4">
                            {resolveRowResponsible(row)}
                          </td>
                          <td className="px-3 py-3 text-xs text-ink-secondary lg:px-4">
                            {resolveRowAuthor(row)}
                          </td>
                          <td className="px-3 py-3 text-xs text-ink-secondary lg:px-4">
                            {row.comuna_codigo} · {row.comuna_nombre}
                            {row.barrio_nombre ? ` / ${row.barrio_nombre}` : ''}
                          </td>
                          <td className="px-3 py-3 lg:px-4">
                            <EstadoBadge estado={row.estado} />
                          </td>
                          <td className="hidden px-4 py-3 font-mono text-xs text-ink-secondary lg:table-cell">
                            {formatCaptureDate(row.fecha_captura)}
                          </td>
                          <td className="px-3 py-3 text-right lg:px-4">
                            <button
                              type="button"
                              onClick={() => setInspectId(row.id)}
                              className="geo-press inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border-strong px-2.5 text-xs font-semibold text-ink-primary hover:bg-muted"
                            >
                              <Eye className="h-3.5 w-3.5 text-accent" />
                              <span>Inspeccionar</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {listQuery.isError && (
              <button type="button" onClick={() => void listQuery.refetch()} className="geo-press min-h-11 rounded-full border border-border-strong px-4 text-xs font-semibold text-ink-primary hover:bg-muted">
                Reintentar
              </button>
            )}
            {total > PAGE_SIZE && (
              <nav aria-label="Páginas de establecimientos" className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-secondary tabular-nums">
                  Mostrando {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} de {total}
                </p>
                <div className="flex gap-2">
                  <button type="button" disabled={page === 0} onClick={() => setPage((n) => n - 1)} className="geo-press min-h-11 rounded-full border border-border-strong px-4 text-xs font-semibold text-ink-primary hover:bg-muted disabled:opacity-50">
                    Anterior
                  </button>
                  <button type="button" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((n) => n + 1)} className="geo-press min-h-11 rounded-full border border-border-strong px-4 text-xs font-semibold text-ink-primary hover:bg-muted disabled:opacity-50">
                    Siguiente
                  </button>
                </div>
              </nav>
            )}
          </Tabs.Content>

          <Tabs.Content value="arcgis" className="geo-section-enter space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending-bg p-3.5 text-xs text-status-pending">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                La integración real con ArcGIS Online permanece deshabilitada hasta recibir credenciales institucionales (Etapa 2). Los trabajos pendientes listados abajo conservan la trazabilidad lista para migración.
              </span>
            </div>

            <JobsSummary jobs={jobs} />
            {retryError && (
              <p role="alert" className="rounded-xl border border-status-error/30 bg-status-error-bg px-4 py-2.5 text-xs font-semibold text-status-error">
                {retryError}
              </p>
            )}

            {isMobile ? (
              <div className="space-y-2.5">
                {jobs.length === 0 ? (
                  <div role={jobsQuery.isError ? 'alert' : 'status'} className="rounded-2xl border border-border-subtle bg-surface p-6 text-center text-sm text-ink-secondary">
                    {jobsEmptyText}
                  </div>
                ) : (
                  jobs.map((job) => (
                    <div
                      key={job.id}
                      className="space-y-2 rounded-2xl border border-border-subtle bg-surface p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-accent">
                          {job.establecimiento_codigo}
                        </span>
                        <JobStatus estado={job.estado} />
                      </div>
                      <h3 className="font-display text-sm font-semibold text-ink-primary">
                        {job.establecimiento_nombre}
                      </h3>
                      <p className="font-mono text-xs text-ink-secondary">
                        Destino: {job.destino} · Intentos: {job.intentos}
                      </p>
                      {job.ultimo_error && (
                        <p className="rounded-lg bg-status-error-bg px-2.5 py-1.5 text-xs font-semibold text-status-error">
                          {job.ultimo_error}
                        </p>
                      )}
                      {canRetryJob(job) && (
                        <button
                          type="button"
                          disabled={retryingJob !== null}
                          aria-busy={retryingJob === job.id}
                          onClick={() => void retryJob(job.id)}
                          className="geo-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-border-strong text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40 disabled:opacity-60"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                          <span>Reencolar</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface shadow-panel">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-border-subtle bg-muted text-xs font-semibold text-ink-secondary">
                    <tr>
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Establecimiento</th>
                      <th className="px-4 py-3">Destino</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3">Intentos</th>
                      <th className="px-4 py-3">Último error</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {jobs.length === 0 && (
                      <tr>
                        <td colSpan={7} role={jobsQuery.isError ? 'alert' : 'status'} className="px-4 py-8 text-center text-sm text-ink-secondary">
                          {jobsEmptyText}
                        </td>
                      </tr>
                    )}
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-accent">
                          {job.establecimiento_codigo}
                        </td>
                        <td className="px-4 py-3">{job.establecimiento_nombre}</td>
                        <td className="px-4 py-3 font-mono text-xs">{job.destino}</td>
                        <td className="px-4 py-3"><JobStatus estado={job.estado} /></td>
                        <td className="px-4 py-3 font-mono text-xs">{job.intentos}</td>
                        <td className="px-4 py-3 text-xs text-status-error">
                          {job.ultimo_error ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canRetryJob(job) ? (
                            <button
                              type="button"
                              disabled={retryingJob !== null}
                              aria-busy={retryingJob === job.id}
                              onClick={() => void retryJob(job.id)}
                              className="geo-press inline-flex min-h-[36px] items-center gap-1 rounded-full border border-border-strong px-3 text-xs font-semibold hover:border-brand-blue hover:bg-accent-soft/40 disabled:opacity-60"
                            >
                              <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                              <span>Reencolar</span>
                            </button>
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tabs.Content>
        </Tabs.Root>
      </main>

      <AdminDetailDrawer
        establishmentId={inspectId}
        token={token}
        onClose={() => setInspectId(null)}
        onUpdated={refreshAll}
        onViewCollector={adminSection === 'records' ? viewCollector : undefined}
      />
    </div>
  );
}

const JOB_TONES: Record<string, string> = {
  pendiente: 'bg-status-pending-bg text-status-pending',
  procesando: 'bg-status-syncing-bg text-status-syncing',
  completado: 'bg-status-synced-bg text-status-synced',
  fallido: 'bg-status-error-bg text-status-error',
};

// Reencolar solo tiene sentido si el trabajo falló o ya se intentó sin éxito.
function canRetryJob(job: { estado: string; intentos: number }): boolean {
  return job.estado === 'fallido' || (job.estado === 'pendiente' && job.intentos > 0);
}

function EstadoBadge({ estado }: { estado: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${
        estado === 'activo' ? 'bg-status-synced-bg text-status-synced' : 'bg-status-offline-bg text-status-offline'
      }`}
    >
      {estado}
    </span>
  );
}

function JobStatus({ estado }: { estado: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${JOB_TONES[estado] ?? 'bg-muted text-ink-primary'}`}>{estado}</span>;
}

function JobsSummary({ jobs }: { jobs: { estado: string }[] }) {
  const count = (estado: string) => jobs.filter((job) => job.estado === estado).length;
  const steps = [['pendiente', 'En espera', 'bg-status-pending'], ['procesando', 'Procesando', 'bg-status-syncing'], ['completado', 'Migrados', 'bg-status-synced'], ['fallido', 'Con error', 'bg-status-error']] as const;
  return (
    <section aria-label="Estado de la migración" className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-panel">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="section-underline font-display text-sm font-semibold">Estado de la migración</h2>
        <span className="text-xs text-ink-secondary">{count('completado')} de {jobs.length} migrados</span>
      </div>
      <div aria-hidden="true" className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted">
        {steps.map(([estado, , tone]) => count(estado) > 0 && (
          <span key={estado} className={`geo-bar-grow h-full ${tone}`} style={{ width: `${(count(estado) / jobs.length) * 100}%` }} />
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {steps.map(([estado, label, tone]) => (
          <div key={estado} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${tone}`} />
            <dt className="text-xs text-ink-secondary">{label}</dt>
            <dd className="ml-auto font-mono text-sm font-semibold tabular-nums sm:ml-1">{count(estado)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function MetricCard({
  label,
  value,
  sub,
  highlightError = false,
}: {
  label: string;
  value: number | null;
  sub: string;
  highlightError?: boolean;
}) {
  return (
    <div className="geo-panel-hover min-w-0 border-t-2 border-transparent bg-surface px-3 py-3 transition-colors hover:border-brand-blue sm:px-4 sm:py-4">
      <span className="block text-xs font-semibold text-ink-secondary">{label}</span>
      <span
        className={`mt-1 block font-display text-2xl font-bold tabular-nums ${
          highlightError ? 'text-status-error' : 'text-ink-primary'
        }`}
      >
        {value ?? '—'}
      </span>
      <span className="mt-0.5 block text-xs text-ink-muted">{sub}</span>
    </div>
  );
}
