import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GeoLocalDatabase } from '../db/localDb';
import {
  computeBackoffMs,
  runPendingSyncQueue,
  saveLocalCharacterization,
  syncOneRecord,
  type SyncAdapter,
} from './syncEngine';
import type { CharacterizationSubmission } from '../components/form/CharacterizationFormDialog';
import { ApiError } from './apiClient';

function makeSubmission(id: string): CharacterizationSubmission {
  const photoBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' });
  const thumbnailBlob = new Blob([new Uint8Array([5, 6])], { type: 'image/jpeg' });
  const signatureBlob = new Blob([new Uint8Array([7, 8, 9])], { type: 'image/png' });
  return {
    id,
    nombre: 'Café Santa Elena',
    responsable: 'Ana María',
    comuna_codigo: '90',
    comuna_nombre: 'Corregimiento de Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    latitud: 6.2089,
    longitud: -75.4995,
    precision_gps: 11,
    fecha_captura: '2026-12-12T10:00:00.000Z',
    photoBlob,
    thumbnailBlob,
    photoDataUrl: 'data:image/jpeg;base64,AQIDBA==',
    thumbnailDataUrl: 'data:image/jpeg;base64,BQY=',
    signatureBlob,
    signaturePreviewUrl: 'data:image/png;base64,BwgJ',
    consentimiento: {
      nombre_firmante: 'Ana María',
      aceptado: true,
      version_terminos: 'v1.0-provisional',
      hash_contenido: 'abc123',
      fecha_aceptacion: '2026-12-12T10:00:00.000Z',
    },
    asDraft: false,
  };
}

describe('Persistencia local IndexedDB y Motor de Sincronización (F4)', () => {
  let db: GeoLocalDatabase;

  beforeEach(async () => {
    db = new GeoLocalDatabase(`test_db_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  it('persiste registros y Blobs tras recarga simulada y recupera subida parcial sin duplicados', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    await saveLocalCharacterization(makeSubmission(id), db);

    // Simula reapertura de IndexedDB con el mismo nombre
    const reopened = new GeoLocalDatabase(db.name);
    await reopened.open();

    const stored = await reopened.establishments.get(id);
    expect(stored?.sync_state).toBe('pending');
    expect(stored?.codigo).toBe('PEND');
    const blobs = await reopened.fileBlobs.where('establecimiento_id').equals(id).toArray();
    expect(blobs).toHaveLength(3);

    // Simula que fotografia y miniatura ya habían subido antes de caer la red; falta solo 'firma'
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_files: ['firma'],
      })),
      uploadStagedFile: vi.fn(async (_id, tipo, _blob, sha) => ({
        tipo,
        checksum: sha,
      })),
      commitStagedEstablishment: vi.fn(async () => ({
        idempotent: false,
        establishment: {
          id,
          codigo: '1001',
          nombre: 'Café Santa Elena',
          comuna_codigo: '90',
          comuna_nombre: 'Corregimiento de Santa Elena',
          barrio_codigo: null,
          barrio_nombre: null,
          latitud: 6.2089,
          longitud: -75.4995,
          precision_gps: 11,
          fecha_captura: '2026-12-12T10:00:00.000Z',
          estado: 'activo' as const,
          fotografia_url: '/api/v1/files/public/1',
          miniatura_url: '/api/v1/files/public/2',
          sync_state: 'synced' as const,
        },
      })),
    };

    const ok = await syncOneRecord(id, 'jwt-token', { db: reopened, adapter });
    expect(ok).toBe(true);
    // Solo subió el archivo faltante ('firma'), recuperando la subida parcial
    expect(adapter.uploadStagedFile).toHaveBeenCalledTimes(1);
    expect(adapter.uploadStagedFile).toHaveBeenCalledWith(
      id,
      'firma',
      expect.anything(),
      expect.any(String),
      'jwt-token'
    );

    const after = await reopened.establishments.get(id);
    expect(after?.sync_state).toBe('synced');
    expect(after?.codigo).toBe('1001');

    // Reintento posterior sobre mismo ID no vuelve a llamar al servidor (idempotencia local)
    const ok2 = await syncOneRecord(id, 'jwt-token', { db: reopened, adapter });
    expect(ok2).toBe(true);
    expect(adapter.commitStagedEstablishment).toHaveBeenCalledTimes(1);
  });

  it('conserva datos locales ante error de servidor y calcula backoff exponencial', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    await saveLocalCharacterization(makeSubmission(id), db);

    const failingAdapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => {
        throw new ApiError('Error interno temporal', 500, 'SERVER_ERROR');
      }),
      uploadStagedFile: vi.fn(),
      commitStagedEstablishment: vi.fn(),
    };

    const summary = await runPendingSyncQueue('jwt-token', {
      db,
      adapter: failingAdapter,
      forceAll: true,
    });

    expect(summary.attempted).toBe(1);
    expect(summary.failed).toBe(1);

    const stored = await db.establishments.get(id);
    expect(stored?.sync_state).toBe('failed');
    expect(stored?.sync_error).toContain('Error interno temporal');
    expect(stored?.retry_count).toBe(1);
    // Blobs preservados íntegros
    expect(await db.fileBlobs.where('establecimiento_id').equals(id).count()).toBe(3);
    expect(computeBackoffMs(1)).toBe(6000);
    expect(computeBackoffMs(3)).toBe(24000);
  });

  it('ante un 401 conserva la ficha con el motivo exacto y la deja lista para reintentar al iniciar sesión', async () => {
    const id = '33333333-3333-4333-8333-333333333333';
    await saveLocalCharacterization(makeSubmission(id), db);

    const rejecting: SyncAdapter = {
      upsertStaging: vi.fn(async () => {
        throw new ApiError('token vencido', 401, 'UNAUTHORIZED');
      }),
      uploadStagedFile: vi.fn(),
      commitStagedEstablishment: vi.fn(),
    };
    const before = Date.now();

    await runPendingSyncQueue('jwt-viejo', { db, adapter: rejecting, forceAll: true });

    const stored = await db.establishments.get(id);
    expect(stored?.sync_state).toBe('failed');
    expect(stored?.sync_error).toContain('sesión venció');
    expect(stored?.sync_error).toContain('401');
    expect(stored?.sync_error).toContain('token vencido');
    expect(stored?.retry_count).toBe(0);
    expect(stored?.next_retry_at).toBeLessThanOrEqual(Date.now());
    expect(stored?.next_retry_at).toBeGreaterThanOrEqual(before);
    expect(await db.fileBlobs.where('establecimiento_id').equals(id).count()).toBe(3);
  });
});
