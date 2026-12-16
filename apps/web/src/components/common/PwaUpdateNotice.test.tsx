import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaUpdateNotice } from './PwaUpdateNotice';

const serviceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

function installWaitingWorker() {
  const waiting = Object.assign(new EventTarget(), { postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), { waiting, installing: null });
  const workers = Object.assign(new EventTarget(), {
    controller: {},
    register: vi.fn().mockResolvedValue(registration),
  });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workers });
  return { waiting, workers };
}

afterEach(() => {
  if (serviceWorkerDescriptor) Object.defineProperty(navigator, 'serviceWorker', serviceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('PwaUpdateNotice', () => {
  it('no activa la actualización con una ficha abierta', async () => {
    const user = userEvent.setup();
    const { waiting } = installWaitingWorker();
    const view = render(<><div role="dialog" data-state="open">Ficha abierta</div><PwaUpdateNotice /></>);
    await user.click(await screen.findByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(screen.getByText('Primero cierra el formulario abierto.')).toBeVisible();

    view.rerender(<><div role="dialog" data-state="closed" /><PwaUpdateNotice /></>);
    await user.click(screen.getByRole('button', { name: 'Actualizar GEO-MED' }));
    expect(waiting.postMessage).toHaveBeenCalledOnce();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('no confirma por su cuenta la activación desde otra pestaña', async () => {
    const { waiting, workers } = installWaitingWorker();
    render(<PwaUpdateNotice />);
    await screen.findByRole('button', { name: 'Actualizar GEO-MED' });
    act(() => workers.dispatchEvent(new Event('controllerchange')));
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Actualizar GEO-MED' })).not.toBeInTheDocument();
  });
});
