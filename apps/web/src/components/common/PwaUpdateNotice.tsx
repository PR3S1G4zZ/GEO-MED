import { useEffect, useRef, useState } from 'react';

const registrationPath = `${import.meta.env.BASE_URL}sw.js`;

/** Service-worker activation in another tab must never refresh a form here. */
export function PwaUpdateNotice() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [blocked, setBlocked] = useState(false);
  const requestedUpdate = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | null = null;
    const monitored = new Set<ServiceWorker>();

    const inspectWaiting = () => {
      if (!disposed && registration?.waiting && workers.controller) {
        setWaiting(registration.waiting);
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
    const onControllerChange = () => {
      if (requestedUpdate.current) {
        requestedUpdate.current = false;
        window.location.reload();
      } else if (!disposed) {
        setWaiting(null);
      }
    };

    workers.addEventListener('controllerchange', onControllerChange);
    void workers.register(registrationPath).then((result) => {
      if (disposed) return;
      registration = result;
      result.addEventListener('updatefound', inspectInstalling);
      inspectInstalling();
      inspectWaiting();
    }).catch(() => {
      // Browsers that prohibit service-worker registration can still use the web app.
    });

    return () => {
      disposed = true;
      workers.removeEventListener('controllerchange', onControllerChange);
      registration?.removeEventListener('updatefound', inspectInstalling);
      monitored.forEach((worker) => worker.removeEventListener('statechange', inspectWaiting));
    };
  }, []);

  if (!waiting) return null;

  const applyUpdate = () => {
    if (document.querySelector('[role="dialog"][data-state="open"]')) {
      setBlocked(true);
      return;
    }
    requestedUpdate.current = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setWaiting(null);
  };

  return (
    <aside aria-label="Actualización de GEO-MED"
      className="fixed right-3 top-3 z-50 max-w-[min(22rem,calc(100%-1.5rem))] rounded-xl border border-border-subtle bg-surface p-3 text-sm shadow-lg">
      <p role="status" className="font-semibold text-ink-primary">Hay una actualización de GEO-MED</p>
      <p className="mt-1 text-xs text-ink-secondary">Guarda o cierra la ficha antes de aplicarla.</p>
      {blocked && <p className="mt-1 text-xs font-semibold text-status-pending">Primero cierra el formulario abierto.</p>}
      <button type="button" onClick={applyUpdate} className="mt-1 min-h-11 rounded-lg px-2 font-semibold text-accent hover:bg-accent-soft">
        Actualizar GEO-MED
      </button>
    </aside>
  );
}
