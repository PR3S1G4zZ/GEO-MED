import { useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { MobileSheetSnap } from '../../store/useAppStore';

interface MobileBottomSheetProps {
  snap: MobileSheetSnap;
  onSnapChange: (snap: MobileSheetSnap) => void;
  title: string;
  children: ReactNode;
}

const SNAP_HEIGHT: Record<MobileSheetSnap, string> = {
  peek: '138px',
  half: '52dvh',
  full: '88dvh',
};

export function MobileBottomSheet({
  snap,
  onSnapChange,
  title,
  children,
}: MobileBottomSheetProps) {
  const dragStartY = useRef<number | null>(null);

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
      className="fixed inset-x-0 bottom-0 z-[1050] flex flex-col rounded-t-2xl border-t border-border-subtle bg-surface shadow-sheet transition-[height] duration-200 ease-out md:hidden"
      style={{
        height: `calc(${SNAP_HEIGHT[snap]} + var(--safe-bottom))`,
        paddingBottom: 'var(--safe-bottom)',
      }}
    >
      {/* Drag Handle & Header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className="flex cursor-grab touch-none flex-col items-center border-b border-border-subtle px-4 pb-2.5 pt-2 active:cursor-grabbing"
      >
        <div className="mb-2 h-1 w-10 rounded-full bg-border-strong" aria-hidden="true" />
        <div className="flex w-full items-center justify-between">
          <span className="text-sm font-semibold text-ink-primary">{title}</span>
          <button
            type="button"
            onClick={cycleUp}
            aria-label={snap === 'full' ? 'Contraer panel' : 'Expandir panel'}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-muted px-2.5 py-1 text-xs font-semibold text-ink-secondary"
          >
            {snap === 'full' ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Minimizar</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>{snap === 'peek' ? 'Ver lista' : 'Expandir'}</span>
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
