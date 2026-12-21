import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { answerServiceWorkerProbes, PwaUpdateNotice } from './components/common/PwaUpdateNotice';
import { App } from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

// A tab opened before a deploy can ask for a lazy bundle the server no longer has.
// Reload once to pick up the new version, unless a form is open (drafts stay in IndexedDB).
window.addEventListener('vite:preloadError', (event) => {
  if (document.querySelector('[role="dialog"][data-state="open"]')) return;
  const key = 'geo_preload_reload_at';
  const last = Number(window.sessionStorage.getItem(key) ?? 0);
  if (Date.now() - last < 60_000) return;
  window.sessionStorage.setItem(key, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

answerServiceWorkerProbes();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <PwaUpdateNotice />
    </QueryClientProvider>
  </React.StrictMode>
);
