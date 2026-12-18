interface BestPositionOptions {
  /** Se detiene en cuanto una lectura baja de este margen de error. */
  targetMeters?: number;
  /** Tope de espera; al vencer entrega la mejor lectura obtenida. */
  maxWaitMs?: number;
  onProgress?: (accuracyMeters: number) => void;
}

const TIMEOUT_ERROR = {
  code: 3,
  message: 'Timeout',
  PERMISSION_DENIED: 1,
  POSITION_UNAVAILABLE: 2,
  TIMEOUT: 3,
} as GeolocationPositionError;

// El primer fix del GPS suele ser el peor (arranque en frío, A-GPS): se sigue
// escuchando unos segundos y se conserva la lectura con menor margen de error.
export function readBestPosition({
  targetMeters = 10,
  maxWaitMs = 20_000,
  onProgress,
}: BestPositionOptions = {}): Promise<GeolocationPosition> {
  const geo = navigator.geolocation;
  if (typeof geo.watchPosition !== 'function') {
    return new Promise((resolve, reject) =>
      geo.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 })
    );
  }

  return new Promise((resolve, reject) => {
    let best: GeolocationPosition | null = null;
    let lastError: GeolocationPositionError | null = null;
    let done = false;
    let watchId = 0;
    const finish = () => {
      if (done) return;
      done = true;
      geo.clearWatch(watchId);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(lastError ?? TIMEOUT_ERROR);
    };
    const timer = setTimeout(finish, maxWaitMs);
    watchId = geo.watchPosition(
      (position) => {
        if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
        onProgress?.(best.coords.accuracy);
        if (best.coords.accuracy <= targetMeters) finish();
      },
      (error) => {
        lastError = error;
        if (error.code === error.PERMISSION_DENIED) finish();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
    );
  });
}
