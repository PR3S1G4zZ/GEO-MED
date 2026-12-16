import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { GeoLocalDatabase, type LocalEstablishmentRecord } from './localDb';

const LEGACY_V1_STORES = {
  establishments: 'id, codigo, sync_state, comuna_codigo, updated_at',
  fileBlobs: 'key, establecimiento_id, tipo',
  syncQueue: 'id, establecimiento_id, status, next_retry_at',
};

describe('GeoLocalDatabase schema migration', () => {
  it('adds gallery indexes while preserving version 1 records', async () => {
    const dbName = `geo_migration_${Math.random().toString(36).slice(2)}`;
    const id = '11111111-1111-4111-8111-111111111111';
    const legacy = new Dexie(dbName);
    let upgraded: GeoLocalDatabase | undefined;

    legacy.version(1).stores(LEGACY_V1_STORES);
    await legacy.open();
    const oldRecord: LocalEstablishmentRecord = {
      id,
      codigo: 'PEND',
      nombre: 'Registro local de prueba',
      responsable: 'Persona de prueba',
      comuna_codigo: '90',
      comuna_nombre: 'Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.2,
      longitud: -75.5,
      precision_gps: 12,
      fecha_captura: '2026-12-12T10:00:00.000Z',
      fecha_sincronizacion: null,
      estado: 'activo',
      sync_state: 'pending',
      consentimiento: {
        nombre_firmante: 'Persona de prueba',
        aceptado: true,
        version_terminos: 'v1',
        hash_contenido: 'hash',
        fecha_aceptacion: '2026-12-12T10:00:00.000Z',
      },
      sync_error: null,
      retry_count: 0,
      next_retry_at: Date.now(),
      created_at: '2026-12-12T10:00:00.000Z',
      updated_at: '2026-12-12T10:00:00.000Z',
    };
    await legacy.table('establishments').put(oldRecord);
    await legacy.table('fileBlobs').put({
      key: `${id}:fotografia`,
      establecimiento_id: id,
      tipo: 'fotografia',
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
      sha256: 'legacy-hash',
      mime_type: 'image/jpeg',
      size: 3,
    });
    await legacy.table('syncQueue').put({
      id,
      establecimiento_id: id,
      status: 'pending',
      attempts: 2,
      last_error: 'red interrumpida',
      next_retry_at: Date.now() + 1000,
      created_at: '2026-12-12T10:00:00.000Z',
      updated_at: '2026-12-12T10:01:00.000Z',
    });
    await legacy.close();

    try {
      upgraded = new GeoLocalDatabase(dbName);
      await upgraded.open();

      expect(upgraded.verno).toBe(2);
      expect(await upgraded.establishments.get(id)).toEqual(oldRecord);
      expect(await upgraded.fileBlobs.get(`${id}:fotografia`)).toMatchObject({
        establecimiento_id: id,
        tipo: 'fotografia',
        sha256: 'legacy-hash',
      });
      expect(await upgraded.syncQueue.get(id)).toMatchObject({
        establecimiento_id: id,
        status: 'pending',
        attempts: 2,
        last_error: 'red interrumpida',
      });

      await upgraded.fileBlobs.put({
        key: `${id}:fotografia:22222222-2222-4222-8222-222222222222`,
        establecimiento_id: id,
        tipo: 'fotografia_galeria',
        foto_id: '22222222-2222-4222-8222-222222222222',
        orden: 2,
        blob: new Blob([new Uint8Array([4, 5, 6])], { type: 'image/jpeg' }),
        sha256: 'gallery-hash',
        mime_type: 'image/jpeg',
        size: 3,
      });
      expect(
        await upgraded.fileBlobs
          .where('[establecimiento_id+orden]')
          .equals([id, 2])
          .first()
      ).toMatchObject({ foto_id: '22222222-2222-4222-8222-222222222222' });
    } finally {
      upgraded?.close();
      await Dexie.delete(dbName);
    }
  });

  it('conserva borradores de inventario sin sector con campos estructurados A+C tras reabrir', async () => {
    const dbName = `geo_ac_draft_${Math.random().toString(36).slice(2)}`;
    const id = '33333333-3333-4333-8333-333333333333';
    const db = new GeoLocalDatabase(dbName);
    try {
      await db.open();
      await db.establishments.put({
        id,
        codigo: 'BORR',
        nombre: 'Borrador AC sin ruta',
        responsable: null,
        comuna_codigo: '90',
        comuna_nombre: 'Santa Elena',
        barrio_codigo: null,
        barrio_nombre: null,
        latitud: null,
        longitud: null,
        precision_gps: null,
        fecha_captura: null,
        fecha_sincronizacion: null,
        estado: 'activo',
        sync_state: 'draft',
        consentimiento: null,
        sync_error: null,
        retry_count: 0,
        next_retry_at: null,
        created_at: '2026-12-15T10:00:00.000Z',
        updated_at: '2026-12-15T10:00:00.000Z',
        es_inventario: true,
        sector_codigo: null,
        formalidad_estado: 'en_proceso',
        rnt_estado: 'por_verificar',
        operacion_detalle: {
          modalidad_atencion: 'solo_con_cita',
          reserva_previa: 'si',
        },
        priorizacion_observaciones: {
          pertinencia: 'Pendiente validar sector',
        },
      });
      db.close();

      const reopened = new GeoLocalDatabase(dbName);
      await reopened.open();
      const loaded = await reopened.establishments.get(id);
      expect(loaded).toMatchObject({
        id,
        es_inventario: true,
        sector_codigo: null,
        formalidad_estado: 'en_proceso',
        rnt_estado: 'por_verificar',
        operacion_detalle: { modalidad_atencion: 'solo_con_cita', reserva_previa: 'si' },
        priorizacion_observaciones: { pertinencia: 'Pendiente validar sector' },
      });
      reopened.close();
    } finally {
      db.close();
      await Dexie.delete(dbName);
    }
  });
});
