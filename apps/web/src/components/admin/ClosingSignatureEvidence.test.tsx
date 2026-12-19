import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ClosingSignatureEvidence } from './ClosingSignatureEvidence';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('consulta solo el estado hasta que Admin abre la firma privada y la descarta al cerrarla', async () => {
  const create = vi.fn(() => 'blob:test-signature');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const fetchSpy = vi.fn(async (resource: RequestInfo | URL, options?: RequestInit) => {
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer test-only-token');
    expect(options?.cache).toBe('no-store');
    return String(resource).endsWith('?summary=1')
      ? Response.json({ tiene_firma: true })
      : new Response(new Blob(['fake png'], { type: 'image/png' }));
  });
  vi.stubGlobal('fetch', fetchSpy);
  render(<ClosingSignatureEvidence recordId="test-record" token="test-only-token" />);
  const open = await screen.findByRole('button', { name: 'Ver firma del cierre' });
  expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual(['/api/v1/admin/establishments/test-record/closing-signature?summary=1']);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(open);
  expect(await screen.findByRole('img', { name: 'Firma de las autorizaciones del punto' })).toHaveAttribute('src', 'blob:test-signature');
  expect(fetchSpy.mock.calls[1]?.[0]).toBe('/api/v1/admin/establishments/test-record/closing-signature');
  await user.click(screen.getByRole('button', { name: 'Ocultar firma del cierre' }));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:test-signature'));
});
