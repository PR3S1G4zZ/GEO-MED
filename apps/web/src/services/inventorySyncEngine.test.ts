import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeoLocalDatabase } from '../db/localDb';
import type { PublicEstablishment } from '../types/establishment';
import type {
  InventoryCaptureSubmission,
  InventoryEditSubmission,
  InventoryPhotoInput,
  InventoryPrioritizationResult,
  InventoryPrioritizationScores,
} from '../types/inventory';
import type {
  InventoryPrioritizationHistory,
  InventoryPrivateDetailResponse,
} from '../types/sync';
import { calculateInventoryPrioritization } from '../utils/inventoryPrioritization';
import { loadLocalInventoryExplorerRecords } from './inventoryRecords';
import { ApiError } from './apiClient';
import {
  loadLocalEstablishmentsForMap,
  runPendingSyncQueue,
  saveLocalInventoryCharacterization,
  saveLocalInventoryDraft,
  saveLocalInventoryEdit,
  syncOneRecord,
  type SyncAdapter,
} from './syncEngine';

const ESTABLISHMENT_ID = '11111111-1111-4111-8111-111111111111';
const COVER_ID = '22222222-2222-4222-8222-222222222222';
const SECOND_PHOTO_ID = '33333333-3333-4333-8333-333333333333';
const CAPTURE_USER_ID = '44444444-4444-4444-8444-444444444444';
const ADMIN_USER_ID = '55555555-5555-4555-8555-555555555555';
const NEW_PHOTO_ID = '66666666-6666-4666-8666-666666666666';
const CAPTURE_USER = { id: CAPTURE_USER_ID, nombre: 'Recolectora de prueba', rol: 'recolector' as const };
const OTHER_USER = { id: '77777777-7777-4777-8777-777777777777', nombre: 'Otra persona', rol: 'recolector' as const };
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
    capturado_por_id: CAPTURE_USER_ID,
    capturado_por_nombre: CAPTURE_USER.nombre,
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

function privateEvaluation(
  scores: InventoryPrioritizationScores,
  result: InventoryPrioritizationResult,
  createdAt: string
): InventoryPrioritizationHistory {
  return {
    ...scores,
    ...result,
    usuario_id: CAPTURE_USER_ID,
    creado_en: createdAt,
  };
}

function privateDetail(evaluations: InventoryPrioritizationHistory[]): InventoryPrivateDetailResponse {
  return {
    establishment: {
      id: ESTABLISHMENT_ID,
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
      sector_codigo: 'DEP',
      gps: null,
      ficha: null,
      priorizaciones: evaluations,
      fotografias: [],
    },
  };
}

describe('persistencia y sincronización local de ficha de inventario', () => {
  let db: GeoLocalDatabase;

  beforeEach(async () => {
    db = new GeoLocalDatabase(`inventory_test_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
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

  it('envía el cierre privado sin encuesta, lo conserva mientras está pendiente y lo borra al confirmar', async () => {
    const cierre = {
      autoriza_datos: true, autoriza_imagen: true,
      firma_data_url: 'data:image/png;base64,cHJ1ZWJh',
      version_terminos: 'prueba-cierre-v1',
    };
    await saveLocalInventoryCharacterization({ ...makeSubmission(), cierre_autorizaciones: cierre }, db);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toHaveProperty('cierre_autorizaciones', cierre);
    expect(JSON.stringify(await loadLocalInventoryExplorerRecords(db))).not.toContain(cierre.firma_data_url);

    const result = calculateInventoryPrioritization(SCORES);
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false, missing_photos: [], priorizacion_resultado: result,
      })),
      uploadStagedFile: vi.fn(),
      commitStagedEstablishment: vi.fn(async () => ({
        establishment: commitRecord(ESTABLISHMENT_ID, result), idempotent: false,
      })),
    };
    expect(await syncOneRecord(ESTABLISHMENT_ID, 'test-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(true);
    const staged = vi.mocked(adapter.upsertStaging).mock.calls[0]?.[1];
    expect(staged).toHaveProperty('cierre_autorizaciones', cierre);
    expect(staged).not.toHaveProperty('encuesta_actor');
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toHaveProperty('cierre_autorizaciones', null);
  });

  it('no encola una ficha del nuevo cierre si falta una autorización o la matriz', async () => {
    const cierre = {
      autoriza_datos: true, autoriza_imagen: false,
      firma_data_url: 'data:image/png;base64,cHJ1ZWJh', version_terminos: 'prueba-cierre-v1',
    };
    await expect(saveLocalInventoryCharacterization({ ...makeSubmission(), cierre_autorizaciones: cierre }, db))
      .rejects.toThrow('ambas autorizaciones');
    await expect(saveLocalInventoryCharacterization({
      ...makeSubmission(), priorizacion: undefined, cierre_autorizaciones: { ...cierre, autoriza_imagen: true },
    }, db)).rejects.toThrow('priorización');
    expect(await db.syncQueue.get(ESTABLISHMENT_ID)).toBeUndefined();
  });

  it('conserva UUID/manifiesto, envía la encuesta privada y la retira de la copia local tras sincronizar', async () => {
    const survey = {
      tipo_actor: 'Operador', tipo_documento: 'PA' as const, numero_documento: 'QA-001',
      nombre: 'Actor ficticio', respuestas: Array(8).fill(4), valoracion_global: 5,
      recomendacion: 4, autoriza_datos: true, autoriza_imagen: false, firma_data_url: 'fixture',
    };
    await saveLocalInventoryCharacterization({ ...makeSubmission(), encuesta_actor: survey }, db);
    const fieldList = await loadLocalInventoryExplorerRecords(db);
    expect(JSON.stringify(fieldList)).not.toContain('QA-001');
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

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(true);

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
    expect(staged).toHaveProperty('encuesta_actor', survey);
    expect((await db.establishments.get(ESTABLISHMENT_ID))?.encuesta_actor).toBeNull();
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

  it('recupera el resultado autoritativo cuando se perdió la respuesta del commit', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const localResult = calculateInventoryPrioritization(SCORES);
    const serverResult = { ...localResult, puntaje_total: localResult.puntaje_total + 5e-7 };
    const adminScores = { ...SCORES, pertinencia: 2.5 };
    const latestAdminResult = calculateInventoryPrioritization(adminScores);
    const adapter: SyncAdapter = {
      upsertStaging: vi
        .fn()
        .mockResolvedValueOnce({
          already_synced: false,
          missing_photos: [],
          priorizacion_resultado: serverResult,
        })
        .mockResolvedValueOnce({ already_synced: true, codigo: 'DEP-001' }),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(async () => {
        throw new Error('Tiempo de espera agotado después de confirmar en servidor');
      }),
      fetchInventoryDetail: vi.fn(async () =>
        privateDetail([
          privateEvaluation(SCORES, serverResult, '2026-12-12T10:01:00.000Z'),
          privateEvaluation(adminScores, latestAdminResult, '2026-12-14T10:01:00.000Z'),
        ])
      ),
    };

    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', {
        db,
        adapter,
        currentUser: CAPTURE_USER,
      })
    ).toBe(false);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      sync_state: 'failed',
      priorizacion_resultado: serverResult,
    });

    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', {
        db,
        adapter,
        currentUser: CAPTURE_USER,
      })
    ).toBe(true);
    expect(adapter.fetchInventoryDetail).toHaveBeenCalledWith(ESTABLISHMENT_ID, 'synthetic-token');
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      codigo: 'DEP-001',
      sync_state: 'synced',
      priorizacion: adminScores,
      priorizacion_resultado: latestAdminResult,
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

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(false);
    expect(adapter.uploadStagedFile).not.toHaveBeenCalled();
    expect(adapter.uploadStagedGalleryPhoto).not.toHaveBeenCalled();
    expect(adapter.commitStagedEstablishment).not.toHaveBeenCalled();
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      sync_state: 'failed',
      priorizacion_resultado: serverResult,
      sync_error: expect.stringContaining('no coincide'),
    });
  });

  it('bloquea una captura pendiente bajo otra sesión y la habilita al volver a la persona autora', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const serverResult = calculateInventoryPrioritization(SCORES);
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_photos: [],
        priorizacion_resultado: serverResult,
      })),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(async () => ({
        establishment: commitRecord(ESTABLISHMENT_ID, serverResult),
        idempotent: false,
      })),
    };

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'wrong-token', { db, adapter, currentUser: OTHER_USER })).toBe(false);
    expect(adapter.upsertStaging).not.toHaveBeenCalled();
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      sync_state: 'failed',
      sync_error: expect.stringContaining(CAPTURE_USER.nombre),
    });

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'owner-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(true);
    expect(adapter.upsertStaging).toHaveBeenCalledTimes(1);
  });

  it('reanuda una fila que quedó en syncing tras cerrar la PWA', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    await db.establishments.update(ESTABLISHMENT_ID, { sync_state: 'syncing' });
    await db.syncQueue.update(ESTABLISHMENT_ID, { status: 'syncing' });
    const serverResult = calculateInventoryPrioritization(SCORES);
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => ({
        already_synced: false,
        missing_photos: [],
        priorizacion_resultado: serverResult,
      })),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(async () => ({
        establishment: commitRecord(ESTABLISHMENT_ID, serverResult),
        idempotent: false,
      })),
    };

    const result = await runPendingSyncQueue('synthetic-token', {
      db,
      adapter,
      currentUser: CAPTURE_USER,
    });
    expect(result).toMatchObject({ attempted: 1, synced: 1, failed: 0 });
    expect(adapter.upsertStaging).toHaveBeenCalledTimes(1);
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

    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(false);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({ sync_state: 'failed' });
    expect(await syncOneRecord(ESTABLISHMENT_ID, 'synthetic-token', { db, adapter, currentUser: CAPTURE_USER })).toBe(true);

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
        capturado_por_id: CAPTURE_USER_ID,
        capturado_por_nombre: CAPTURE_USER.nombre,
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
    expect(explorer[0]).not.toHaveProperty('capturado_por_id');
    expect(explorer[0]).not.toHaveProperty('ultimo_editor_por_id');
    expect(await db.fileBlobs.get(`${ESTABLISHMENT_ID}:fotografia`)).toMatchObject({
      foto_id: COVER_ID,
      orden: 1,
    });
  });

  it('excluye inventario del mapa legado antes de consultar blobs o crear object URLs', async () => {
    await saveLocalInventoryCharacterization(makeSubmission(), db);
    const fileBlobGet = vi.spyOn(db.fileBlobs, 'get');
    const createObjectURL = vi.fn(() => 'blob:inventory-map-test');
    vi.stubGlobal('URL', { createObjectURL });

    expect(await loadLocalEstablishmentsForMap(db)).toEqual([]);
    expect(fileBlobGet).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('protege una ficha guardada sin conexión de cambios o reapertura como borrador', async () => {
    const submission = makeSubmission();
    await saveLocalInventoryCharacterization(submission, db);
    await expect(saveLocalInventoryCharacterization({ ...submission, nombre: 'No permitido' }, db)).rejects.toThrow('La ficha ya se guardó');
    await expect(saveLocalInventoryDraft({ id: submission.id, nombre: 'No permitido', capturado_por_id: CAPTURE_USER_ID, capturado_por_nombre: CAPTURE_USER.nombre }, db)).rejects.toThrow('La ficha ya se guardó');
    expect(await db.establishments.get(submission.id)).toMatchObject({ nombre: submission.nombre, sync_state: 'pending' });
    expect(await db.syncQueue.get(submission.id)).toMatchObject({ status: 'pending', operation: 'create' });

    await db.establishments.update(submission.id, { codigo: 'DEP-001', sync_state: 'synced' });
    await expect(saveLocalInventoryEdit({
      ...submission, codigo: 'DEP-001', fotografias_eliminadas: [],
      fotografias: submission.fotografias.map((photo) => ({ ...photo, isNew: false })),
      editor: CAPTURE_USER,
    }, db)).rejects.toThrow('Solo una persona administradora');
  });

  it('preserva campos y fotos al actualizar parcialmente un borrador offline', async () => {
    const photoBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    await saveLocalInventoryDraft(
      {
        id: ESTABLISHMENT_ID,
        nombre: 'Borrador conservado',
        tipo: 'Cancha',
        sector_codigo: 'DEP',
        fotografias: [{ id: COVER_ID, orden: 1, blob: photoBlob }],
        capturado_por_id: CAPTURE_USER_ID,
        capturado_por_nombre: CAPTURE_USER.nombre,
      },
      db
    );

    const updated = await saveLocalInventoryDraft(
      {
        id: ESTABLISHMENT_ID,
        capturado_por_id: CAPTURE_USER_ID,
        capturado_por_nombre: CAPTURE_USER.nombre,
        descripcion: 'Detalle añadido sin borrar el resto',
      },
      db
    );

    expect(updated).toMatchObject({
      nombre: 'Borrador conservado',
      tipo: 'Cancha',
      sector_codigo: 'DEP',
      descripcion: 'Detalle añadido sin borrar el resto',
      sync_state: 'draft',
    });
    expect(await db.fileBlobs.get(`${ESTABLISHMENT_ID}:fotografia`)).toMatchObject({
      foto_id: COVER_ID,
      sha256: expect.any(String),
    });
    expect(await db.syncQueue.get(ESTABLISHMENT_ID)).toBeUndefined();
  });

  it('guarda edición numerada offline con autor inmutable y sincroniza fotos idempotentes', async () => {
    const original = makeSubmission();
    await saveLocalInventoryCharacterization(original, db);
    await db.establishments.update(ESTABLISHMENT_ID, {
      codigo: 'DEP-001',
      sync_state: 'synced',
      fecha_sincronizacion: '2026-12-13T10:00:00.000Z',
    });
    await db.syncQueue.update(ESTABLISHMENT_ID, { status: 'synced' });

    const newBlob = new Blob([new Uint8Array([20, 21, 22])], { type: 'image/webp' });
    const edit: InventoryEditSubmission = {
      ...original,
      codigo: 'DEP-001',
      nombre: 'Equipamiento actualizado',
      fotografias: [
        { ...original.fotografias[0]!, isNew: false },
        {
          id: NEW_PHOTO_ID,
          orden: 2,
          blob: newBlob,
          isNew: true,
          replaces_photo_id: SECOND_PHOTO_ID,
        },
      ],
      fotografias_eliminadas: [],
      editor: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' },
    };
    await saveLocalInventoryEdit(edit, db);

    const pending = await db.syncQueue.get(ESTABLISHMENT_ID);
    expect(pending).toMatchObject({
      status: 'pending',
      operation: 'update',
      photo_upload_ids: [NEW_PHOTO_ID],
      photo_replacements: { [NEW_PHOTO_ID]: SECOND_PHOTO_ID },
      photo_order_ids: [COVER_ID, NEW_PHOTO_ID],
    });
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      codigo: 'DEP-001',
      sector_codigo: 'DEP',
      capturado_por_id: CAPTURE_USER_ID,
      ultimo_editor_por_id: ADMIN_USER_ID,
      sync_state: 'pending',
    });

    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(),
      updateInventory: vi.fn(async (id, _payload) => ({ establishment: { id, codigo: 'DEP-001' } })),
      uploadInventoryPhoto: vi.fn(async (_id, photoId, _blob, checksum) => ({ id: photoId, checksum })),
      deleteInventoryPhoto: vi.fn(),
      reorderInventoryPhotos: vi.fn(),
    };

    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'admin-token', {
        db,
        adapter,
        currentUser: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' },
      })
    ).toBe(true);
    expect(adapter.upsertStaging).not.toHaveBeenCalled();
    expect(adapter.updateInventory).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      expect.objectContaining({ nombre: 'Equipamiento actualizado', gps: original.gps }),
      'admin-token'
    );
    const updatePayload = vi.mocked(adapter.updateInventory!).mock.calls[0]?.[1];
    expect(updatePayload!).not.toHaveProperty('sector_codigo');
    expect(updatePayload!).not.toHaveProperty('capturado_por_id');
    expect(adapter.uploadInventoryPhoto).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      NEW_PHOTO_ID,
      expect.anything(),
      expect.any(String),
      'admin-token',
      SECOND_PHOTO_ID
    );
    expect(adapter.reorderInventoryPhotos).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      [COVER_ID, NEW_PHOTO_ID],
      'admin-token'
    );
    expect(adapter.commitStagedEstablishment).not.toHaveBeenCalled();
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      codigo: 'DEP-001',
      capturado_por_id: CAPTURE_USER_ID,
      ultimo_editor_por_id: ADMIN_USER_ID,
      sync_state: 'synced',
    });
  });

  it('reanuda un borrado de foto tras perder la respuesta y mantiene el mismo orden', async () => {
    const original = makeSubmission();
    await saveLocalInventoryCharacterization(original, db);
    await db.establishments.update(ESTABLISHMENT_ID, {
      codigo: 'DEP-001',
      sync_state: 'synced',
      fecha_sincronizacion: '2026-12-13T10:00:00.000Z',
    });
    await db.syncQueue.update(ESTABLISHMENT_ID, { status: 'synced' });
    await saveLocalInventoryEdit(
      {
        ...original,
        codigo: 'DEP-001',
        fotografias: [{ ...original.fotografias[0]!, isNew: false }],
        fotografias_eliminadas: [SECOND_PHOTO_ID],
        editor: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' },
      },
      db
    );

    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(),
      updateInventory: vi.fn(async (id) => ({ establishment: { id, codigo: 'DEP-001' } })),
      uploadInventoryPhoto: vi.fn(),
      deleteInventoryPhoto: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ApiError('Foto ya eliminada', 404, 'NOT_FOUND')),
      reorderInventoryPhotos: vi
        .fn()
        .mockRejectedValueOnce(new Error('Respuesta perdida'))
        .mockResolvedValueOnce(undefined),
    };

    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'owner-token', { db, adapter, currentUser: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' } })
    ).toBe(false);
    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'owner-token', { db, adapter, currentUser: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' } })
    ).toBe(true);
    expect(adapter.deleteInventoryPhoto).toHaveBeenCalledTimes(2);
    expect(adapter.deleteInventoryPhoto).toHaveBeenNthCalledWith(1, ESTABLISHMENT_ID, SECOND_PHOTO_ID, 'owner-token');
    expect(adapter.reorderInventoryPhotos).toHaveBeenCalledTimes(2);
    expect(adapter.reorderInventoryPhotos).toHaveBeenLastCalledWith(
      ESTABLISHMENT_ID,
      [COVER_ID],
      'owner-token'
    );
    expect(adapter.uploadInventoryPhoto).not.toHaveBeenCalled();
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({ sync_state: 'synced' });
  });

  it('guarda y re-guarda borrador es_inventario sin sector y sincroniza todos los campos estructurados A+C sin duplicados', async () => {
    const draft = await saveLocalInventoryDraft(
      {
        id: ESTABLISHMENT_ID,
        capturado_por_id: CAPTURE_USER_ID,
        capturado_por_nombre: CAPTURE_USER.nombre,
        nombre: 'Borrador sin ruta todavía',
        formalidad_estado: 'en_proceso',
        rnt_estado: 'por_verificar',
        operacion_detalle: {
          modalidad_atencion: 'solo_con_cita',
          reserva_previa: 'si',
        },
        priorizacion_observaciones: {
          pertinencia: 'Borrador inicial',
        },
      },
      db
    );
    expect(draft.es_inventario).toBe(true);
    expect(draft.sector_codigo).toBeUndefined();

    // Re-guardar sin sector no debe fallar ni tratarse como registro legado
    const updatedDraft = await saveLocalInventoryDraft(
      {
        id: ESTABLISHMENT_ID,
        capturado_por_id: CAPTURE_USER_ID,
        capturado_por_nombre: CAPTURE_USER.nombre,
        responsable_nombre: 'Contacto reservado',
        responsable_correo: 'contacto@ejemplo.invalid',
      },
      db
    );
    expect(updatedDraft.es_inventario).toBe(true);
    expect(updatedDraft.responsable_nombre).toBe('Contacto reservado');
    expect(updatedDraft.operacion_detalle).toMatchObject({ modalidad_atencion: 'solo_con_cita' });

    // Debe aparecer en el explorador local para poder reanudarse, sin exponer campos privados
    const explorer = await loadLocalInventoryExplorerRecords(db);
    expect(explorer.some((item) => item.id === ESTABLISHMENT_ID)).toBe(true);
    const explorerItem = explorer.find((item) => item.id === ESTABLISHMENT_ID)!;
    expect(explorerItem).not.toHaveProperty('responsable_nombre');
    expect(explorerItem).not.toHaveProperty('responsable_correo');

    // Finalizar el borrador asignando sector, GPS, fotos y todos los bloques estructurados A+C
    const fullSubmission: InventoryCaptureSubmission = {
      ...makeSubmission(),
      responsable_nombre: 'Contacto reservado',
      responsable_cargo: 'Directora',
      responsable_telefono: '3009998877',
      responsable_correo: 'contacto@ejemplo.invalid',
      formalidad_estado: 'formalizado',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-777',
      operacion_detalle: {
        modalidad_atencion: 'horario_fijo',
        dias: [{ dia: 'sabado', activo: true, turnos: [{ inicio: '09:00', fin: '16:00' }] }],
        reserva_previa: 'no',
        tarifa_tipo: 'con_costo',
      },
      servicios_detalle: {
        alimentacion: 'ofrece',
        banos: 'ofrece',
        parqueadero: 'sin_verificar',
        guianza: 'ofrece',
        transporte: 'no_ofrece',
        otros: 'sin_verificar',
      },
      accesibilidad_detalle: {
        movilidad_reducida: { estado: 'si' },
        senalizacion: { estado: 'parcial' },
        material_ingles: { estado: 'si' },
        atencion_oral_ingles: { estado: 'bajo_reserva' },
        guianza_ingles: { estado: 'no' },
      },
      seguridad_detalle: { medidas_seguridad: 'Señalización de emergencia' },
      sostenibilidad_detalle: {
        manejo_ambiental_residuos: 'Compostaje',
        restricciones_aplica: 'no_aplica',
      },
      acuerdos_autorizacion_detalle: {
        disposicion_participar: 'si',
        autorizacion_datos: { estado: 'aceptada', version: 'v1.0-provisional' },
        autorizacion_imagen: { estado: 'pendiente' },
      },
      priorizacion_observaciones: {
        pertinencia: 'Alineado con ruta deporte',
        promocion: 'Requiere pauta',
      },
    };
    await saveLocalInventoryCharacterization(fullSubmission, db);

    const serverResult = calculateInventoryPrioritization(SCORES);
    let stagingAttempts = 0;
    const adapter: SyncAdapter = {
      upsertStaging: vi.fn(async () => {
        stagingAttempts += 1;
        return {
          already_synced: false,
          missing_photos: stagingAttempts === 1 ? [COVER_ID, SECOND_PHOTO_ID] : [],
          priorizacion_resultado: serverResult,
        };
      }),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(async (_id, photoId, _blob, checksum) => ({
        tipo: 'fotografia',
        id: photoId,
        mime_type: 'image/jpeg',
        tamano: 4,
        checksum,
      })),
      commitStagedEstablishment: vi
        .fn()
        .mockRejectedValueOnce(new Error('Error temporal antes de commit'))
        .mockResolvedValueOnce({
          establishment: commitRecord(ESTABLISHMENT_ID, serverResult),
          idempotent: false,
        }),
    };

    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'tok', { db, adapter, currentUser: CAPTURE_USER })
    ).toBe(false);
    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'tok', { db, adapter, currentUser: CAPTURE_USER })
    ).toBe(true);

    const stagedPayload = vi.mocked(adapter.upsertStaging).mock.calls[0]?.[1];
    expect(stagedPayload).toMatchObject({
      responsable_nombre: 'Contacto reservado',
      responsable_cargo: 'Directora',
      responsable_telefono: '3009998877',
      responsable_correo: 'contacto@ejemplo.invalid',
      formalidad_estado: 'formalizado',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-777',
      operacion_detalle: { modalidad_atencion: 'horario_fijo' },
      servicios_detalle: { parqueadero: 'sin_verificar' },
      accesibilidad_detalle: { guianza_ingles: { estado: 'no' } },
      seguridad_detalle: { medidas_seguridad: 'Señalización de emergencia' },
      sostenibilidad_detalle: { restricciones_aplica: 'no_aplica' },
      acuerdos_autorizacion_detalle: {
        autorizacion_datos: { estado: 'aceptada' },
        autorizacion_imagen: { estado: 'pendiente' },
      },
      priorizacion_observaciones: {
        pertinencia: 'Alineado con ruta deporte',
        promocion: 'Requiere pauta',
      },
    });
    expect(stagedPayload).not.toHaveProperty('responsable');
    expect(adapter.commitStagedEstablishment).toHaveBeenCalledTimes(2);
    expect(await db.establishments.get(ESTABLISHMENT_ID)).toMatchObject({
      codigo: 'DEP-001',
      sync_state: 'synced',
      es_inventario: true,
    });

    // Verificar edición offline de campos estructurados A+C y observaciones por PATCH
    const edited: InventoryEditSubmission = {
      ...fullSubmission,
      codigo: 'DEP-001',
      formalidad_estado: 'organizacion_comunitaria',
      rnt_estado: 'no_aplica',
      rnt: null,
      priorizacion_observaciones: { pertinencia: 'Observación actualizada en edición' },
      fotografias: fullSubmission.fotografias.map((p) => ({ ...p, isNew: false })),
      fotografias_eliminadas: [],
      editor: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' },
    };
    await saveLocalInventoryEdit(edited, db);
    const editAdapter: SyncAdapter = {
      upsertStaging: vi.fn(),
      uploadStagedFile: vi.fn(),
      uploadStagedGalleryPhoto: vi.fn(),
      commitStagedEstablishment: vi.fn(),
      updateInventory: vi.fn(async (id) => ({ establishment: { id, codigo: 'DEP-001' } })),
      uploadInventoryPhoto: vi.fn(),
      deleteInventoryPhoto: vi.fn(),
      reorderInventoryPhotos: vi.fn(),
    };
    expect(
      await syncOneRecord(ESTABLISHMENT_ID, 'tok', { db, adapter: editAdapter, currentUser: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' } })
    ).toBe(true);
    expect(editAdapter.updateInventory).toHaveBeenCalledWith(
      ESTABLISHMENT_ID,
      expect.objectContaining({
        formalidad_estado: 'organizacion_comunitaria',
        rnt_estado: 'no_aplica',
        rnt: null,
      }),
      'tok'
    );
    // The score and its notes are edited only from the admin panel, so a ficha edit never resends them.
    const editPayload = vi.mocked(editAdapter.updateInventory!).mock.calls[0]?.[1];
    expect(editPayload).not.toHaveProperty('priorizacion');
    expect(editPayload).not.toHaveProperty('priorizacion_observaciones');
    expect(editPayload).not.toHaveProperty('version_formula');

    // Clearing local notes must not leak an empty map to the server either.
    await saveLocalInventoryEdit(
      {
        ...edited,
        seguridad: undefined,
        seguridad_detalle: null,
        priorizacion_observaciones: null,
      },
      db
    );
    await syncOneRecord(ESTABLISHMENT_ID, 'tok', { db, adapter: editAdapter, currentUser: { id: ADMIN_USER_ID, nombre: 'Admin de prueba', rol: 'administrador' } });
    expect(editAdapter.updateInventory).toHaveBeenLastCalledWith(
      ESTABLISHMENT_ID,
      expect.objectContaining({
        rnt: null,
        seguridad_detalle: null,
      }),
      'tok'
    );
    expect(vi.mocked(editAdapter.updateInventory!).mock.calls.at(-1)?.[1]).not.toHaveProperty('priorizacion_observaciones');
  });
});
