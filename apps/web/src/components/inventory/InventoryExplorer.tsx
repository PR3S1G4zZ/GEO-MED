import { useEffect, useMemo, useState } from 'react';
import { Camera, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import {
  INVENTORY_SECTOR_CODES,
  INVENTORY_SECTOR_LABELS,
  type InventoryAccesibilidadDetalle,
  type InventoryClassification,
  type InventoryGpsCapture,
  type InventoryOperacionDetalle,
  type InventoryPrioritizationDraftScores,
  type InventoryPrioritizationResult,
  type InventoryExplorerRecord as LocalInventoryExplorerRecord,
  type InventorySectorCode,
  type InventorySeguridadDetalle,
  type InventoryServiciosDetalle,
  type InventorySostenibilidadDetalle,
} from '../../types/inventory';
import type { PublicEstablishment } from '../../types/establishment';

/** A deliberately public-safe view model. Address and cover are provided only when authorized. */
export interface InventoryViewerItem {
  id: string;
  codigo?: string;
  sector_codigo: InventorySectorCode | null;
  ruta?: string | null;
  subruta?: string | null;
  tipo: string;
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  /** Only set by the integration layer after applying the address disclosure rule. */
  direccion_autorizada?: string | null;
  comuna_nombre?: string | null;
  barrio_nombre?: string | null;
  gps?: InventoryGpsCapture | null;
  priorizacion?: InventoryPrioritizationDraftScores | null;
  priorizacion_resultado?: InventoryPrioritizationResult | null;
  foto_portada_blob?: Blob | null;
  foto_portada_url?: string | null;
  /** Public-safe structured/legacy operational summary (only populated for local owner records). */
  operacion?: string | null;
  operacion_detalle?: InventoryOperacionDetalle | null;
  servicios?: string | null;
  servicios_detalle?: InventoryServiciosDetalle | null;
  accesibilidad?: string | null;
  accesibilidad_detalle?: InventoryAccesibilidadDetalle | null;
  seguridad?: string | null;
  seguridad_detalle?: InventorySeguridadDetalle | null;
  sostenibilidad?: string | null;
  sostenibilidad_detalle?: InventorySostenibilidadDetalle | null;
}

type InventorySortOption = 'default' | 'score_desc' | 'score_asc' | 'name_asc';

export function isInventorySectorCode(value: unknown): value is InventorySectorCode {
  return typeof value === 'string' && (INVENTORY_SECTOR_CODES as readonly string[]).includes(value);
}

/** Project the remote public establishment response through an explicit safe field allowlist. */
export function toPublicInventoryViewerItem(record: PublicEstablishment): InventoryViewerItem | null {
  if (!record || !record.id || !record.nombre?.trim()) return null;

  const sectorCodigo = isInventorySectorCode(record.sector_codigo) ? record.sector_codigo : null;
  const hasValidCoordinates = Number.isFinite(record.latitud) && Number.isFinite(record.longitud)
    && record.latitud >= -90 && record.latitud <= 90
    && record.longitud >= -180 && record.longitud <= 180
    && !(record.latitud === 0 && record.longitud === 0);
  const hasValidCaptureDate = typeof record.fecha_captura === 'string'
    && record.fecha_captura.trim().length > 0
    && Number.isFinite(Date.parse(record.fecha_captura));
  const gps = hasValidCoordinates && Number.isFinite(record.precision_gps) && record.precision_gps >= 0 && hasValidCaptureDate
    ? {
        latitud: record.latitud,
        longitud: record.longitud,
        precision_gps: record.precision_gps,
        metodo: 'web_geolocation' as const,
        fecha_captura: record.fecha_captura,
      }
    : null;

  const mediaCandidate = record as PublicEstablishment & {
    foto_portada_url?: string | null;
    thumbnail_url?: string | null;
  };

  return {
    id: record.id.toLowerCase(),
    codigo: record.codigo,
    sector_codigo: sectorCodigo,
    tipo: record.tipo?.trim() || (sectorCodigo ? 'Ficha de inventario' : 'Establecimiento'),
    nombre: record.nombre,
    ruta: record.ruta ?? null,
    subruta: record.subruta ?? null,
    comuna_nombre: record.comuna_nombre ?? null,
    barrio_nombre: record.barrio_nombre ?? null,
    gps,
    foto_portada_url:
      mediaCandidate.foto_portada_url ??
      mediaCandidate.thumbnail_url ??
      record.miniatura_url ??
      record.fotografia_url ??
      null,
  };
}

/** Maps a local record into the viewer only after the caller supplies its approved address string. */
export function toInventoryViewerItem(
  record: LocalInventoryExplorerRecord,
  authorizedAddress: string | null
): InventoryViewerItem {
  const safeExtra = record as LocalInventoryExplorerRecord & {
    operacion?: string | null;
    operacion_detalle?: InventoryOperacionDetalle | null;
    servicios?: string | null;
    servicios_detalle?: InventoryServiciosDetalle | null;
    accesibilidad?: string | null;
    accesibilidad_detalle?: InventoryAccesibilidadDetalle | null;
    seguridad?: string | null;
    seguridad_detalle?: InventorySeguridadDetalle | null;
    sostenibilidad?: string | null;
    sostenibilidad_detalle?: InventorySostenibilidadDetalle | null;
  };

  return {
    id: record.id.toLowerCase(),
    codigo: record.codigo,
    sector_codigo: isInventorySectorCode(record.sector_codigo) ? record.sector_codigo : null,
    ruta: record.ruta,
    subruta: record.subruta,
    tipo: record.tipo ?? 'Ficha de inventario',
    nombre: record.nombre,
    descripcion: record.descripcion,
    categoria: record.categoria,
    direccion_autorizada: authorizedAddress,
    comuna_nombre: record.comuna_nombre,
    barrio_nombre: record.barrio_nombre,
    gps: record.gps,
    priorizacion: record.priorizacion,
    priorizacion_resultado: record.priorizacion_resultado,
    foto_portada_blob: record.fotografias.find((photo) => photo.orden === 1)?.blob ?? null,
    ...('operacion' in safeExtra ? { operacion: safeExtra.operacion ?? null } : {}),
    ...('operacion_detalle' in safeExtra ? { operacion_detalle: safeExtra.operacion_detalle ?? null } : {}),
    ...('servicios' in safeExtra ? { servicios: safeExtra.servicios ?? null } : {}),
    ...('servicios_detalle' in safeExtra ? { servicios_detalle: safeExtra.servicios_detalle ?? null } : {}),
    ...('accesibilidad' in safeExtra ? { accesibilidad: safeExtra.accesibilidad ?? null } : {}),
    ...('accesibilidad_detalle' in safeExtra ? { accesibilidad_detalle: safeExtra.accesibilidad_detalle ?? null } : {}),
    ...('seguridad' in safeExtra ? { seguridad: safeExtra.seguridad ?? null } : {}),
    ...('seguridad_detalle' in safeExtra ? { seguridad_detalle: safeExtra.seguridad_detalle ?? null } : {}),
    ...('sostenibilidad' in safeExtra ? { sostenibilidad: safeExtra.sostenibilidad ?? null } : {}),
    ...('sostenibilidad_detalle' in safeExtra ? { sostenibilidad_detalle: safeExtra.sostenibilidad_detalle ?? null } : {}),
  };
}

export interface InventoryExplorerProps {
  records: InventoryViewerItem[];
  selectedId?: string | null;
  onSelect?: (record: InventoryViewerItem) => void;
  onCenterMap?: (record: InventoryViewerItem) => void;
  /** The parent can feed this same filtered set to the map pin layer. */
  onFilteredRecordsChange?: (records: InventoryViewerItem[]) => void;
}

export function InventoryExplorer({ records, selectedId = null, onSelect, onCenterMap, onFilteredRecordsChange }: InventoryExplorerProps) {
  const [query, setQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState<InventorySectorCode | ''>('');
  const [routeFilter, setRouteFilter] = useState('');
  const [subrouteFilter, setSubrouteFilter] = useState('');
  const [comunaFilter, setComunaFilter] = useState('');
  const [minimumScore, setMinimumScore] = useState('');
  const [sortBy, setSortBy] = useState<InventorySortOption>('default');

  const routes = useMemo(
    () => Array.from(new Set(records.map((record) => record.ruta?.trim()).filter((route): route is string => Boolean(route))))
      .sort((a, b) => a.localeCompare(b, 'es')),
    [records]
  );

  const subroutes = useMemo(
    () => Array.from(new Set(records
      .filter((record) => !routeFilter || record.ruta === routeFilter)
      .map((record) => record.subruta?.trim())
      .filter((subroute): subroute is string => Boolean(subroute))))
      .sort((a, b) => a.localeCompare(b, 'es')),
    [records, routeFilter]
  );

  const comunas = useMemo(
    () => Array.from(new Set(records.map((record) => record.comuna_nombre?.trim()).filter((comuna): comuna is string => Boolean(comuna))))
      .sort((a, b) => a.localeCompare(b, 'es')),
    [records]
  );

  useEffect(() => {
    if (subrouteFilter && !subroutes.includes(subrouteFilter)) setSubrouteFilter('');
  }, [subrouteFilter, subroutes]);

  useEffect(() => {
    if (comunaFilter && !comunas.includes(comunaFilter)) setComunaFilter('');
  }, [comunaFilter, comunas]);

  const parsedThreshold = minimumScore.trim() ? Number(minimumScore.trim().replace(',', '.')) : null;
  const invalidThreshold = parsedThreshold !== null && (!Number.isFinite(parsedThreshold) || parsedThreshold < 0 || parsedThreshold > 100);
  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('es');
    const matched = records.filter((record) => {
      if (sectorFilter && record.sector_codigo !== sectorFilter) return false;
      if (routeFilter && record.ruta !== routeFilter) return false;
      if (subrouteFilter && record.subruta !== subrouteFilter) return false;
      if (comunaFilter && (record.comuna_nombre?.trim() ?? '') !== comunaFilter) return false;
      const score = record.priorizacion_resultado?.puntaje_total;
      if (
        parsedThreshold !== null &&
        !invalidThreshold &&
        (typeof score !== 'number' || !Number.isFinite(score) || score < parsedThreshold)
      ) {
        return false;
      }
      if (normalizedQuery) {
        const searchable = [
          record.codigo,
          record.nombre,
          record.tipo,
          record.ruta,
          record.subruta,
          record.direccion_autorizada,
          record.comuna_nombre,
          record.barrio_nombre,
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('es');
        if (!searchable.includes(normalizedQuery)) return false;
      }
      return true;
    });

    if (sortBy === 'default') return matched;

    return [...matched].sort((left, right) => {
      if (sortBy === 'name_asc') {
        return (left.nombre ?? '').localeCompare(right.nombre ?? '', 'es');
      }
      const leftScore = left.priorizacion_resultado?.puntaje_total;
      const rightScore = right.priorizacion_resultado?.puntaje_total;
      const leftHasScore = typeof leftScore === 'number' && Number.isFinite(leftScore);
      const rightHasScore = typeof rightScore === 'number' && Number.isFinite(rightScore);
      if (sortBy === 'score_desc') {
        const lVal = leftHasScore ? leftScore : -Infinity;
        const rVal = rightHasScore ? rightScore : -Infinity;
        if (rVal !== lVal) return rVal - lVal;
      } else {
        const lVal = leftHasScore ? leftScore : Infinity;
        const rVal = rightHasScore ? rightScore : Infinity;
        if (lVal !== rVal) return lVal - rVal;
      }
      return (left.nombre ?? '').localeCompare(right.nombre ?? '', 'es');
    });
  }, [records, query, sectorFilter, routeFilter, subrouteFilter, comunaFilter, parsedThreshold, invalidThreshold, sortBy]);

  useEffect(() => {
    onFilteredRecordsChange?.(filteredRecords);
  }, [filteredRecords, onFilteredRecordsChange]);

  const clearFilters = () => {
    setQuery('');
    setSectorFilter('');
    setRouteFilter('');
    setSubrouteFilter('');
    setComunaFilter('');
    setMinimumScore('');
    setSortBy('default');
  };
  const hasFilters = Boolean(
    query || sectorFilter || routeFilter || subrouteFilter || comunaFilter || minimumScore || sortBy !== 'default'
  );

  return (
    <section aria-label="Explorador de inventario territorial" className="flex min-h-0 flex-col bg-surface">
      <header className="shrink-0 border-b border-border-subtle p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-ink-primary">Inventario territorial</h2>
            <p aria-live="polite" aria-atomic="true" className="mt-0.5 text-xs text-ink-secondary">{filteredRecords.length} {filteredRecords.length === 1 ? 'ficha' : 'fichas'}</p>
          </div>
          <SlidersHorizontal className="mt-1 h-4 w-4 shrink-0 text-brand-blue" aria-hidden="true" />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-blue" aria-hidden="true" />
            <label className="sr-only" htmlFor="inventory-search">Buscar fichas por nombre, ruta o dirección</label>
            <input id="inventory-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre, código, ruta o dirección" className="min-h-11 w-full rounded-xl border border-border-strong bg-canvas pl-9 pr-3 text-base text-ink-primary placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue md:text-sm" />
          </div>
          <div>
            <label htmlFor="inventory-filter-sector" className="mb-1 block text-xs font-semibold text-ink-secondary">Sector</label>
            <select id="inventory-filter-sector" value={sectorFilter} onChange={(event) => setSectorFilter(event.target.value as InventorySectorCode | '')} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <option value="">Todos los sectores</option>
              {INVENTORY_SECTOR_CODES.map((sector) => <option key={sector} value={sector}>{INVENTORY_SECTOR_LABELS[sector]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="inventory-filter-route" className="mb-1 block text-xs font-semibold text-ink-secondary">Ruta</label>
            <select id="inventory-filter-route" value={routeFilter} onChange={(event) => setRouteFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <option value="">Todas las rutas</option>
              {routes.map((route) => <option key={route} value={route}>{route}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="inventory-filter-subroute" className="mb-1 block text-xs font-semibold text-ink-secondary">Subruta</label>
            <select id="inventory-filter-subroute" value={subrouteFilter} onChange={(event) => setSubrouteFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <option value="">Todas las subrutas</option>
              {subroutes.map((subroute) => <option key={subroute} value={subroute}>{subroute}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="inventory-filter-comuna" className="mb-1 block text-xs font-semibold text-ink-secondary">Comuna</label>
            <select id="inventory-filter-comuna" value={comunaFilter} onChange={(event) => setComunaFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <option value="">Todas las comunas</option>
              {comunas.map((comuna) => <option key={comuna} value={comuna}>{comuna}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="inventory-filter-score" className="mb-1 block text-xs font-semibold text-ink-secondary">Puntaje mínimo de priorización</label>
            <input id="inventory-filter-score" type="text" inputMode="decimal" value={minimumScore} onChange={(event) => setMinimumScore(event.target.value)} placeholder="0–100" aria-invalid={invalidThreshold} aria-describedby={invalidThreshold ? 'inventory-filter-score-error' : undefined} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base text-ink-primary placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue md:text-sm" />
            {invalidThreshold && <p id="inventory-filter-score-error" role="alert" className="mt-1 text-xs font-semibold text-status-error">Ingresa un valor entre 0 y 100.</p>}
          </div>
          <div>
            <label htmlFor="inventory-sort" className="mb-1 block text-xs font-semibold text-ink-secondary">Ordenar por</label>
            <select id="inventory-sort" value={sortBy} onChange={(event) => setSortBy(event.target.value as InventorySortOption)} className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <option value="default">Orden registrado</option>
              <option value="score_desc">Mayor puntaje</option>
              <option value="score_asc">Menor puntaje</option>
              <option value="name_asc">Nombre (A–Z)</option>
            </select>
          </div>
        </div>
        {hasFilters && <button type="button" onClick={clearFilters} className="mt-2 min-h-11 rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">Limpiar filtros</button>}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border-subtle">
        {filteredRecords.length === 0 ? (
          <div className="p-5">
            <p className="text-sm font-semibold text-ink-primary">Sin fichas en esta vista</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">Ajusta la búsqueda o limpia los filtros para revisar otras rutas.</p>
          </div>
        ) : filteredRecords.map((record) => (
          <InventoryCard
            key={record.id}
            record={record}
            selected={selectedId === record.id}
            onSelect={() => onSelect?.(record)}
            onCenterMap={onCenterMap ? () => onCenterMap(record) : undefined}
          />
        ))}
      </div>
    </section>
  );
}

function InventoryCard({ record, selected, onSelect, onCenterMap }: { record: InventoryViewerItem; selected: boolean; onSelect: () => void; onCenterMap?: () => void }) {
  const result = record.priorizacion_resultado;
  const routeSummary = [record.ruta, record.subruta].filter(Boolean).join(' · ');
  const sectorLabel = record.sector_codigo ? INVENTORY_SECTOR_LABELS[record.sector_codigo] : 'Sin ruta asignada';
  const showCodeBadge =
    record.sector_codigo === null &&
    Boolean(record.codigo && record.codigo !== 'PEND' && record.codigo !== 'BORR');

  return (
    <article className={`p-3 transition ${selected ? 'bg-accent-soft/70' : 'hover:bg-canvas'}`}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="grid min-h-24 w-full grid-cols-[88px_minmax(0,1fr)] gap-3 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
        <InventoryCoverPhoto blob={record.foto_portada_blob ?? null} url={record.foto_portada_url ?? null} alt={`Foto de portada de ${record.nombre}`} />
        <span className="min-w-0 py-1">
          <span className="block truncate text-sm font-semibold text-ink-primary">{record.nombre}</span>
          <span className="mt-0.5 block text-xs text-ink-secondary">{record.tipo}{record.categoria ? ` · ${record.categoria}` : ''}</span>
          {(routeSummary || record.sector_codigo !== null) && (
            <span className="mt-1 block truncate text-xs text-ink-secondary">{routeSummary || 'Ruta por definir'}</span>
          )}
          {record.direccion_autorizada && <span className="mt-1 block truncate text-xs font-medium text-ink-primary">{record.direccion_autorizada}</span>}
          <span className="mt-1 block truncate text-[11px] text-ink-secondary">{[record.barrio_nombre, record.comuna_nombre].filter(Boolean).join(' · ') || 'Territorio sin nombre disponible'}</span>
        </span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-[100px]">
        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">{sectorLabel}</span>
        {showCodeBadge && (
          <span className="rounded-full border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary">
            {record.codigo}
          </span>
        )}
        {result && <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">{result.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 })}/100 · {classificationLabel(result.clasificacion)}</span>}
        {onCenterMap && record.gps && Number.isFinite(record.gps.latitud) && Number.isFinite(record.gps.longitud) && <button type="button" onClick={onCenterMap} className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />Ver en mapa</button>}
      </div>
    </article>
  );
}

export function InventoryCoverPhoto({ blob, url, alt }: { blob: Blob | null; url?: string | null; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setSrc(null);
      return undefined;
    }
    const objectUrl = URL.createObjectURL(blob);
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  return (
    <span className="flex aspect-[4/3] w-full max-w-full min-h-16 self-start items-center justify-center overflow-hidden rounded-lg bg-muted">
      {src || url ? <img src={src ?? url ?? undefined} alt={alt} loading="lazy" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-ink-muted"><Camera className="h-5 w-5" aria-hidden="true" /><span className="text-[9px]">Sin portada disponible</span></span>}
    </span>
  );
}

function classificationLabel(classification: InventoryClassification): string {
  switch (classification) {
    case 'incluida': return 'Incluida';
    case 'complementaria': return 'Complementaria';
    default: return 'Inventario';
  }
}
