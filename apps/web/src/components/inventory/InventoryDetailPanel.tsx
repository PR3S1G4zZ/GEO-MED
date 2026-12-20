import type { ReactNode } from 'react';
import { ArrowLeft, MapPin, Pencil } from 'lucide-react';
import { GoogleMapsLink } from '../common/GoogleMapsLink';
import {
  INVENTORY_PRIORITIZATION_WEIGHTS,
  INVENTORY_SECTOR_LABELS,
  type InventoryPrioritizationCriterion,
} from '../../types/inventory';
import { computeCriterionSubtotal } from '../../utils/inventoryPrioritization';
import { type InventoryViewerItem, InventoryCoverPhoto } from './InventoryExplorer';

export interface InventoryDetailPanelProps {
  record: InventoryViewerItem;
  onClose: () => void;
  onCenterMap?: () => void;
  /** Supplied only when the parent has allowed owner/admin editing for this record. */
  onEdit?: () => void;
  /** Authenticated content is provided explicitly by the protected workspace. */
  privateEvidence?: ReactNode;
}

const NO_CAPTURADO = 'No capturado';

const CRITERIA_ORDER: readonly InventoryPrioritizationCriterion[] = [
  'pertinencia',
  'accesibilidad',
  'sostenibilidad',
  'calidad_seguridad',
  'logistica',
  'articulacion',
  'promocion',
];

/** Public-safe ficha detail: it cannot render contact, author, signature, consent, agreements or observations. */
export function InventoryDetailPanel({ record, onClose, onCenterMap, onEdit, privateEvidence }: InventoryDetailPanelProps) {
  const result = record.priorizacion_resultado;
  const hasGps = record.gps && Number.isFinite(record.gps.latitud) && Number.isFinite(record.gps.longitud);
  const sectorLabel = record.sector_codigo ? INVENTORY_SECTOR_LABELS[record.sector_codigo] : 'Sin ruta asignada';
  const routeSummary = [record.ruta, record.subruta].filter(Boolean).join(' · ');
  const showCodeBadge =
    record.sector_codigo === null &&
    Boolean(record.codigo && record.codigo !== 'PEND' && record.codigo !== 'BORR');

  const priorizacionEntries = CRITERIA_ORDER.filter(
    (criterion) => record.priorizacion && Object.prototype.hasOwnProperty.call(record.priorizacion, criterion)
  );
  const showPrioritySection = Boolean(result || priorizacionEntries.length > 0);

  return (
    <section aria-label={`Ficha de inventario: ${record.nombre}`} className="flex h-full min-h-0 flex-col bg-surface">
      <header className="flex shrink-0 items-center gap-2 border-b border-border-subtle px-4 py-3">
        <button type="button" onClick={onClose} aria-label="Volver al inventario" className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-ink-secondary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-base font-bold text-ink-primary">Ficha de inventario</h2>
        {onEdit && <button type="button" onClick={onEdit} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"><Pencil className="h-4 w-4" aria-hidden="true" />Editar</button>}
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <figure className="overflow-hidden rounded-2xl border border-border-subtle bg-muted">
          <InventoryCoverPhoto blob={record.foto_portada_blob ?? null} url={record.foto_portada_url ?? null} alt={`Foto de portada de ${record.nombre}`} />
        </figure>
        <header>
          <h3 className="break-words font-display text-xl font-bold leading-tight text-ink-primary">{record.nombre}</h3>
          <p className="mt-1 text-sm text-ink-secondary">{record.tipo}{record.categoria ? ` · ${record.categoria}` : ''}</p>
          {(routeSummary || record.sector_codigo !== null) && (
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{routeSummary || 'Ruta por definir'}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-ink-secondary">{sectorLabel}</span>
            {showCodeBadge && (
              <span className="rounded-full border border-border-subtle bg-canvas px-3 py-1 font-mono text-xs font-semibold text-ink-secondary">
                {record.codigo}
              </span>
            )}
          </div>
          <div className="mt-3 empty:hidden">
            <GoogleMapsLink latitude={record.gps?.latitud} longitude={record.gps?.longitud} />
          </div>
        </header>

        {record.descripcion && (
          <section aria-labelledby="inventory-detail-description-heading">
            <h4 id="inventory-detail-description-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Descripción</h4>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-primary">{record.descripcion}</p>
          </section>
        )}

        {record.direccion_autorizada && (
          <section aria-labelledby="inventory-detail-address-heading" className="rounded-xl border border-border-subtle p-3">
            <h4 id="inventory-detail-address-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Dirección autorizada</h4>
            <p className="mt-1 text-sm leading-relaxed text-ink-primary">{record.direccion_autorizada}</p>
            <p className="mt-1 text-xs text-ink-secondary">{[record.barrio_nombre, record.comuna_nombre].filter(Boolean).join(' · ')}</p>
          </section>
        )}

        <section aria-labelledby="inventory-detail-gps-heading" className="border-y border-border-subtle py-3">
          <h4 id="inventory-detail-gps-heading" className="text-sm font-semibold text-ink-primary">Coordenadas leídas</h4>
          {hasGps ? (
            <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-xs tabular-nums">
              <dt className="text-ink-secondary">Latitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{record.gps!.latitud.toFixed(6)}°</dd>
              <dt className="text-ink-secondary">Longitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{record.gps!.longitud.toFixed(6)}°</dd>
              <dt className="text-ink-secondary">Precisión</dt><dd className="text-right font-semibold text-ink-primary">±{record.gps!.precision_gps} m</dd>
              <dt className="text-ink-secondary">Método</dt><dd className="text-right font-semibold text-ink-primary">Web Geolocation API</dd>
              <dt className="text-ink-secondary">Lectura</dt><dd className="text-right font-semibold text-ink-primary">{new Date(record.gps!.fecha_captura).toLocaleString('es-CO')}</dd>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-ink-secondary">Esta ficha no tiene coordenadas GPS.</p>
          )}
          {onCenterMap && hasGps && (
            <button type="button" onClick={onCenterMap} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
              <MapPin className="h-4 w-4" aria-hidden="true" />Centrar en el mapa
            </button>
          )}
        </section>

        {privateEvidence}

        {showPrioritySection && (
          <section aria-labelledby="inventory-detail-priority-heading">
            <h4 id="inventory-detail-priority-heading" className="text-sm font-semibold text-ink-primary">Recomendación técnica</h4>
            {result && (
              <div className="mt-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2.5" role="status" aria-label="Puntaje de la priorización">
                <p className="text-[11px] font-semibold uppercase text-ink-secondary">Puntaje de la priorización</p>
                <p className="mt-0.5 font-display text-2xl font-bold tabular-nums text-ink-primary">
                  {formatNumber(result.puntaje_total)}
                  <span className="ml-1 text-sm font-semibold text-ink-secondary">/ 100</span>
                </p>
                <p className="text-sm font-semibold text-accent">{classificationLabel(result.clasificacion)}</p>
              </div>
            )}
            {result && <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{classificationRecommendation(result.clasificacion)}</p>}
            {priorizacionEntries.length > 0 ? (
              <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {priorizacionEntries.map((criterion) => {
                  const score = record.priorizacion?.[criterion];
                  const weight = INVENTORY_PRIORITIZATION_WEIGHTS[criterion];
                  const hasValidScore = typeof score === 'number' && Number.isFinite(score);
                  const subtotal = hasValidScore
                    ? score >= 0 && score <= 5
                      ? computeCriterionSubtotal(criterion, score)
                      : (score * weight) / 5
                    : null;
                  return (
                    <div key={criterion} className="rounded-lg bg-canvas px-3 py-2">
                      <dt className="text-[11px] text-ink-secondary">
                        {criterionLabel(criterion)} ({weight}%)
                      </dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink-primary">
                        {hasValidScore && subtotal !== null
                          ? `${formatNumber(score)}/5 · ${formatNumber(subtotal)}/${weight} pts`
                          : NO_CAPTURADO}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p className="mt-2 text-xs text-ink-secondary">{NO_CAPTURADO}</p>
            )}
          </section>
        )}
      </div>
    </section>
  );
}

function formatNumber(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: 12 });
}

function classificationLabel(classification: string): string {
  if (classification === 'incluida') return 'Incluida en la ruta';
  if (classification === 'complementaria') return 'Complementaria';
  return 'Solo inventario';
}

function classificationRecommendation(classification: string): string {
  switch (classification) {
    case 'incluida': return 'Considerar su inclusión en la ruta priorizada.';
    case 'complementaria': return 'Considerar como complemento de una intervención prioritaria.';
    default: return 'Conservar en el inventario y revisar antes de programar una intervención.';
  }
}

function criterionLabel(value: string): string {
  const labels: Record<string, string> = {
    pertinencia: 'Pertinencia',
    accesibilidad: 'Accesibilidad',
    sostenibilidad: 'Sostenibilidad',
    calidad_seguridad: 'Calidad y seguridad',
    logistica: 'Logística',
    articulacion: 'Articulación',
    promocion: 'Promoción',
  };
  return labels[value] ?? value;
}
