import { AlertTriangle, CheckCircle2, Crosshair, Loader2, RefreshCw } from 'lucide-react';
import { MIN_GPS_ACCURACY_METERS, isWithinMedellinBounds } from '../../schemas/characterizationSchema';

export interface CapturedCoordinates {
  latitud: number;
  longitud: number;
  precision_gps: number;
  fecha_captura: string;
}

interface GpsCaptureFieldProps {
  coordinates: CapturedCoordinates | null;
  status: 'idle' | 'loading' | 'success' | 'error';
  errorMessage: string | null;
  onCapture: () => void;
  validationError?: string;
}

export function GpsCaptureField({
  coordinates,
  status,
  errorMessage,
  onCapture,
  validationError,
}: GpsCaptureFieldProps) {
  const accuracy = coordinates?.precision_gps ?? null;
  const highAccuracyWarning =
    accuracy !== null && accuracy > MIN_GPS_ACCURACY_METERS;
  const outsideMedellinWarning =
    coordinates !== null &&
    !isWithinMedellinBounds(coordinates.latitud, coordinates.longitud);

  return (
    <div
      className={`rounded-xl border p-3.5 ${
        validationError || status === 'error'
          ? 'border-status-error bg-status-error-bg/40'
          : coordinates
            ? 'border-status-synced/30 bg-status-synced-bg/40'
            : 'border-border-subtle bg-canvas'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="block text-sm font-semibold text-ink-primary">
            Georreferenciación GPS (EPSG:4326) *
          </span>
          <span className="block text-xs text-ink-secondary">
            Umbral recomendado: ±{MIN_GPS_ACCURACY_METERS} m
          </span>
        </div>

        <button
          type="button"
          onClick={onCapture}
          disabled={status === 'loading'}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary transition hover:bg-muted disabled:opacity-60"
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <span>Obteniendo GPS...</span>
            </>
          ) : coordinates ? (
            <>
              <RefreshCw className="h-4 w-4 text-accent" />
              <span>Recapturar GPS</span>
            </>
          ) : (
            <>
              <Crosshair className="h-4 w-4 text-accent" />
              <span>Capturar ubicación GPS</span>
            </>
          )}
        </button>
      </div>

      {coordinates && (
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-border-subtle bg-surface p-2.5 text-xs">
          <div>
            <span className="block text-ink-muted">Latitud (Y) / Longitud (X)</span>
            <span className="font-mono font-semibold text-ink-primary tabular-nums">
              {coordinates.latitud.toFixed(6)}, {coordinates.longitud.toFixed(6)}
            </span>
          </div>
          <div>
            <span className="block text-ink-muted">Precisión estimada</span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                highAccuracyWarning ? 'text-status-pending' : 'text-status-synced'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              ±{Math.round(coordinates.precision_gps)} m
            </span>
          </div>
        </div>
      )}

      {highAccuracyWarning && (
        <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-status-pending">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            La precisión estimada supera ±{MIN_GPS_ACCURACY_METERS} m. Si estás bajo techo, acércate al acceso exterior y recaptura para mayor fidelidad.
          </span>
        </p>
      )}

      {outsideMedellinWarning && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-status-pending">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Las coordenadas reportadas están fuera del perímetro referencial de Medellín/Santa Elena. Verifica la ubicación del dispositivo.
          </span>
        </p>
      )}

      {(errorMessage || validationError) && (
        <p role="alert" className="mt-2 text-xs font-semibold text-status-error">
          {errorMessage || validationError}
        </p>
      )}
    </div>
  );
}
