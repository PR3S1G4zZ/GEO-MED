import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommittedActorSurveyDisclosure } from './CommittedActorSurveyDisclosure';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('requiere acciones separadas para ver respuestas y firma y revoca el archivo al cerrarlo', async () => {
  const fixture = {
    tipo_actor: 'Guía', tipo_documento: 'PA', numero_documento: 'QA-000123', nombre: 'Persona de prueba',
    respuestas: [1, 2, 3, 4, 5, 5, 4, 4], valoracion_global: 4, recomendacion: 3, sugerencias: 'Una señal adicional',
    autoriza_datos: true, autoriza_imagen: false, promedio: 3.5, tiene_firma: true,
  };
  const fetcher = vi.fn(async (url: string) =>
    url.endsWith('/signature')
      ? new Response(new Blob(['png'], { type: 'image/png' }))
      : Response.json(fixture)
  );
  vi.stubGlobal('fetch', fetcher);
  const create = vi.fn(() => 'blob:actor-signature');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const user = userEvent.setup();
  const view = render(<CommittedActorSurveyDisclosure recordId="point-a" token="private-token" />);
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.queryByText(fixture.numero_documento)).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Ver encuesta guardada' }));
  expect(await screen.findByText(fixture.numero_documento)).toBeVisible();
  expect(screen.getByText('Promedio: 3,50 / 5')).toBeVisible();
  expect(screen.getByText('Firma registrada')).toBeVisible();
  expect(screen.getByText(/Es privada y solo se puede ver/)).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenNthCalledWith(1, '/api/v1/inventory/point-a/actor-survey', expect.objectContaining({
    cache: 'no-store', headers: expect.any(Headers),
  }));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Ver firma de la encuesta' }));
  expect(await screen.findByRole('img', { name: 'Firma de la encuesta del actor' })).toBeVisible();
  expect(create).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenNthCalledWith(2, '/api/v1/inventory/point-a/actor-survey/signature', expect.objectContaining({ cache: 'no-store' }));
  const requests = fetcher.mock.calls as unknown as Array<[string, RequestInit]>;
  for (const [, opts] of requests) {
    expect(new Headers(opts.headers).get('Authorization')).toBe('Bearer private-token');
  }
  view.rerender(<CommittedActorSurveyDisclosure recordId="point-a" token="another-user-token" />);
  expect(screen.queryByText(fixture.numero_documento)).not.toBeInTheDocument();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:actor-signature'));
});

it('no dibuja datos ni firma si el servidor rechaza el acceso', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 403 })));
  const user = userEvent.setup();
  render(<CommittedActorSurveyDisclosure recordId="point-b" token="test-token" />);
  await user.click(screen.getByRole('button', { name: 'Ver encuesta guardada' }));
  expect(await screen.findByText('No tienes permiso para consultar esta encuesta.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Ver firma de la encuesta' })).not.toBeInTheDocument();
});
