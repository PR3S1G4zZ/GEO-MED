import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerServiceWorkerProbes, PwaUpdateNotice, SAFE_MOMENT_POLL_MS, SW_PROBE_TYPE, UPDATE_CHECK_INTERVAL_MS } from './PwaUpdateNotice';

const syncState = vi.hoisted(() => ({ running: false }));
vi.mock('../../services/syncEngine', () => ({ isSyncRunning: () => syncState.running }));

const serviceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
const locationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');

function installWorkers({ waiting = true, controlled = true } = {}) {
  const waitingWorker = Object.assign(new EventTarget(), { postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), {
    waiting: waiting ? waitingWorker : null,
    installing: null,
    update: vi.fn().mockResolvedValue(undefined),
  });
  const workers = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
    register: vi.fn().mockResolvedValue(registration),
  });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workers });
  return { waiting: waitingWorker, workers, registration };
}

function mockReload() {
  const reload = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  return reload;
}

async function flush() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

function poll() {
  act(() => { vi.advanceTimersByTime(SAFE_MOMENT_POLL_MS); });
}

afterEach(() => {
  vi.useRealTimers();
  syncState.running = false;
  if (serviceWorkerDescriptor) Object.defineProperty(navigator, 'serviceWorker', serviceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  if (locationDescriptor) Object.defineProperty(window, 'location', locationDescriptor);
});

describe('PwaUpdateNotice', () => {
  it('sin ficha abierta aplica la versión nueva y recarga solo', async () => {
    const reload = mockReload();
    const { waiting, workers } = installWorkers();
    render(<PwaUpdateNotice />);
    await flush();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('con una ficha abierta espera a que se cierre', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { waiting } = installWorkers();
    const view = render(<><div role="dialog" data-state="open">Ficha abierta</div><PwaUpdateNotice /></>);
    await flush();
    poll();
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(screen.getByText(/Se cargará sola cuando cierres o guardes la ficha/)).toBeVisible();

    view.rerender(<><div role="dialog" data-state="closed" /><PwaUpdateNotice /></>);
    poll();
    expect(waiting.postMessage).toHaveBeenCalledOnce();
  });

  it('no recarga mientras se escribe ni durante una sincronización', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { waiting } = installWorkers();
    syncState.running = true;
    render(<><input aria-label="Buscar" /><PwaUpdateNotice /></>);
    await flush();
    poll();
    expect(waiting.postMessage).not.toHaveBeenCalled();

    syncState.running = false;
    act(() => screen.getByLabelText('Buscar').focus());
    poll();
    expect(waiting.postMessage).not.toHaveBeenCalled();

    act(() => screen.getByLabelText('Buscar').blur());
    poll();
    expect(waiting.postMessage).toHaveBeenCalledOnce();
  });

  it('si otra pestaña activó la versión nueva, recarga al cerrar la ficha', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const reload = mockReload();
    const { waiting, workers } = installWorkers({ waiting: false });
    const view = render(<><div role="dialog" data-state="open">Ficha abierta</div><PwaUpdateNotice /></>);
    await flush();
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    poll();
    expect(reload).not.toHaveBeenCalled();
    expect(waiting.postMessage).not.toHaveBeenCalled();

    view.rerender(<><div role="dialog" data-state="closed" /><PwaUpdateNotice /></>);
    poll();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('la primera instalación no se presenta como actualización', async () => {
    const reload = mockReload();
    const { workers } = installWorkers({ waiting: false, controlled: false });
    render(<PwaUpdateNotice />);
    await flush();
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.queryByText(/versión nueva/)).not.toBeInTheDocument();
  });

  it('busca una versión nueva con la pestaña abierta y al volver a ella', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { registration } = installWorkers({ waiting: false });
    render(<PwaUpdateNotice />);
    await flush();
    expect(registration.update).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS); });
    expect(registration.update).toHaveBeenCalledTimes(1);

    act(() => { vi.advanceTimersByTime(10_000); });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    act(() => { window.dispatchEvent(new Event('focus')); });
    // Visibility and focus arrive together; only one request goes out.
    expect(registration.update).toHaveBeenCalledTimes(2);
  });
});

describe('answerServiceWorkerProbes', () => {
  it('responde al service worker nuevo que esta pestaña se actualiza sola', () => {
    const { workers } = installWorkers();
    answerServiceWorkerProbes();
    const channel = new MessageChannel();
    const reply = vi.fn();
    channel.port1.onmessage = reply;
    const send = vi.spyOn(channel.port2, 'postMessage');
    workers.dispatchEvent(new MessageEvent('message', { data: { type: SW_PROBE_TYPE }, ports: [channel.port2] }));
    expect(send).toHaveBeenCalledWith({ handlesUpdates: true });
    channel.port1.close();
  });

  it('ignora otros mensajes', () => {
    const { workers } = installWorkers();
    answerServiceWorkerProbes();
    const channel = new MessageChannel();
    const send = vi.spyOn(channel.port2, 'postMessage');
    workers.dispatchEvent(new MessageEvent('message', { data: { type: 'OTRO' }, ports: [channel.port2] }));
    expect(send).not.toHaveBeenCalled();
    channel.port1.close();
  });
});
