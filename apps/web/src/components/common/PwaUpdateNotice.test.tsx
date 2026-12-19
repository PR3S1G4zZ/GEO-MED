import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaUpdateNotice, UPDATE_CHECK_INTERVAL_MS } from './PwaUpdateNotice';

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

afterEach(() => {
  vi.useRealTimers();
  if (serviceWorkerDescriptor) Object.defineProperty(navigator, 'serviceWorker', serviceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  if (locationDescriptor) Object.defineProperty(window, 'location', locationDescriptor);
});

describe('PwaUpdateNotice', () => {
  it('no activa la actualización con una ficha abierta', async () => {
    const user = userEvent.setup();
    const { waiting } = installWorkers();
    const view = render(<><div role="dialog" data-state="open">Ficha abierta</div><PwaUpdateNotice /></>);
    await user.click(await screen.findByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(screen.getByText('Primero cierra el formulario abierto.')).toBeVisible();

    view.rerender(<><div role="dialog" data-state="closed" /><PwaUpdateNotice /></>);
    await user.click(screen.getByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(waiting.postMessage).toHaveBeenCalledOnce();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('si otra pestaña activa la versión nueva, avisa aquí sin recargar por su cuenta', async () => {
    const user = userEvent.setup();
    const reload = mockReload();
    const { waiting, workers } = installWorkers();
    const view = render(<><div role="dialog" data-state="open">Ficha abierta</div><PwaUpdateNotice /></>);
    await screen.findByRole('button', { name: 'Actualizar GEO-MED' });
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText(/sigue con la versión anterior/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(reload).not.toHaveBeenCalled();

    view.rerender(<><div role="dialog" data-state="closed" /><PwaUpdateNotice /></>);
    await user.click(screen.getByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('la primera instalación no se presenta como actualización', async () => {
    const { workers, registration } = installWorkers({ waiting: false, controlled: false });
    render(<PwaUpdateNotice />);
    await act(async () => { await Promise.resolve(); });
    expect(workers.register).toHaveBeenCalled();
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    expect(registration.update).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Actualizar GEO-MED' })).not.toBeInTheDocument();
  });

  it('busca una versión nueva con la pestaña abierta y al volver a ella', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { registration } = installWorkers({ waiting: false });
    render(<PwaUpdateNotice />);
    await act(async () => { await Promise.resolve(); });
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
