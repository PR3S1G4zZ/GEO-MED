import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectorRecords } from './CollectorRecords';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('pagina con sesión, deduplica y permite consultar una ficha inactiva sin editarla', async () => {
  const inactive = { id: 'A', codigo: 'SEC-CUL-001', nombre: 'Casa cultural', estado: 'inactivo', sector_codigo: 'SEC-CUL' };
  const active = { id: 'B', codigo: 'SEC-CUL-002', nombre: 'Taller', estado: 'activo', sector_codigo: 'SEC-CUL' };
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:foto-privada'), revokeObjectURL: vi.fn() }));
  const seen: Array<[string, RequestInit]> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    seen.push([url, options]);
    if (url.includes('offset=0')) return Response.json({ items: [inactive], next_offset: 1 });
    if (url.includes('offset=1')) return Response.json({ items: [inactive, active], next_offset: null });
    if (url.endsWith('/actor-survey')) return Response.json({ promedio: 4, respuestas: [], tiene_firma: false });
    if (url.includes('/photos/')) return new Response('foto de prueba', { headers: { 'Content-Type': 'image/jpeg' } });
    return Response.json({ establishment: { comuna_nombre: 'Santa Elena', ficha: { descripcion: 'Descripción privada autorizada' }, fotografias: [{ id: 'foto-dos', orden: 2 }, { id: 'foto-uno', orden: 1 }] } });
  }));
  const ids = vi.fn();
  const user = userEvent.setup();
  render(<CollectorRecords token="authorized" onRowsChange={ids} />);
  expect(await screen.findByText(/Inactiva · no visible en el mapa/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cargar más fichas' }));
  expect(await screen.findByText('Taller')).toBeVisible();
  expect(screen.getAllByText('Casa cultural')).toHaveLength(1);
  await waitFor(() => expect(ids).toHaveBeenLastCalledWith(new Set(['a', 'b'])));
  await user.click(screen.getByRole('button', { name: 'Ver ficha Casa cultural' }));
  expect(await screen.findByText('Descripción privada autorizada')).toBeVisible();
  expect(await screen.findByRole('img', { name: 'Foto de portada' })).toBeVisible();
  expect(await screen.findByRole('img', { name: 'Foto 2' })).toBeVisible();
  expect(seen.filter(([url]) => url.includes('/photos/')).map(([url]) => url.split('/').pop())).toEqual(['foto-uno', 'foto-dos']);
  expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  // Anexo B (encuesta del actor) is administrator-only.
  expect(screen.queryByRole('button', { name: 'Ver encuesta guardada' })).not.toBeInTheDocument();
  expect(seen.some(([url]) => url.includes('/actor-survey'))).toBe(false);
  expect(seen.every(([, options]) => new Headers(options.headers).get('Authorization') === 'Bearer authorized' && options.cache === 'no-store')).toBe(true);
});
