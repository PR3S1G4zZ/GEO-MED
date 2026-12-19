// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import source from '../../public/sw-takeover.js?raw';

type Handler = (event: { waitUntil: (p: Promise<unknown>) => void }) => void;

function fakeWindow(url: string, answers: boolean) {
  return {
    url,
    navigate: vi.fn().mockResolvedValue(null),
    postMessage: vi.fn((message: { type: string }, ports: MessagePort[]) => {
      if (answers && message.type === 'GEO_SW_PROBE') ports[0]?.postMessage({ handlesUpdates: true });
    }),
  };
}

function loadWorker(windows: ReturnType<typeof fakeWindow>[]) {
  const handlers: Record<string, Handler> = {};
  const self = {
    addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: {
      matchAll: vi.fn().mockResolvedValue(windows),
      claim: vi.fn().mockResolvedValue(undefined),
    },
  };
  // Runs the worker script with a fake `self`, as importScripts would inside sw.js.
  new Function('self', source)(self);
  const fire = async (type: string) => {
    let pending: Promise<unknown> = Promise.resolve();
    handlers[type]?.({ waitUntil: (p) => { pending = p; } });
    await pending;
  };
  return { self, fire };
}

describe('sw-takeover.js', () => {
  it('con solo pestañas de la app actual no se salta la espera ni recarga nada', async () => {
    const current = fakeWindow('https://geo.test/', true);
    const { self, fire } = loadWorker([current]);
    await fire('install');
    expect(self.skipWaiting).not.toHaveBeenCalled();
    await fire('activate');
    expect(self.clients.claim).toHaveBeenCalled();
    expect(current.navigate).not.toHaveBeenCalled();
  });

  it('con una pestaña vieja se activa ya y recarga solo esa pestaña', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const current = fakeWindow('https://geo.test/', true);
      const legacy = fakeWindow('https://geo.test/?mapa=1', false);
      const { self, fire } = loadWorker([current, legacy]);
      const install = fire('install');
      await vi.advanceTimersByTimeAsync(4_000);
      await install;
      expect(self.skipWaiting).toHaveBeenCalledOnce();
      const activate = fire('activate');
      await vi.advanceTimersByTimeAsync(4_000);
      await activate;
      expect(legacy.navigate).toHaveBeenCalledWith('https://geo.test/?mapa=1');
      expect(current.navigate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('sin pestañas abiertas se instala sin saltarse la espera', async () => {
    const { self, fire } = loadWorker([]);
    await fire('install');
    expect(self.skipWaiting).not.toHaveBeenCalled();
  });
});
