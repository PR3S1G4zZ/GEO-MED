import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBestPosition } from './bestPosition';

type Success = PositionCallback;
type Failure = PositionErrorCallback;

function fakeGeolocation() {
  let onSuccess: Success = () => undefined;
  let onError: Failure = () => undefined;
  const clearWatch = vi.fn();
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: vi.fn((ok: Success, fail: Failure) => {
        onSuccess = ok;
        onError = fail;
        return 7;
      }),
      clearWatch,
    },
  });
  const fix = (accuracy: number) =>
    onSuccess({ coords: { latitude: 6.2, longitude: -75.5, accuracy }, timestamp: 1 } as GeolocationPosition);
  const fail = (code: number) =>
    onError({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' } as GeolocationPositionError);
  return { fix, fail, clearWatch };
}

afterEach(() => vi.useRealTimers());

describe('readBestPosition', () => {
  it('se detiene al llegar a la precisión objetivo', async () => {
    const geo = fakeGeolocation();
    const result = readBestPosition({ targetMeters: 10 });
    geo.fix(80);
    geo.fix(9);
    expect((await result).coords.accuracy).toBe(9);
    expect(geo.clearWatch).toHaveBeenCalledWith(7);
  });

  it('al vencer el tiempo entrega la mejor lectura, no la última', async () => {
    vi.useFakeTimers();
    const geo = fakeGeolocation();
    const result = readBestPosition({ targetMeters: 5, maxWaitMs: 1000 });
    geo.fix(40);
    geo.fix(25);
    geo.fix(60);
    vi.advanceTimersByTime(1000);
    expect((await result).coords.accuracy).toBe(25);
  });

  it('rechaza de inmediato si se niega el permiso', async () => {
    const geo = fakeGeolocation();
    const result = readBestPosition();
    geo.fail(1);
    await expect(result).rejects.toMatchObject({ code: 1 });
  });

  it('rechaza por tiempo si nunca llega una lectura', async () => {
    vi.useFakeTimers();
    fakeGeolocation();
    const result = readBestPosition({ maxWaitMs: 500 });
    vi.advanceTimersByTime(500);
    await expect(result).rejects.toMatchObject({ code: 3 });
  });
});
