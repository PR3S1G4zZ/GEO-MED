import { useEffect, useRef, useState } from 'react';
import { isSyncRunning } from '../../services/syncEngine';

const registrationPath = `${import.meta.env.BASE_URL}sw.js`;

/** How often an open, visible tab asks the server whether a new deploy exists. */
export const UPDATE_CHECK_INTERVAL_MS = 60_000;
/** While an update waits for a safe moment, how often the tab looks for one. */
export const SAFE_MOMENT_POLL_MS = 2_000;

/** Message that public/sw-takeover.js sends to every open tab before taking over. */
export const SW_PROBE_TYPE = 'GEO_SW_PROBE';

/**
 * Tells a new service worker that this tab applies updates by itself, at a safe
 * moment. Tabs that do not answer run older code and get reloaded by the worker.
 * Call it before rendering so the answer is ready while the page is still loading.
 */
export function answerServiceWorkerProbes(): void {
  if (!('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  workers.addEventListener('message', (event: MessageEvent) => {
    if (event.data?.type === SW_PROBE_TYPE && event.ports[0]) {
      event.ports[0].postMessage({ handlesUpdates: true });
    }
  });
  // Deliver worker messages now instead of waiting for DOMContentLoaded.
  workers.startMessages?.();
}

type PendingUpdate =
  | { kind: 'waiting'; worker: ServiceWorker }
  // Another tab already activated the new version; this tab still runs the old code.
  | { kind: 'activated' };

/**
 * Why the tab cannot reload right now, or null when it can. Unsent records live in
 * IndexedDB and survive a reload; what does not survive is a form being filled in,
 * text being typed, or a sync request cut in half.
 */
export function updateBlocker(): 'form' | 'typing' | 'sync' | null {
  if (document.querySelector('[role="dialog"][data-state="open"]')) return 'form';
  const active = document.activeElement as HTMLElement | null;
  if (active && (active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))) {
    return 'typing';
  }
  if (isSyncRunning()) return 'sync';
  return null;
}

/**
 * A single-page app never navigates, so the browser alone would not look for a new
 * service worker while the tab stays open. This component asks for it on a timer and
 * whenever the tab comes back. When a new version is ready it reloads by itself at the
 * first safe moment: never with a form open, while typing, or mid-sync.
 */
export function PwaUpdateNotice() {
  const [pending, setPending] = useState<PendingUpdate | null>(null);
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

  // Apply the update on its own at the first safe moment.
  useEffect(() => {
    if (!pending) return;
    let done = false;
    const tryApply = () => {
      if (done || updateBlocker()) return;
      done = true;
      if (pending.kind === 'activated') {
        window.location.reload();
        return;
      }
      requestedUpdate.current = true;
      pending.worker.postMessage({ type: 'SKIP_WAITING' });
    };
    tryApply();
    const poll = window.setInterval(tryApply, SAFE_MOMENT_POLL_MS);
    return () => window.clearInterval(poll);
  }, [pending]);

  if (!pending) return null;

  return (
    <aside aria-label="Actualización de GEO-MED"
      className="fixed right-3 top-3 z-50 max-w-[min(22rem,calc(100%-1.5rem))] rounded-xl border border-border-subtle bg-surface p-3 text-sm shadow-lg">
      <p role="status" className="font-semibold text-ink-primary">Hay una versión nueva de GEO-MED</p>
      <p className="mt-1 text-xs text-ink-secondary">
        Se cargará sola cuando cierres o guardes la ficha. Tus fichas sin enviar se conservan.
      </p>
    </aside>
  );
}
