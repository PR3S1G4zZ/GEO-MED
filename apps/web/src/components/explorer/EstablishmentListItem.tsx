import { useEffect, useRef } from 'react';
import { MapPin, Store } from 'lucide-react';
import type { PublicEstablishment } from '../../types/establishment';
import { SyncBadge } from '../common/SyncBadge';

interface EstablishmentListItemProps {
  establishment: PublicEstablishment;
  isSelected: boolean;
  onSelect: () => void;
  onHover?: (hovered: boolean) => void;
  compact?: boolean;
}

export function EstablishmentListItem({
  establishment,
  isSelected,
  onSelect,
  onHover,
  compact = false,
}: EstablishmentListItemProps) {
  const ref = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isSelected && ref.current && typeof ref.current.scrollIntoView === 'function') {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isSelected]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      className={`flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition ${
        isSelected
          ? 'border-accent bg-accent-soft'
          : 'border-border-subtle bg-surface hover:border-border-strong hover:bg-muted/60'
      }`}
    >
      <div
        className={`relative shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-muted ${
          compact ? 'h-12 w-12' : 'h-14 w-14'
        }`}
      >
        {establishment.miniatura_url ? (
          <img
            src={establishment.miniatura_url}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-accent-soft text-accent">
            <Store className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-accent tabular-nums">
            {establishment.codigo}
          </span>
          <SyncBadge state={establishment.sync_state} compact={compact} />
        </div>
        <h3 className="mt-0.5 truncate text-sm font-semibold text-ink-primary">
          {establishment.nombre}
        </h3>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-secondary">
          <MapPin className="h-3 w-3 shrink-0 text-ink-muted" />
          <span className="truncate">
            {establishment.comuna_nombre}
            {establishment.barrio_nombre ? ` · ${establishment.barrio_nombre}` : ''}
          </span>
        </p>
      </div>
    </button>
  );
}
