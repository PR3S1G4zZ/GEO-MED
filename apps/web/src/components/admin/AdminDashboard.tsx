import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Tabs from '@radix-ui/react-tabs';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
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
import { AdminDetailDrawer } from './AdminDetailDrawer';
import type { PublicEstablishment } from '../../types/establishment';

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
  const setAuthSession = useAppStore((s) => s.setAuthSession);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);

  const [search, setSearch] = useState('');
  const [comuna, setComuna] = useState('');
  const [barrio, setBarrio] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'map'>('table');
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const token = authSession?.token ?? '';
  const isAdmin = authSession?.user.rol === 'administrador';

  const metricsQuery = useQuery({
    queryKey: ['admin-metrics', token],
    queryFn: () => apiClient.fetchAdminMetrics(token),
    enabled: isAdmin && Boolean(token),
  });

  const listQuery = useQuery({
    queryKey: ['admin-establishments', token, search, comuna, barrio, estadoFilter],
    queryFn: () =>
      apiClient.fetchAdminEstablishments(token, {
        q: search || undefined,
        comuna: comuna || undefined,
        barrio: barrio || undefined,
        estado: estadoFilter || undefined,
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
              className="min-h-[42px] rounded-xl border border-border-strong px-4 text-sm font-semibold text-ink-primary"
            >
              Volver al mapa
            </button>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="min-h-[42px] rounded-xl bg-accent px-4 text-sm font-semibold text-white"
            >
              Iniciar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const items = listQuery.data?.items ?? [];
  const mapItems: PublicEstablishment[] = items.map((i) => ({
    ...i,
    sync_state: 'synced',
  }));

  const handleExport = async (kind: 'geojson' | 'esri') => {
    setExporting(true);
    try {
      const filters = {
        q: search || undefined,
        comuna: comuna || undefined,
        barrio: barrio || undefined,
        estado: estadoFilter || undefined,
      };
      if (kind === 'geojson') {
        const blob = await apiClient.exportGeoJSON(token, filters);
        triggerDownload(blob, 'establecimientos-medellin.geojson');
      } else {
        const blob = await apiClient.exportEsriJSON(token, filters);
        triggerDownload(blob, 'establecimientos-medellin.esri.json');
      }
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

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink-primary">
      <div className="h-1 w-full bg-brand-accent" aria-hidden="true" />
      {/* Top Bar */}
      <header
        className="border-b border-border-subtle bg-surface px-4 py-3 md:px-6"
        style={{ paddingTop: 'max(12px, var(--safe-top))' }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/50 hover:text-accent"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Explorar mapa</span>
            </button>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-ink-primary">
                Inventario territorial
              </h1>
              <p className="text-xs text-ink-secondary">
                Sesión: {authSession.user.nombre} ({authSession.user.rol})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport('geojson')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40"
            >
              <Download className="h-3.5 w-3.5 text-brand-blue" />
              <span>Exportar GeoJSON</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport('esri')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-cyan hover:bg-accent-soft/40"
            >
              <Download className="h-3.5 w-3.5 text-brand-cyan" />
              <span>Exportar Esri JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthSession(null);
                setViewMode('explore');
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border-subtle bg-muted px-3.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 p-4 md:p-6">
        {/* Operational KPIs */}
        <section aria-label="Indicadores operativos" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Establecimientos activos"
            value={metricsQuery.data?.total_activos ?? 0}
            sub={`${metricsQuery.data?.total_inactivos ?? 0} inactivos`}
            accentClass="border-t-brand-blue"
          />
          <MetricCard
            label="Registros recientes (7 días)"
            value={metricsQuery.data?.recientes_7_dias ?? 0}
            sub="Caracterizados en campo"
            accentClass="border-t-brand-cyan"
          />
          <MetricCard
            label="Pendientes ArcGIS"
            value={metricsQuery.data?.pendientes_arcgis ?? 0}
            sub="Etapa 2 en espera"
            accentClass="border-t-brand-orange"
          />
          <MetricCard
            label="Errores de integración"
            value={metricsQuery.data?.errores_sync ?? 0}
            sub="Requieren revisión"
            highlightError={(metricsQuery.data?.errores_sync ?? 0) > 0}
            accentClass="border-t-brand-purple"
          />
        </section>

        {/* Territory Summary Strip */}
        {(metricsQuery.data?.por_territorio?.length ?? 0) > 0 && (
          <section className="rounded-2xl border border-border-subtle bg-surface p-4">
            <h2 className="section-underline mb-3 font-display text-sm font-semibold text-ink-primary">
              Distribución por comuna o corregimiento
            </h2>
            <div className="flex flex-wrap gap-2">
              {metricsQuery.data?.por_territorio.map((t) => (
                <span
                  key={t.comuna_codigo}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 py-1 text-xs"
                >
                  <span className="font-mono font-semibold text-accent">{t.comuna_codigo}</span>
                  <span className="text-ink-primary">{t.comuna_nombre}</span>
                  <strong className="font-mono text-ink-primary">{t.cantidad}</strong>
                </span>
              ))}
            </div>
          </section>
        )}

        <Tabs.Root defaultValue="records" className="space-y-4">
          <Tabs.List className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-border-subtle bg-surface p-1">
            <Tabs.Trigger
              value="records"
              className="rounded-xl px-4 py-2 text-sm font-semibold text-ink-secondary data-[state=active]:bg-brand-cta data-[state=active]:text-white"
            >
              Establecimientos ({items.length})
            </Tabs.Trigger>
            <Tabs.Trigger
              value="arcgis"
              className="rounded-xl px-4 py-2 text-sm font-semibold text-ink-secondary data-[state=active]:bg-brand-cta data-[state=active]:text-white"
            >
              Integración ArcGIS ({jobsQuery.data?.items?.length ?? 0})
            </Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content value="records" className="space-y-4">
            {/* Filters & View Switcher */}
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border-subtle bg-surface p-4 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Buscar por código, nombre o responsable
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-blue" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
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
                    className={`rounded-lg p-2 ${
                      layoutMode === 'table' ? 'bg-surface text-accent shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    <Table2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('map')}
                    aria-label="Vista en mapa"
                    className={`rounded-lg p-2 ${
                      layoutMode === 'map' ? 'bg-surface text-accent shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    <MapIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {layoutMode === 'map' ? (
              <div className="h-[520px] overflow-hidden rounded-2xl border border-border-subtle bg-surface">
                <CartographicMap
                  establishments={mapItems}
                  pendingCount={0}
                  demoMode={false}
                  comunaCodigo={comuna}
                  barrioCodigo={barrio}
                  hasBottomSheet={false}
                />
              </div>
            ) : isMobile ? (
              <div className="space-y-2.5">
                {items.length === 0 ? (
                  <div className="rounded-2xl border border-border-subtle bg-surface p-6 text-center text-sm text-ink-secondary">
                    No hay establecimientos que coincidan con los filtros actuales.
                  </div>
                ) : (
                  items.map((row) => (
                    <div
                      key={row.id}
                      className="space-y-2 rounded-2xl border border-border-subtle border-b-2 border-b-brand-cyan/70 bg-surface p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-accent">
                          {row.codigo}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                            row.estado === 'activo'
                              ? 'bg-status-synced-bg text-status-synced'
                              : 'bg-status-offline-bg text-status-offline'
                          }`}
                        >
                          {row.estado}
                        </span>
                      </div>
                      <h3 className="font-display text-sm font-semibold text-ink-primary">{row.nombre}</h3>
                      <p className="text-xs text-ink-secondary">
                        Responsable: <strong className="text-ink-primary">{row.responsable}</strong>
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {row.comuna_codigo} · {row.comuna_nombre}
                        {row.barrio_nombre ? ` / ${row.barrio_nombre}` : ''}
                      </p>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setInspectId(row.id)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-border-strong px-3 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40 hover:text-accent"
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
              <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-border-subtle bg-muted text-xs font-semibold text-ink-secondary">
                    <tr>
                      <th className="px-3 py-3 lg:px-4">Código</th>
                      <th className="px-3 py-3 lg:px-4">Establecimiento</th>
                      <th className="px-3 py-3 lg:px-4">Responsable</th>
                      <th className="px-3 py-3 lg:px-4">Territorio</th>
                      <th className="px-3 py-3 lg:px-4">Estado</th>
                      <th className="hidden px-4 py-3 lg:table-cell">Captura</th>
                      <th className="px-3 py-3 text-right lg:px-4">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-secondary">
                          No hay establecimientos que coincidan con los filtros actuales.
                        </td>
                      </tr>
                    ) : (
                      items.map((row) => (
                        <tr key={row.id} className="hover:bg-canvas/70">
                          <td className="px-3 py-3 font-mono text-xs font-semibold text-accent lg:px-4">
                            {row.codigo}
                          </td>
                          <td className="px-3 py-3 font-semibold text-ink-primary lg:px-4">
                            {row.nombre}
                          </td>
                          <td className="px-3 py-3 text-ink-secondary lg:px-4">
                            {row.responsable}
                          </td>
                          <td className="px-3 py-3 text-xs text-ink-secondary lg:px-4">
                            {row.comuna_codigo} · {row.comuna_nombre}
                            {row.barrio_nombre ? ` / ${row.barrio_nombre}` : ''}
                          </td>
                          <td className="px-3 py-3 lg:px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                row.estado === 'activo'
                                  ? 'text-ink-secondary'
                                  : 'text-status-offline'
                              }`}
                            >
                              {row.estado}
                            </span>
                          </td>
                          <td className="hidden px-4 py-3 font-mono text-xs text-ink-secondary lg:table-cell">
                            {new Date(row.fecha_captura).toLocaleDateString('es-CO')}
                          </td>
                          <td className="px-3 py-3 text-right lg:px-4">
                            <button
                              type="button"
                              onClick={() => setInspectId(row.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border-strong px-2.5 text-xs font-semibold text-ink-primary hover:bg-muted"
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
          </Tabs.Content>

          <Tabs.Content value="arcgis" className="space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending-bg p-3.5 text-xs text-status-pending">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                La integración real con ArcGIS Online permanece deshabilitada hasta recibir credenciales institucionales (Etapa 2). Los trabajos pendientes listados abajo conservan la trazabilidad lista para migración.
              </span>
            </div>

            {isMobile ? (
              <div className="space-y-2.5">
                {(jobsQuery.data?.items ?? []).length === 0 ? (
                  <div className="rounded-2xl border border-border-subtle bg-surface p-6 text-center text-sm text-ink-secondary">
                    No hay trabajos de integración pendientes.
                  </div>
                ) : (
                  (jobsQuery.data?.items ?? []).map((job) => (
                    <div
                      key={job.id}
                      className="space-y-2 rounded-2xl border border-border-subtle bg-surface p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-accent">
                          {job.establecimiento_codigo}
                        </span>
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-ink-primary">
                          {job.estado}
                        </span>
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
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.retrySyncJob(job.id, token);
                          await refreshAll();
                        }}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-border-strong text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                        <span>Reencolar</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface">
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
                    {(jobsQuery.data?.items ?? []).map((job) => (
                      <tr key={job.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-accent">
                          {job.establecimiento_codigo}
                        </td>
                        <td className="px-4 py-3">{job.establecimiento_nombre}</td>
                        <td className="px-4 py-3 font-mono text-xs">{job.destino}</td>
                        <td className="px-4 py-3 text-xs font-semibold">{job.estado}</td>
                        <td className="px-4 py-3 font-mono text-xs">{job.intentos}</td>
                        <td className="px-4 py-3 text-xs text-status-error">
                          {job.ultimo_error ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiClient.retrySyncJob(job.id, token);
                              await refreshAll();
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-border-strong px-3 text-xs font-semibold hover:border-brand-blue hover:bg-accent-soft/40"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                            <span>Reencolar</span>
                          </button>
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
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  highlightError = false,
  accentClass = 'border-t-brand-blue',
}: {
  label: string;
  value: number;
  sub: string;
  highlightError?: boolean;
  accentClass?: string;
}) {
  return (
    <div className={`rounded-2xl border border-border-subtle border-t-4 bg-surface p-4 ${highlightError ? 'border-t-status-error' : accentClass}`}>
      <span className="block text-xs font-semibold text-ink-secondary">{label}</span>
      <span
        className={`mt-1 block font-display text-2xl font-bold tabular-nums ${
          highlightError ? 'text-status-error' : 'text-ink-primary'
        }`}
      >
        {value}
      </span>
      <span className="mt-0.5 block text-xs text-ink-muted">{sub}</span>
    </div>
  );
}
