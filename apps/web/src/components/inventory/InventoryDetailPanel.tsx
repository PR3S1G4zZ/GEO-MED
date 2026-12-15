import { ArrowLeft, MapPin, Pencil } from 'lucide-react';
import { INVENTORY_SECTOR_LABELS } from '../../types/inventory';
import { type InventoryViewerItem, InventoryCoverPhoto } from './InventoryExplorer';

export interface InventoryDetailPanelProps {
  record: InventoryViewerItem;
  onClose: () => void;
  onCenterMap?: () => void;
  /** Supplied only when the parent has allowed owner/admin editing for this record. */
  onEdit?: () => void;
}

/** Public-safe ficha detail: it cannot render contact, author, signature or consent fields. */
export function InventoryDetailPanel({ record, onClose, onCenterMap, onEdit }: InventoryDetailPanelProps) {
  const result = record.priorizacion_resultado;
  const hasGps = record.gps && Number.isFinite(record.gps.latitud) && Number.isFinite(record.gps.longitud);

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
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{[record.ruta, record.subruta].filter(Boolean).join(' · ') || 'Sin ruta asignada'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-ink-secondary">{INVENTORY_SECTOR_LABELS[record.sector_codigo]}</span>
            {result && <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">{result.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 })}/100 · {classificationLabel(result.clasificacion)}</span>}
          </div>
        </header>

        {record.descripcion && <section aria-labelledby="inventory-detail-description-heading"><h4 id="inventory-detail-description-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Descripción</h4><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-primary">{record.descripcion}</p></section>}

        {record.direccion_autorizada && <section aria-labelledby="inventory-detail-address-heading" className="rounded-xl border border-border-subtle p-3"><h4 id="inventory-detail-address-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Dirección autorizada</h4><p className="mt-1 text-sm leading-relaxed text-ink-primary">{record.direccion_autorizada}</p><p className="mt-1 text-xs text-ink-secondary">{[record.barrio_nombre, record.comuna_nombre].filter(Boolean).join(' · ')}</p></section>}

        <section aria-labelledby="inventory-detail-gps-heading" className="border-y border-border-subtle py-3">
          <h4 id="inventory-detail-gps-heading" className="text-sm font-semibold text-ink-primary">Coordenadas leídas</h4>
          {hasGps ? <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-xs tabular-nums"><dt className="text-ink-secondary">Latitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{record.gps!.latitud.toFixed(6)}°</dd><dt className="text-ink-secondary">Longitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{record.gps!.longitud.toFixed(6)}°</dd><dt className="text-ink-secondary">Precisión</dt><dd className="text-right font-semibold text-ink-primary">±{record.gps!.precision_gps} m</dd><dt className="text-ink-secondary">Método</dt><dd className="text-right font-semibold text-ink-primary">Web Geolocation API</dd><dt className="text-ink-secondary">Lectura</dt><dd className="text-right font-semibold text-ink-primary">{new Date(record.gps!.fecha_captura).toLocaleString('es-CO')}</dd></dl> : <p className="mt-2 text-xs text-ink-secondary">Esta ficha no tiene coordenadas GPS.</p>}
          {onCenterMap && hasGps && <button type="button" onClick={onCenterMap} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"><MapPin className="h-4 w-4" aria-hidden="true" />Centrar en el mapa</button>}
        </section>

        {result && <section aria-labelledby="inventory-detail-priority-heading"><h4 id="inventory-detail-priority-heading" className="text-sm font-semibold text-ink-primary">Recomendación técnica</h4><p className="mt-1 text-xs leading-relaxed text-ink-secondary">{classificationRecommendation(result.clasificacion)}</p><dl className="mt-3 grid grid-cols-2 gap-2">{Object.entries(record.priorizacion ?? {}).map(([criterion, score]) => <div key={criterion} className="rounded-lg bg-canvas px-3 py-2"><dt className="text-[11px] text-ink-secondary">{criterionLabel(criterion)}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink-primary">{score?.toLocaleString('es-CO', { maximumFractionDigits: 12 }) ?? '—'}/5</dd></div>)}</dl></section>}
      </div>
    </section>
  );
}

function classificationLabel(classification: string): string {
  switch (classification) {
    case 'incluida': return 'Incluida';
    case 'complementaria': return 'Complementaria';
    default: return 'Inventario';
  }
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
