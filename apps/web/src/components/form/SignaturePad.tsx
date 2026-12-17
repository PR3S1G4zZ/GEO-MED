import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Eraser, Eye, PenLine } from 'lucide-react';

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(parts[0] ?? '');
  const mime = mimeMatch?.[1] ?? 'image/png';
  const base64 = parts[1] ?? '';
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return new Blob([dataUrl], { type: mime });
  }
}

interface SignaturePadProps {
  onChange: (result: { hasSignature: boolean; blob: Blob | null; previewUrl: string | null }) => void;
  error?: string;
  clearLabel?: string;
  helperText?: string;
  ariaLabel?: string;
  resetTrigger?: number;
}

const DEFAULT_CLEAR_LABEL = 'Limpiar firma';
const DEFAULT_HELPER_TEXT =
  'Evidencia gráfica manuscrita asociada al consentimiento (no constituye por sí sola firma digital certificada).';
const DEFAULT_ARIA_LABEL = 'Área de firma manuscrita electrónica';

export function SignaturePad({
  onChange,
  error,
  clearLabel = DEFAULT_CLEAR_LABEL,
  helperText = DEFAULT_HELPER_TEXT,
  ariaLabel = DEFAULT_ARIA_LABEL,
  resetTrigger,
}: SignaturePadProps) {
  const errorId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasScaleRef = useRef(1);
  const activePointerRef = useRef<number | null>(null);
  const activeTouchRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const resizeAfterStrokeRef = useRef(false);
  const canvasRevisionRef = useRef(0);
  const hasStrokeRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const prevResetTriggerRef = useRef(resetTrigger);
  const [hasStroke, setHasStroke] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const setupCanvas = useCallback((preserveExisting = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || 320));
    const height = 160;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const prevLogicalWidth = Math.round(canvas.width / (canvasScaleRef.current || 1));
    if (preserveExisting && Math.abs(width - prevLogicalWidth) < 2 && canvasScaleRef.current === dpr) {
      return;
    }

    if (preserveExisting && lastPointRef.current) {
      resizeAfterStrokeRef.current = true;
      return;
    }
    const revision = ++canvasRevisionRef.current;
    const snapshotUrl =
      preserveExisting && hasStrokeRef.current ? canvas.toDataURL('image/png') : null;
    canvasScaleRef.current = dpr;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#10202F';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (snapshotUrl) {
      const img = new Image();
      img.onload = () => {
        if (canvasRevisionRef.current === revision) ctx.drawImage(img, 0, 0, width, height);
      };
      img.src = snapshotUrl;
    }
  }, []);

  useEffect(() => {
    setupCanvas(false);
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setupCanvas(true);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [setupCanvas]);

  const exportSignature = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current) {
      onChangeRef.current({ hasSignature: false, blob: null, previewUrl: null });
      return;
    }

    const dataUrl = canvas.toDataURL('image/png');
    setPreviewUrl(dataUrl);
    onChangeRef.current({ hasSignature: true, blob: dataUrlToBlob(dataUrl), previewUrl: dataUrl });
  }, []);

  const getLocalCoords = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const width = canvas.width / canvasScaleRef.current;
    const height = canvas.height / canvasScaleRef.current;
    return {
      x: (clientX - rect.left) * width / (rect.width || width),
      y: (clientY - rect.top) * height / (rect.height || height),
    };
  };

  const startStroke = useCallback((x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    lastPointRef.current = getLocalCoords(canvas, x, y);
  }, []);

  const moveStroke = useCallback((x: number, y: number) => {
    const last = lastPointRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!last || !canvas || !ctx) return;
    const next = getLocalCoords(canvas, x, y);
    if (last.x === next.x && last.y === next.y) return;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPointRef.current = next;
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  }, []);

  const finishStroke = useCallback(() => {
    if (!lastPointRef.current) return;
    lastPointRef.current = null;
    exportSignature();
    if (resizeAfterStrokeRef.current) {
      resizeAfterStrokeRef.current = false;
      setupCanvas(true);
    }
  }, [exportSignature, setupCanvas]);

  // Safari can treat a finger drag as page scrolling. Lock only the canvas gesture;
  // leave the rest of the form scrollable. Native touch listeners cannot be passive.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const findTouch = (touches: TouchList, id: number | null) =>
      Array.from(touches).find((touch) => touch.identifier === id);
    const start = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
      if (activeTouchRef.current !== null || event.touches.length !== 1) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      activePointerRef.current = null;
      activeTouchRef.current = touch.identifier;
      startStroke(touch.clientX, touch.clientY);
    };
    const move = (event: TouchEvent) => {
      const touch = findTouch(event.changedTouches, activeTouchRef.current);
      if (!touch) return;
      if (event.cancelable) event.preventDefault();
      moveStroke(touch.clientX, touch.clientY);
    };
    const end = (event: TouchEvent) => {
      if (!findTouch(event.changedTouches, activeTouchRef.current)) return;
      activeTouchRef.current = null;
      finishStroke();
    };
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);
    return () => {
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
      canvas.removeEventListener('touchcancel', end);
    };
  }, [finishStroke, moveStroke, startStroke]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTouchRef.current !== null || activePointerRef.current !== null || e.button > 0) return;
    activePointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Some browsers or synthetic events do not expose capture.
    }
    startStroke(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTouchRef.current === null && activePointerRef.current === e.pointerId) {
      moveStroke(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTouchRef.current !== null || activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    finishStroke();
  };

  const handleClear = useCallback(() => {
    activePointerRef.current = null;
    activeTouchRef.current = null;
    lastPointRef.current = null;
    resizeAfterStrokeRef.current = false;
    hasStrokeRef.current = false;
    setHasStroke(false);
    setPreviewUrl(null);
    setShowPreview(false);
    setupCanvas();
    onChangeRef.current({ hasSignature: false, blob: null, previewUrl: null });
  }, [setupCanvas]);

  useEffect(() => {
    if (resetTrigger === undefined || resetTrigger === prevResetTriggerRef.current) return;
    prevResetTriggerRef.current = resetTrigger;
    handleClear();
  }, [resetTrigger, handleClear]);

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
        <PenLine className="h-3.5 w-3.5 shrink-0 text-brand-blue" />
        <span>Firma con el dedo, lápiz digital o mouse</span>
      </div>

      <div
        className={`relative overflow-hidden rounded-xl border bg-surface ${
          error ? 'border-status-error' : 'border-border-strong'
        }`}
      >
        <canvas
          ref={canvasRef}
          aria-label={ariaLabel}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          data-testid="signature-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          style={{ touchAction: 'none', WebkitUserSelect: 'none' }}
          className={`block h-[160px] w-full cursor-crosshair touch-none select-none bg-surface ${showPreview ? 'invisible' : ''}`}
        />
        {showPreview && previewUrl && (
          <div className="absolute inset-0 flex items-center justify-center bg-canvas p-2">
            <img
              src={previewUrl}
              alt="Vista previa de firma manuscrita"
              className="max-h-full object-contain"
            />
          </div>
        )}

        {!hasStroke && !showPreview && (
          <div className="pointer-events-none absolute inset-x-6 bottom-5 border-b border-dashed border-border-strong text-center text-xs text-ink-muted">
            Dibuja tu firma aquí
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {hasStroke && previewUrl && (
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="geo-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft/40"
          >
            <Eye className="h-3.5 w-3.5 text-brand-blue" />
            <span>{showPreview ? 'Editar trazo' : 'Vista previa'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleClear}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink-secondary hover:bg-muted hover:text-ink-primary"
        >
          <Eraser className="h-3.5 w-3.5" />
          <span>{clearLabel}</span>
        </button>
      </div>

      {previewUrl && <p role="status" className="text-xs font-semibold text-ink-secondary">Trazo capturado</p>}

      <p className="text-xs leading-relaxed text-ink-muted">
        {helperText}
      </p>

      {error && (
        <p id={errorId} role="alert" className="text-xs font-semibold text-status-error">
          {error}
        </p>
      )}
    </div>
  );
}
