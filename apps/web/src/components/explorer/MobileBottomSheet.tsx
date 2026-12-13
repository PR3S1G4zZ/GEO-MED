import { useRef, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import type { MobileSheetSnap } from '../../store/useAppStore';

interface MobileBottomSheetProps {
  snap: MobileSheetSnap;
  onSnapChange: (snap: MobileSheetSnap) => void;
  title: string;
  hasSelection?: boolean;
  onBack?: () => void;
  children: ReactNode;
}

const SNAP_HEIGHT: Record<MobileSheetSnap, string> = {
  peek: '144px',
  half: '52dvh',
  full: '88dvh',
};

export function MobileBottomSheet({
  snap,
  onSnapChange,
  title,
  hasSelection = false,
  onBack,
  children,
}: MobileBottomSheetProps) {
  const dragStartY = useRef<number | null>(null);
  const expandLabel = hasSelection ? 'Ver ficha' : 'Ver lista';

  const cycleUp = () => {
    if (snap === 'peek') onSnapChange('half');
    else if (snap === 'half') onSnapChange('full');
    else onSnapChange('peek');
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return;
    const delta = dragStartY.current - e.clientY;
    dragStartY.current = null;
    if (delta > 36) {
      if (snap === 'peek') onSnapChange('half');
      else if (snap === 'half') onSnapChange('full');
    } else if (delta < -36) {
      if (snap === 'full') onSnapChange('half');
      else if (snap === 'half') onSnapChange('peek');
    }
  };

  return (
    <section
      aria-label="Panel inferior de establecimientos"
      data-snap={snap}
      className="geo-mobile-sheet fixed inset-x-0 bottom-0 z-[1050] flex flex-col overflow-hidden rounded-t-2xl border-t border-border-subtle bg-surface shadow-sheet transition-[height] duration-200 ease-[var(--ease-ui-out)] md:hidden"
      style={{
        height: `calc(${SNAP_HEIGHT[snap]} + var(--safe-bottom))`,
        paddingBottom: 'var(--safe-bottom)',
      }}
    >
      {/* Drag Handle & Header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { dragStartY.current = null; }}
        className="flex cursor-grab touch-none flex-col items-center border-b border-border-subtle bg-surface px-3 pb-2 pt-2 active:cursor-grabbing"
      >
        <div className="mb-1.5 h-1 w-10 rounded-full bg-brand-cyan/60" aria-hidden="true" />
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {hasSelection && onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Volver al listado"
                className="geo-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-accent-soft hover:text-accent"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <span className="min-w-0 truncate font-display text-sm font-semibold text-ink-primary">
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={cycleUp}
            aria-label={snap === 'full' ? 'Contraer panel' : 'Expandir panel'}
            className="geo-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-accent-soft/70 px-3 py-1 text-xs font-semibold text-accent hover:bg-accent-soft"
          >
            {snap === 'full' ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Minimizar</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>{snap === 'peek' ? expandLabel : 'Expandir'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Sheet Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}
