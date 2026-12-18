import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { useAppStore } from '../store/useAppStore';

const ESTABLISHMENT_ID = '11111111-1111-4111-8111-111111111111';
const PHOTO_ID = '22222222-2222-4222-8222-222222222222';
const OLD_PHOTO_ID = '33333333-3333-4333-8333-333333333333';

describe('adaptador HTTP de fotos de inventario', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sube cada foto al slot UUID estable con autorización y checksum', async () => {
    const checksum = 'a'.repeat(64);
    const response = {
      tipo: 'fotografia',
      id: PHOTO_ID,
      mime_type: 'image/jpeg',
      tamano: 3,
      checksum,
    };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(response), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiClient.uploadStagedGalleryPhoto(
      ESTABLISHMENT_ID,
      PHOTO_ID,
      new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
      checksum,
      'synthetic-token'
    );

    expect(result).toEqual(response);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `/api/v1/sync/establishments/${ESTABLISHMENT_ID}/files/fotografias/${PHOTO_ID}`
    );
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer synthetic-token');
    expect(headers.get('X-File-SHA256')).toBe(checksum);
    expect(init.method).toBe('PUT');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('file')).not.toBeNull();
  });

  it('actualiza una ficha numerada y sincroniza reemplazo, eliminación y orden por UUID', async () => {
    const responses = [
      new Response(JSON.stringify({ establishment: { id: ESTABLISHMENT_ID, codigo: 'DEP-001' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
      new Response(JSON.stringify({ id: PHOTO_ID, checksum: 'b'.repeat(64) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
      new Response(null, { status: 204 }),
      new Response(null, { status: 204 }),
    ];
    const fetchMock = vi.fn(async () => responses.shift()!);
    vi.stubGlobal('fetch', fetchMock);

    const updated = await apiClient.updateInventory(
      ESTABLISHMENT_ID,
      { nombre: 'Nombre editado', priorizacion: {
        pertinencia: 3,
        accesibilidad: 3,
        sostenibilidad: 3,
        calidad_seguridad: 3,
        logistica: 3,
        articulacion: 3,
        promocion: 3,
      } },
      'admin-token'
    );
    expect(updated.establishment).toEqual({ id: ESTABLISHMENT_ID, codigo: 'DEP-001' });

    const checksum = 'b'.repeat(64);
    await apiClient.uploadInventoryPhoto(
      ESTABLISHMENT_ID,
      PHOTO_ID,
      new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
      checksum,
      'admin-token',
      OLD_PHOTO_ID
    );
    await apiClient.deleteInventoryPhoto(ESTABLISHMENT_ID, OLD_PHOTO_ID, 'admin-token');
    await apiClient.reorderInventoryPhotos(ESTABLISHMENT_ID, [PHOTO_ID], 'admin-token');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [patchUrl, patchInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(patchUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}`);
    expect(patchInit.method).toBe('PATCH');
    expect(new Headers(patchInit.headers).get('Authorization')).toBe('Bearer admin-token');
    const patchBody = JSON.parse(String(patchInit.body)) as Record<string, unknown>;
    expect(patchBody).toMatchObject({ nombre: 'Nombre editado' });
    expect(patchBody).not.toHaveProperty('sector_codigo');
    expect(patchBody).not.toHaveProperty('capturado_por_id');

    const [photoUrl, photoInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(photoUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}/photos/${PHOTO_ID}`);
    expect(photoInit.method).toBe('PUT');
    const photoHeaders = new Headers(photoInit.headers);
    expect(photoHeaders.get('X-File-SHA256')).toBe(checksum);
    expect(photoHeaders.get('X-Replace-Photo-ID')).toBe(OLD_PHOTO_ID);

    const [deleteUrl, deleteInit] = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(deleteUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}/photos/${OLD_PHOTO_ID}`);
    expect(deleteInit.method).toBe('DELETE');

    const [orderUrl, orderInit] = fetchMock.mock.calls[3] as unknown as [string, RequestInit];
    expect(orderUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}/photos/order`);
    expect(orderInit.method).toBe('PUT');
    expect(JSON.parse(String(orderInit.body))).toEqual({ photo_ids: [PHOTO_ID] });
  });

  it('lee detalle privado y descarga fotos con Authorization Bearer y sin token en URL', async () => {
    const detail = {
      establishment: {
        id: ESTABLISHMENT_ID,
        codigo: 'DEP-001',
        nombre: 'Cancha de prueba',
        comuna_codigo: '90',
        comuna_nombre: 'Santa Elena',
        barrio_codigo: null,
        barrio_nombre: null,
        latitud: 6.2,
        longitud: -75.5,
        precision_gps: 10,
        fecha_captura: '2026-12-12T10:00:00.000Z',
        creado_por: ESTABLISHMENT_ID,
        creado_por_nombre: 'Recolector de prueba',
        sector_codigo: 'DEP',
        gps: {
          latitud: 6.2,
          longitud: -75.5,
          precision_gps: 10,
          metodo: 'web_geolocation',
          fecha_captura: '2026-12-12T10:00:00.000Z',
        },
        ficha: { tipo: 'Cancha' },
        priorizaciones: [],
        fotografias: [],
      },
    };
    const photoBytes = new Uint8Array([4, 5, 6]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(photoBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const loaded = await apiClient.fetchInventoryDetail(ESTABLISHMENT_ID, 'admin-token');
    const photo = await apiClient.fetchPrivateInventoryPhoto(ESTABLISHMENT_ID, PHOTO_ID, 'admin-token');

    expect(loaded).toEqual(detail);
    expect(photo.type).toBe('image/jpeg');
    expect(photo.size).toBe(photoBytes.length);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [detailUrl, detailInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(detailUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}`);
    expect(detailInit.method).toBe('GET');
    expect(new Headers(detailInit.headers).get('Authorization')).toBe('Bearer admin-token');

    const [photoUrl, photoInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(photoUrl).toBe(`/api/v1/inventory/${ESTABLISHMENT_ID}/photos/${PHOTO_ID}`);
    expect(photoUrl).not.toContain('token=');
    expect(photoInit.method).toBe('GET');
    expect(photoInit.cache).toBe('no-store');
    expect(new Headers(photoInit.headers).get('Authorization')).toBe('Bearer admin-token');
    expect(new Headers(photoInit.headers).get('Accept')).toBe('image/*');
  });

  it('exporta GeoJSON autorizado de inventario A+C con token admin', async () => {
    const geojson = { type: 'FeatureCollection', features: [] };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(geojson), {
        status: 200,
        headers: { 'Content-Type': 'application/geo+json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const blob = await apiClient.exportAuthorizedInventory('admin-token', { comuna: '90' });
    expect(blob.size).toBeGreaterThan(0);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/admin/export/inventory?comuna=90');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer admin-token');
  });
});

describe('rechazo 401 del servidor', () => {
  const user = { id: 'u1', nombre: 'Ana', email: 'ana@medellin.local', rol: 'recolector' } as const;

  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ authSession: null, authNotice: null, loginModalOpen: false });
  });

  it('con token cierra la sesión actual y pide iniciar sesión', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'token expirado' }), { status: 401 })));
    useAppStore.getState().setAuthSession({ token: 'vencido', user });

    await expect(apiClient.fetchInventoryDetail(ESTABLISHMENT_ID, 'vencido')).rejects.toMatchObject({ status: 401 });

    expect(useAppStore.getState().authSession).toBeNull();
    expect(useAppStore.getState().loginModalOpen).toBe(true);
  });

  it('un login con credenciales erróneas (sin token) no es una sesión vencida', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'credenciales inválidas' }), { status: 401 })));
    useAppStore.getState().setAuthSession({ token: 'vigente', user });

    await expect(apiClient.login('a@b.c', 'mala')).rejects.toMatchObject({ status: 401 });

    expect(useAppStore.getState().authSession?.token).toBe('vigente');
  });
});
