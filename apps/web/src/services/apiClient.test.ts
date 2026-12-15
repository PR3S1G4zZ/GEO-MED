import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';

const ESTABLISHMENT_ID = '11111111-1111-4111-8111-111111111111';
const PHOTO_ID = '22222222-2222-4222-8222-222222222222';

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
});
