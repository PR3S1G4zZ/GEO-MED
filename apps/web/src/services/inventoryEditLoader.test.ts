import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '../data/consentTerms';
import type {
  InventoryEditorIdentity,
  InventoryPrioritizationScores,
} from '../types/inventory';
import type {
  InventoryPrivateDetailResponse,
  InventoryPrioritizationHistory,
} from '../types/sync';
import { calculateInventoryPrioritization } from '../utils/inventoryPrioritization';
import { loadInventoryEditSubmission, type InventoryEditLoaderAdapter } from './inventoryEditLoader';

const ESTABLISHMENT_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const EDITOR_ID = '33333333-3333-4333-8333-333333333333';
const COVER_ID = '44444444-4444-4444-8444-444444444444';
const SECOND_PHOTO_ID = '55555555-5555-4555-8555-555555555555';

const LOW_SCORES: InventoryPrioritizationScores = {
  pertinencia: 1.5,
  accesibilidad: 1.5,
  sostenibilidad: 1.5,
  calidad_seguridad: 1.5,
  logistica: 1.5,
  articulacion: 1.5,
  promocion: 1.5,
};
const CURRENT_SCORES: InventoryPrioritizationScores = {
  pertinencia: 3.5,
  accesibilidad: 3.5,
  sostenibilidad: 3.5,
  calidad_seguridad: 3.5,
  logistica: 3.5,
  articulacion: 3.5,
  promocion: 3.5,
};

function evaluation(
  id: string,
  createdAt: string,
  scores: InventoryPrioritizationScores
): InventoryPrioritizationHistory {
  const result = calculateInventoryPrioritization(scores);
  return {
    id,
    establecimiento_id: ESTABLISHMENT_ID,
    ...scores,
    ...result,
    usuario_id: OWNER_ID,
    creado_en: createdAt,
  };
}

async function makeFixture() {
  const coverBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' });
  const secondBlob = new Blob([new Uint8Array([5, 6, 7])], { type: 'image/webp' });
  const [coverSha, secondSha] = await Promise.all([
    sha256Hex(new Uint8Array([1, 2, 3, 4])),
    sha256Hex(new Uint8Array([5, 6, 7])),
  ]);
  const detail: InventoryPrivateDetailResponse = {
    establishment: {
      id: ESTABLISHMENT_ID,
      codigo: 'DEP-001',
      nombre: 'Cancha Central',
      comuna_codigo: '90',
      comuna_nombre: 'Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.2089,
      longitud: -75.4995,
      precision_gps: 11,
      fecha_captura: '2026-12-12T10:00:00.000Z',
      creado_por: OWNER_ID,
      creado_por_nombre: 'Recolectora original',
      sector_codigo: 'DEP',
      gps: {
        latitud: 6.2089,
        longitud: -75.4995,
        precision_gps: 11,
        metodo: 'web_geolocation',
        fecha_captura: '2026-12-12T10:00:00.000Z',
      },
      ficha: {
        tipo: 'Cancha',
        ruta: 'Ruta fija',
        subruta: 'Tramo fijo',
        descripcion: 'Descripción privada',
        categoria: 'Deporte',
        direccion: 'Dirección reservada',
        barrio_vereda_texto: 'Vereda central',
        contacto_privado: 'Contacto privado',
        rnt: 'RNT-123',
        operacion: 'Comunitaria',
        servicios: 'Baños',
        accesibilidad: 'Rampa',
        seguridad: 'Iluminación',
        sostenibilidad: 'Solar',
        acuerdos: 'Acuerdo local',
      },
      // Selection uses timestamps, so it remains correct if transport order changes.
      priorizaciones: [
        evaluation('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-12-14T10:00:00.000Z', CURRENT_SCORES),
        evaluation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-12-10T10:00:00.000Z', LOW_SCORES),
      ],
      fotografias: [
        {
          id: SECOND_PHOTO_ID,
          establecimiento_id: ESTABLISHMENT_ID,
          orden: 2,
          mime_type: 'image/webp',
          size: secondBlob.size,
          sha256: secondSha,
          es_privado: true,
          fecha_creacion: '2026-12-12T10:00:00.000Z',
          download_url: `/api/v1/inventory/${ESTABLISHMENT_ID}/photos/${SECOND_PHOTO_ID}`,
        },
        {
          id: COVER_ID,
          establecimiento_id: ESTABLISHMENT_ID,
          orden: 1,
          mime_type: 'image/jpeg',
          size: coverBlob.size,
          sha256: coverSha,
          es_privado: true,
          fecha_creacion: '2026-12-12T10:00:00.000Z',
          download_url: `/api/v1/inventory/${ESTABLISHMENT_ID}/photos/${COVER_ID}`,
        },
      ],
    },
  };
  return { detail, blobs: new Map([[COVER_ID, coverBlob], [SECOND_PHOTO_ID, secondBlob]]) };
}

describe('carga privada de ficha para edición', () => {
  const editor: InventoryEditorIdentity = {
    id: EDITOR_ID,
    nombre: 'Admin actual',
    rol: 'administrador',
  };

  it('convierte detalle privado e imágenes a una ficha editable con autor y UUIDs originales', async () => {
    const { detail, blobs } = await makeFixture();
    const adapter: InventoryEditLoaderAdapter = {
      fetchInventoryDetail: vi.fn(async () => detail),
      fetchPrivateInventoryPhoto: vi.fn(async (_id, photoId) => blobs.get(photoId)!),
    };

    const submission = await loadInventoryEditSubmission(ESTABLISHMENT_ID, editor, 'admin-token', adapter);

    expect(submission).toMatchObject({
      id: ESTABLISHMENT_ID,
      codigo: 'DEP-001',
      nombre: 'Cancha Central',
      tipo: 'Cancha',
      sector_codigo: 'DEP',
      ruta: 'Ruta fija',
      subruta: 'Tramo fijo',
      descripcion: 'Descripción privada',
      direccion: 'Dirección reservada',
      contacto_privado: 'Contacto privado',
      priorizacion: CURRENT_SCORES,
      version_formula: 'v1',
      capturado_por_id: OWNER_ID,
      capturado_por_nombre: 'Recolectora original',
      editor,
      fotografias_eliminadas: [],
      fotografias: [
        { id: COVER_ID, orden: 1, isNew: false },
        { id: SECOND_PHOTO_ID, orden: 2, isNew: false },
      ],
    });
    expect(submission.gps).toEqual(detail.establishment.gps);
    expect(submission.fotografias[0]?.blob.type).toBe('image/jpeg');
    expect(submission.fotografias[1]?.blob.type).toBe('image/webp');
    expect(adapter.fetchInventoryDetail).toHaveBeenCalledWith(ESTABLISHMENT_ID, 'admin-token');
    expect(adapter.fetchPrivateInventoryPhoto).toHaveBeenCalledTimes(2);
    expect(adapter.fetchPrivateInventoryPhoto).toHaveBeenCalledWith(ESTABLISHMENT_ID, COVER_ID, 'admin-token');
  });

  it('rechaza una foto privada cuyo SHA-256 no coincide con los metadatos', async () => {
    const { detail } = await makeFixture();
    const adapter: InventoryEditLoaderAdapter = {
      fetchInventoryDetail: vi.fn(async () => detail),
      fetchPrivateInventoryPhoto: vi.fn(async (_id, photoId) =>
        new Blob([new Uint8Array(photoId === COVER_ID ? [9, 9, 9, 9] : [9, 9, 9])], {
          type: photoId === COVER_ID ? 'image/jpeg' : 'image/webp',
        })
      ),
    };

    await expect(
      loadInventoryEditSubmission(ESTABLISHMENT_ID, editor, 'admin-token', adapter)
    ).rejects.toThrow('checksum');
  });

  it('no infiere GPS desde las columnas planas si la captura GPS privada está ausente', async () => {
    const { detail } = await makeFixture();
    detail.establishment.gps = null;
    const adapter: InventoryEditLoaderAdapter = {
      fetchInventoryDetail: vi.fn(async () => detail),
      fetchPrivateInventoryPhoto: vi.fn(),
    };

    await expect(
      loadInventoryEditSubmission(ESTABLISHMENT_ID, editor, 'admin-token', adapter)
    ).rejects.toThrow('captura GPS real');
    expect(adapter.fetchPrivateInventoryPhoto).not.toHaveBeenCalled();
  });

  it('hidrata campos estructurados A+C y observaciones de priorización manteniendo null cuando faltan', async () => {
    const { detail, blobs } = await makeFixture();
    detail.establishment.ficha = {
      ...detail.establishment.ficha!,
      responsable_nombre: 'Responsable Estructurada',
      responsable_cargo: 'Coordinación',
      responsable_telefono: '3001234567',
      responsable_correo: 'resp@ejemplo.invalid',
      formalidad_estado: 'formalizado',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-555',
      operacion_detalle: {
        modalidad_atencion: 'horario_fijo',
        dias: [{ dia: 'sabado', activo: true, turnos: [{ inicio: '08:00', fin: '16:00' }] }],
        reserva_previa: 'si',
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
        movilidad_reducida: { estado: 'parcial', observacion: 'Rampa lateral' },
        senalizacion: { estado: 'si' },
        material_ingles: { estado: 'no' },
        atencion_oral_ingles: { estado: 'bajo_reserva' },
        guianza_ingles: { estado: 'no' },
      },
      seguridad_detalle: { medidas_seguridad: 'Botiquín' },
      sostenibilidad_detalle: { restricciones_aplica: 'no_aplica' },
      acuerdos_autorizacion_detalle: {
        disposicion_participar: 'si',
        autorizacion_datos: { estado: 'aceptada', version: 'v1.0-provisional' },
        autorizacion_imagen: { estado: 'pendiente' },
      },
    };
    detail.establishment.priorizaciones[0]!.observaciones = {
      pertinencia: 'Alta relevancia territorial',
      promocion: 'Falta señalética',
    };
    const adapter: InventoryEditLoaderAdapter = {
      fetchInventoryDetail: vi.fn(async () => detail),
      fetchPrivateInventoryPhoto: vi.fn(async (_id, photoId) => blobs.get(photoId)!),
    };

    const submission = await loadInventoryEditSubmission(ESTABLISHMENT_ID, editor, 'admin-token', adapter);
    expect(submission).toMatchObject({
      responsable_nombre: 'Responsable Estructurada',
      responsable_cargo: 'Coordinación',
      responsable_telefono: '3001234567',
      responsable_correo: 'resp@ejemplo.invalid',
      formalidad_estado: 'formalizado',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-555',
      operacion_detalle: { modalidad_atencion: 'horario_fijo' },
      servicios_detalle: { parqueadero: 'sin_verificar' },
      accesibilidad_detalle: { guianza_ingles: { estado: 'no' } },
      seguridad_detalle: { medidas_seguridad: 'Botiquín' },
      sostenibilidad_detalle: { restricciones_aplica: 'no_aplica' },
      acuerdos_autorizacion_detalle: {
        autorizacion_datos: { estado: 'aceptada' },
        autorizacion_imagen: { estado: 'pendiente' },
      },
      priorizacion_observaciones: {
        pertinencia: 'Alta relevancia territorial',
        promocion: 'Falta señalética',
      },
    });
  });
});
