/*
 * GEO-MED: lleva a la versión nueva las pestañas que corren código viejo.
 *
 * sw.js (Workbox) lo carga con importScripts. Las versiones de la app anteriores a
 * PwaUpdateNotice con recarga sola no saben pedir la versión nueva: el service worker
 * nuevo se quedaba esperando hasta que se cerraran todas las pestañas o la app.
 *
 * Al instalarse, este service worker pregunta a cada pestaña abierta si maneja sus
 * propias actualizaciones. La app actual responde que sí y sigue con su flujo de
 * siempre (espera a que no haya una ficha abierta). Si alguna pestaña no responde,
 * es código viejo: el service worker se activa sin esperar, toma el control y recarga
 * solo esas pestañas. Las fichas y borradores guardados siguen en IndexedDB.
 */
(() => {
  const PROBE = 'GEO_SW_PROBE';
  const REPLY_TIMEOUT_MS = 4000;

  /** true si la pestaña responde que maneja sus propias actualizaciones. */
  const handlesOwnUpdates = (client) =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => finish(false), REPLY_TIMEOUT_MS);
      try {
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => finish(Boolean(event.data && event.data.handlesUpdates));
        client.postMessage({ type: PROBE }, [channel.port2]);
      } catch (error) {
        finish(false);
      }
    });

  const legacyWindows = async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const answers = await Promise.all(windows.map(handlesOwnUpdates));
    return windows.filter((_, index) => !answers[index]);
  };

  self.addEventListener('install', (event) => {
    event.waitUntil(
      legacyWindows()
        .then((legacy) => (legacy.length > 0 ? self.skipWaiting() : undefined))
        .catch(() => undefined)
    );
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        // navigate() solo funciona en pestañas que este service worker controla.
        await self.clients.claim();
        const legacy = await legacyWindows();
        await Promise.all(
          legacy.map((client) =>
            typeof client.navigate === 'function'
              ? client.navigate(client.url).catch(() => null)
              : null
          )
        );
      })().catch(() => undefined)
    );
  });
})();
