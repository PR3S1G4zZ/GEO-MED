import { useEffect, useRef, useState } from 'react';

const registrationPath = `${import.meta.env.BASE_URL}sw.js`;

/** How often an open, visible tab asks the server whether a new deploy exists. */
export const UPDATE_CHECK_INTERVAL_MS = 60_000;

type PendingUpdate =
  | { kind: 'waiting'; worker: ServiceWorker }
  // Another tab already activated the new version; this tab still runs the old code.
  | { kind: 'activated' };

/**
 * A single-page app never navigates, so the browser alone would not look for a new
 * service worker while the tab stays open. This component asks for it on a timer and
 * whenever the tab comes back, then offers the update. Service-worker activation in
 * another tab must never refresh a form here, so nothing reloads without a press.
 */
export function PwaUpdateNotice() {
  const [pending, setPending] = useState<PendingUpdate | null>(null);
  const [blocked, setBlocked] = useState(false);
  const requestedUpdate = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | null = null;
    let lastCheck = 0;
    const monitored = new Set<ServiceWorker>();
    // With no controller at load this is the first install, not a new version.
    const startedControlled = Boolean(workers.controller);

    const inspectWaiting = () => {
      if (!disposed && registration?.waiting && workers.controller) {
        const worker = registration.waiting;
        setPending((current) => (current?.kind === 'activated' ? current : { kind: 'waiting', worker }));
      }
    };
    const inspectInstalling = () => {
      if (disposed || !registration?.installing) return;
      const installing = registration.installing;
      if (!monitored.has(installing)) {
        monitored.add(installing);
        installing.addEventListener('statechange', inspectWaiting);
      }
      inspectWaiting();
    };
    const checkForUpdate = (force = false) => {
      if (disposed || !registration) return;
      if (document.visibilityState === 'hidden') return;
      if (navigator.onLine === false) return;
      const now = Date.now();
      // Focus and visibility often fire together; one request is enough.
      if (!force && now - lastCheck < 5_000) return;
      lastCheck = now;
      void Promise.resolve(registration.update()).catch(() => {
        // Offline or the server is restarting during a deploy; the next check retries.
      });
    };
    const onControllerChange = () => {
      if (requestedUpdate.current) {
        requestedUpdate.current = false;
        window.location.reload();
      } else if (!disposed && startedControlled) {
        setPending({ kind: 'activated' });
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    };
    const onFocusOrOnline = () => checkForUpdate();

    workers.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    const timer = window.setInterval(() => checkForUpdate(true), UPDATE_CHECK_INTERVAL_MS);

    void workers.register(registrationPath).then((result) => {
      if (disposed) return;
      registration = result;
      lastCheck = Date.now(); // register() already checked once.
      result.addEventListener('updatefound', inspectInstalling);
      inspectInstalling();
      inspectWaiting();
    }).catch(() => {
      // Browsers that prohibit service-worker registration can still use the web app.
    });

    return () => {
      disposed = true;
      window.clearInterval(timer);
      workers.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      registration?.removeEventListener('updatefound', inspectInstalling);
      monitored.forEach((worker) => worker.removeEventListener('statechange', inspectWaiting));
    };
  }, []);

  if (!pending) return null;

  const applyUpdate = () => {
    if (document.querySelector('[role="dialog"][data-state="open"]')) {
      setBlocked(true);
      return;
    }
    setBlocked(false);
    if (pending.kind === 'activated') {
      // Unsent drafts live in IndexedDB, so a reload keeps them.
      window.location.reload();
      return;
    }
    requestedUpdate.current = true;
    pending.worker.postMessage({ type: 'SKIP_WAITING' });
    setPending(null);
  };

  return (
    <aside aria-label="Actualización de GEO-MED"
      className="fixed right-3 top-3 z-50 max-w-[min(22rem,calc(100%-1.5rem))] rounded-xl border border-border-subtle bg-surface p-3 text-sm shadow-lg">
      <p role="status" className="font-semibold text-ink-primary">Hay una actualización de GEO-MED</p>
      <p className="mt-1 text-xs text-ink-secondary">
        {pending.kind === 'activated'
          ? 'Esta pestaña sigue con la versión anterior. Guarda o cierra la ficha y recarga.'
          : 'Guarda o cierra la ficha antes de aplicarla.'}
      </p>
      {blocked && <p className="mt-1 text-xs font-semibold text-status-pending">Primero cierra el formulario abierto.</p>}
      <button type="button" onClick={applyUpdate} className="mt-1 min-h-11 rounded-lg px-2 font-semibold text-accent hover:bg-accent-soft">
        Actualizar GEO-MED
      </button>
    </aside>
  );
}
