import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeoLocalDatabase } from '../db/localDb';
import type { PublicEstablishment } from '../types/establishment';
import type {
  InventoryCaptureSubmission,
  InventoryPhotoInput,
  InventoryPrioritizationResult,
  InventoryPrioritizationScores,
} from '../types/inventory';
import { calculateInventoryPrioritization } from '../utils/inventoryPrioritization';
import { loadLocalInventoryExplorerRecords } from './inventoryRecords';
import {
  loadLocalEstablishmentsForMap,
  saveLocalInventoryCharacterization,
  saveLocalInventoryDraft,
  syncOneRecord,
  type SyncAdapter,
} from './syncEngine';

const ESTABLISHMENT_ID = '11111111-1111-4111-8111-111111111111';
const COVER_ID = '22222222-2222-4222-8222-222222222222';
const SECOND_PHOTO_ID = '33333333-3333-4333-8333-333333333333';
const SCORES: InventoryPrioritizationScores = {
  pertinencia: 3.5,
  accesibilidad: 3.5,
  sostenibilidad: 3.5,
  calidad_seguridad: 3.5,
  logistica: 3.5,
  articulacion: 3.5,
  promocion: 3.5,
};

function makeSubmission(id = ESTABLISHMENT_ID): InventoryCaptureSubmission {
  const photoBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' });
  const galleryPhotos: InventoryPhotoInput[] = [
    { id: COVER_ID, orden: 1, blob: photoBlob },
    {
      id: SECOND_PHOTO_ID,
      orden: 2,
      blob: new Blob([new Uint8Array([10, 11, 12])], { type: 'image/webp' }),
    },
  ];
  const submission: InventoryCaptureSubmission = {
    id,
    tipo: 'Equipamiento deportivo',
    nombre: 'Equipamiento de prueba',
    comuna_codigo: '90',
    comuna_nombre: 'Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    sector_codigo: 'DEP',
    priorizacion: SCORES,
    version_formula: 'v1',
    fotografias: galleryPhotos,
    gps: {
      latitud: 6.2089,
      longitud: -75.4995,
      precision_gps: 11,
      metodo: 'web_geolocation',
      fecha_captura: '2026-12-12T10:00:00.000Z',
    },
    ruta: 'Ruta de prueba',
    direccion: 'Dirección sintética 1',
    contacto_privado: 'Contacto privado sintético',
  };
  return submission;
}

function commitRecord(
  id: string,
  result?: InventoryPrioritizationResult
): PublicEstablishment & { priorizacion?: InventoryPrioritizationResult } {
  return {
    id,
    codigo: 'DEP-001',
    nombre: 'Equipamiento de prueba',
    comuna_codigo: '90',
    comuna_nombre: 'Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    latitud: 6.2089,
    longitud: -75.4995,
    precision_gps: 11,
    fecha_captura: '2026-12-12T10:00:00.000Z',
    estado: 'activo',
    fotografia_url: null,
    miniatura_url: null,
    sync_state: 'synced',
    ...(result ? { priorizacion: result } : {}),
  };
}

describe('persistencia y sincronización local de ficha de inventario', () => {
  let db: GeoLocalDatabase;

  beforeEach(async () => {
    db = new GeoLocalDatabase(`inventory_test_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('guarda sector, criterios, resultado local y galería con UUIDs estables', async () => {
    const submission = makeSubmission();
    const record = await saveLocalInventoryCharacterization(submission, db);

    expect(record.sector_codigo).toBe('DEP');
    expect(record.priorizacion).toEqual(SCORES);
    expect(record.priorizacion_resultado).toMatchObject({
      version_formula: 'v1',
      puntaje_total: 70,
      clasificacion: 'incluida',
    });
    expect(record.responsable).toBeNull();
    expect(record.consentimiento).toBeNull();

    const cover = await db.fileBlobs.get(`${ESTABLISHMENT_ID}:fotografia`);
    expect(cover).toMatchObject({ foto_id: COVER_ID, orden: 1 });
    const gallery = await db.fileBlobs
      .where('[establecimiento_id+tipo]')
      .equals([ESTABLISHMENT_ID, 'fotografia_galeria'])
      .toArray();
    expect(gallery).toHaveLength(1);
    expect(gallery[0]).toMatchObject({ foto_id: SECOND_PHOTO_ID, orden: 2 });
    expect(await db.syncQueue.get(ESTABLISHMENT_ID)).toMatchObject({ status: 'pending' });
  });

  it('conserva UUID/manifiesto y sube solo las fotos faltantes con resultado servidor', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const localResult = calculateInventoryPrioritization(SCORES);
    const serverResult = {
      ...localResult,
      // Simula diferencia flotante inocua entre runtimes.
      puntaje_total: localResult.puntaje_total + 5e-7,
    };
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_photos: [COVER_ID, SECOND_PHOTO_ID],
        priorizacion_resultado: serverResult,
      })),
      uploadStagedFile: vi.fn(async (_id, tipo, _blob, checksum) => ({ tipo, checksum })),
      uploadStagedGalleryPhoto: vi.fn(async (_id, photoId, _blob, checksum) => ({
        tipo: 'fotografia',
        id: photoId,
        mime_type: 'image/jpeg',
        tamano: 3,
        checksum,
      })),
      commitStagedEstablishment: vi.fn(async () => ({
        establishment: commitRecord(ESTABLISHMENT_ID, serverResult),
        idempotent: false,
      })),
    };

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter })).toBe(true);

    const staged = vi.mocked(adapter.upsertStaging).mock.calls[0]?.[1];
    expect(vi.mocked(adapter.upsertStaging)).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      expect.objectContaining({
        sector_codigo: 'DEP',
        tipo: 'Equipamiento deportivo',
        priorizacion: SCORES,
        version_formula: 'v1',
        gps: expect.objectContaining({ metodo: 'web_geolocation' }),
        fecha_captura: '2026-12-12T10:00:00.000Z',
        fotografias: expect.arrayContaining([
          expect.objectContaining({ id: COVER_ID, orden: 1 }),
          expect.objectContaining({ id: SECOND_PHOTO_ID, orden: 2 }),
        ]),
      }),
      'synthetic-token'
    );
    expect(staged).not.toHaveProperty('responsable');
    expect(staged).not.toHaveProperty('consentimiento');
    expect(staged).not.toHaveProperty('expected_files');
    const coverRecord = await db.fileBlobs.get(`${ESTABLISHMENT_ID}:fotografia`);
    expect(staged && 'fotografias' in staged ? staged.fotografias[0]?.sha256 : undefined).toBe(
      coverRecord?.sha256
    );
    expect(adapter.uploadStagedFile).not.toHaveBeenCalled();
    expect(adapter.uploadStagedGalleryPhoto).toHaveBeenCalledTimes(2);
    expect(adapter.uploadStagedGalleryPhoto).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      COVER_ID,
      expect.anything(),
      expect.any(String),
      'synthetic-token'
    );
    expect(adapter.uploadStagedGalleryPhoto).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      SECOND_PHOTO_ID,
      expect.anything(),
      expect.any(String),
      'synthetic-token'
    );
    expect(adapter.commitStagedEstablishment).toHaveBeenCalledTimes(1);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      codigo: 'DEP-001',
      sync_state: 'synced',
      priorizacion_resultado: serverResult,
    });
  });

  it('preserva la ficha y no confirma cuando el resultado del servidor difiere de la fórmula local', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const localResult = calculateInventoryPrioritization(SCORES);
    const serverResult = { ...localResult, puntaje_total: localResult.puntaje_total + 0.01 };
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_photos: [],
        priorizacion_resultado: serverResult,
      })),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(),
    };

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter })).toBe(false);
    expect(adapter.uploadStagedFile).not.toHaveBeenCalled();
    expect(adapter.uploadStagedGalleryPhoto).not.toHaveBeenCalled();
    expect(adapter.commitStagedEstablishment).not.toHaveBeenCalled();
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      sync_state: 'failed',
      priorizacion_resultado: serverResult,
      sync_error: expect.stringContaining('no coincide'),
    });
  });

  it('reintenta una foto parcial con el mismo UUID y el mismo manifiesto', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const serverResult = calculateInventoryPrioritization(SCORES);
    let uploadAttempts = 0;
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_photos: [SECOND_PHOTO_ID],
        priorizacion_resultado: serverResult,
      })),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(async (_id, photoId, _blob, checksum) => {
        uploadAttempts += 1;
        if (uploadAttempts === 1) throw new Error('Fallo de red de prueba');
        return {
          tipo: 'fotografia',
          id: photoId,
          mime_type: 'image/webp',
          tamano: 3,
          checksum,
        };
      }),
      commitStagedEstablishment: vi.fn(async () => ({
        establishment: commitRecord(ESTABLISHMENT_ID, serverResult),
        idempotent: false,
      })),
    };

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter })).toBe(false);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({ sync_state: 'failed' });
    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter })).toBe(true);

    const calls = vi.mocked(adapter.upsertStaging).mock.calls;
    const firstManifest = calls[0]?.[1];
    const retryManifest = calls[1]?.[1];
    expect(firstManifest && 'fotografias' in firstManifest ? firstManifest.fotografias : null).toEqual(
      retryManifest && 'fotografias' in retryManifest ? retryManifest.fotografias : null
    );
    expect(adapter.uploadStagedGalleryPhoto).toHaveBeenNthCalledWith(
      1,
      ESTABLISHMENT_ID,
      SECOND_PHOTO_ID,
      expect.anything(),
      expect.any(String),
      'synthetic-token'
    );
    expect(adapter.uploadStagedGalleryPhoto).toHaveBeenNthCalledWith(
      2,
      ESTABLISHMENT_ID,
      SECOND_PHOTO_ID,
      expect.anything(),
      expect.any(String),
      'synthetic-token'
    );
    expect(adapter.commitStagedEstablishment).toHaveBeenCalledTimes(1);
  });

  it('no crea una ficha pendiente si falta una ubicación GPS válida', async () => {
    const invalid = makeSubmission();
    invalid.gps = { ...invalid.gps, latitud: 0, longitud: 0 };

    await expect(saveLocalInventoryCharacterization(invalid, db)).rejects.toThrow('GPS real');
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toBeUndefined();
    expect(await db.syncQueue.get(ESTABLISHMENT_ID)).toBeUndefined();
  });

  it('guarda borradores sin coordenadas inventadas ni cola de sync y los excluye del mapa', async () => {
    const photoBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    const draft = await saveLocalInventoryDraft(
      {
        id: ESTABLISHMENT_ID,
        nombre: 'Borrador de prueba',
        tipo: 'Cancha',
        comuna_codigo: '10',
        comuna_nombre: 'La Candelaria',
        gps: {
          latitud: 6.2442,
          longitud: -75.5812,
          precision_gps: 0,
          metodo: 'web_geolocation',
          fecha_captura: '2026-12-12T10:00:00.000Z',
        },
        sector_codigo: 'DEP',
        priorizacion: { pertinencia: 3.5 },
        fotografias: [{ id: COVER_ID, orden: 1, blob: photoBlob }],
        contacto_privado: 'No se expone',
      },
      db
    );

    expect(draft).toMatchObject({
      sync_state: 'draft',
      latitud: null,
      longitud: null,
      precision_gps: null,
      priorizacion: { pertinencia: 3.5 },
      contacto_privado: 'No se expone',
    });
    expect(await db.syncQueue.get(ESTABLISHMENT_ID)).toBeUndefined();
    expect(await loadLocalEstablishmentsForMap(db)).toEqual([]);
    const explorer = await loadLocalInventoryExplorerRecords(db);
    expect(explorer).toHaveLength(1);
    expect(explorer[0]).toMatchObject({
      sector_codigo: 'DEP',
      gps: null,
      fotografias: [{ id: COVER_ID, orden: 1 }],
    });
    expect(explorer[0]).not.toHaveProperty('contacto_privado');
    expect(await db.fileBlobs.get(`${ESTABLISHMENT_ID}:fotografia`)).toMatchObject({
      foto_id: COVER_ID,
      orden: 1,
    });
  });
});
