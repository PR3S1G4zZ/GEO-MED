import { sha256Hex } from '../data/consentTerms';
import {
  INVENTORY_FORMULA_VERSION,
  INVENTORY_SECTOR_CODES,
  type InventoryEditSubmission,
  type InventoryEditorIdentity,
  type InventoryGpsCapture,
  type InventoryPrioritizationScores,
} from '../types/inventory';
import { apiClient } from './apiClient';
import {
  calculateInventoryPrioritization,
  inventoryPrioritizationResultsMatch,
  selectLatestInventoryPrioritizationEvaluation,
} from '../utils/inventoryPrioritization';

export interface InventoryEditLoaderAdapter {
  fetchInventoryDetail: typeof apiClient.fetchInventoryDetail;
  fetchPrivateInventoryPhoto: typeof apiClient.fetchPrivateInventoryPhoto;
}

const defaultAdapter: InventoryEditLoaderAdapter = {
  fetchInventoryDetail: apiClient.fetchInventoryDetail,
  fetchPrivateInventoryPhoto: apiClient.fetchPrivateInventoryPhoto,
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;

/** Loads a private inventory record and hydrates its current gallery for the edit form. */
export async function loadInventoryEditSubmission(
  establishmentId: string,
  editor: InventoryEditorIdentity,
  token: string,
  adapter: InventoryEditLoaderAdapter = defaultAdapter
): Promise<InventoryEditSubmission> {
  if (!UUID_PATTERN.test(establishmentId)) throw new Error('El UUID de la ficha no es válido.');
  validateIdentity(editor, 'editor');
  if (!token) throw new Error('Inicia sesión para consultar la ficha privada.');

  const response = await adapter.fetchInventoryDetail(establishmentId, token);
  const establishment = response.establishment;
  if (!establishment || establishment.id !== establishmentId) {
    throw new Error('El servidor devolvió una ficha distinta a la solicitada.');
  }
  if (!establishment.codigo || ['PEND', 'BORR'].includes(establishment.codigo)) {
    throw new Error('Solo se pueden editar fichas con código definitivo.');
  }
  if (!INVENTORY_SECTOR_CODES.includes(establishment.sector_codigo)) {
    throw new Error('La ficha contiene un sector que esta versión no reconoce.');
  }
  if (
    !establishment.creado_por ||
    !UUID_PATTERN.test(establishment.creado_por) ||
    !establishment.creado_por_nombre?.trim()
  ) {
    throw new Error('El servidor no devolvió la autoría original de la ficha.');
  }
  if (!establishment.nombre.trim() || !establishment.comuna_codigo.trim()) {
    throw new Error('El servidor no devolvió el nombre y territorio de la ficha.');
  }
  const gps = establishment.gps;
  if (!isValidGps(gps)) {
    throw new Error('La ficha no contiene una captura GPS real válida para editar.');
  }
  const ficha = establishment.ficha;
  if (!ficha?.tipo?.trim()) throw new Error('La ficha no contiene el tipo de inventario.');

  // The score is optional: it is filled in from the admin panel after the field capture.
  const latestEvaluation = establishment.priorizaciones?.length
    ? selectLatestInventoryPrioritizationEvaluation(establishment.priorizaciones)
    : null;
  let scores: InventoryPrioritizationScores | undefined;
  if (latestEvaluation) {
    if (latestEvaluation.version_formula !== INVENTORY_FORMULA_VERSION) {
      throw new Error(`No se puede editar una ficha con fórmula ${latestEvaluation.version_formula}.`);
    }
    scores = {
      pertinencia: latestEvaluation.pertinencia,
      accesibilidad: latestEvaluation.accesibilidad,
      sostenibilidad: latestEvaluation.sostenibilidad,
      calidad_seguridad: latestEvaluation.calidad_seguridad,
      logistica: latestEvaluation.logistica,
      articulacion: latestEvaluation.articulacion,
      promocion: latestEvaluation.promocion,
    };
    const localResult = calculateInventoryPrioritization(scores);
    if (
      !inventoryPrioritizationResultsMatch(localResult, {
        version_formula: latestEvaluation.version_formula,
        puntaje_total: latestEvaluation.puntaje_total,
        clasificacion: latestEvaluation.clasificacion,
      })
    ) {
      throw new Error('La priorización guardada no coincide con la fórmula v1 de este cliente.');
    }
  }

  const fotografias = await hydratePhotos(establishmentId, establishment.fotografias, token, adapter);
  return {
    id: establishment.id,
    codigo: establishment.codigo,
    tipo: ficha.tipo,
    nombre: establishment.nombre,
    comuna_codigo: establishment.comuna_codigo,
    comuna_nombre: establishment.comuna_nombre,
    barrio_codigo: establishment.barrio_codigo,
    barrio_nombre: establishment.barrio_nombre,
    ruta: ficha.ruta ?? establishment.ruta ?? null,
    subruta: ficha.subruta ?? establishment.subruta ?? null,
    descripcion: ficha.descripcion ?? null,
    categoria: ficha.categoria ?? null,
    direccion: ficha.direccion ?? null,
    barrio_vereda_texto: ficha.barrio_vereda_texto ?? null,
    contacto_privado: ficha.contacto_privado ?? null,
    responsable_nombre: ficha.responsable_nombre ?? establishment.responsable ?? null,
    responsable_cargo: ficha.responsable_cargo ?? null,
    responsable_telefono: ficha.responsable_telefono ?? null,
    responsable_correo: ficha.responsable_correo ?? null,
    formalidad_estado: ficha.formalidad_estado ?? null,
    rnt_estado: ficha.rnt_estado ?? null,
    rnt: ficha.rnt ?? null,
    operacion: ficha.operacion ?? null,
    operacion_detalle: ficha.operacion_detalle ?? null,
    servicios: ficha.servicios ?? null,
    servicios_detalle: ficha.servicios_detalle ?? null,
    accesibilidad: ficha.accesibilidad ?? null,
    accesibilidad_detalle: ficha.accesibilidad_detalle ?? null,
    seguridad: ficha.seguridad ?? null,
    seguridad_detalle: ficha.seguridad_detalle ?? null,
    sostenibilidad: ficha.sostenibilidad ?? null,
    sostenibilidad_detalle: ficha.sostenibilidad_detalle ?? null,
    acuerdos: ficha.acuerdos ?? null,
    acuerdos_autorizacion_detalle: ficha.acuerdos_autorizacion_detalle ?? null,
    sector_codigo: establishment.sector_codigo,
    ...(scores
      ? {
          priorizacion: scores,
          priorizacion_observaciones: latestEvaluation?.observaciones ?? null,
          version_formula: INVENTORY_FORMULA_VERSION,
        }
      : {}),
    fotografias,
    gps,
    capturado_por_id: establishment.creado_por,
    capturado_por_nombre: establishment.creado_por_nombre,
    fotografias_eliminadas: [],
    editor,
  };
}

async function hydratePhotos(
  establishmentId: string,
  photos: Awaited<ReturnType<InventoryEditLoaderAdapter['fetchInventoryDetail']>>['establishment']['fotografias'],
  token: string,
  adapter: InventoryEditLoaderAdapter
): Promise<InventoryEditSubmission['fotografias']> {
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 5) {
    throw new Error('La galería debe tener entre una y cinco fotos activas.');
  }
  const ordered = [...photos].sort((left, right) => left.orden - right.orden);
  const seenIds = new Set<string>();

  return Promise.all(
    ordered.map(async (photo, index) => {
      if (
        !UUID_PATTERN.test(photo.id) ||
        seenIds.has(photo.id) ||
        photo.orden !== index + 1 ||
        !Number.isFinite(photo.size) ||
        photo.size <= 0 ||
        !SHA256_PATTERN.test(photo.sha256) ||
        !photo.mime_type
      ) {
        throw new Error('La galería recibida contiene metadatos de foto inválidos.');
      }
      seenIds.add(photo.id);

      const downloaded = await adapter.fetchPrivateInventoryPhoto(establishmentId, photo.id, token);
      const blob = downloaded.type
        ? downloaded
        : new Blob([downloaded], { type: photo.mime_type });
      if (blob.size !== photo.size) {
        throw new Error(`El tamaño de la foto ${photo.id} no coincide con sus metadatos.`);
      }
      if (blob.type.toLowerCase() !== photo.mime_type.toLowerCase()) {
        throw new Error(`El tipo de contenido de la foto ${photo.id} no coincide con sus metadatos.`);
      }
      const checksum = await sha256Hex(await blobToUint8Array(blob));
      if (checksum.toLowerCase() !== photo.sha256.toLowerCase()) {
        throw new Error(`El checksum de la foto ${photo.id} no coincide con el servidor.`);
      }

      return { id: photo.id, orden: photo.orden, blob, isNew: false };
    })
  );
}

function validateIdentity(identity: InventoryEditorIdentity, label: string): void {
  if (
    !UUID_PATTERN.test(identity.id) ||
    !identity.nombre.trim() ||
    !['recolector', 'administrador'].includes(identity.rol)
  ) {
    throw new Error(`La identidad de ${label} no es válida.`);
  }
}

function isValidGps(gps: InventoryGpsCapture | null): gps is InventoryGpsCapture {
  return Boolean(
    gps &&
      Number.isFinite(gps.latitud) &&
      gps.latitud >= -90 &&
      gps.latitud <= 90 &&
      Number.isFinite(gps.longitud) &&
      gps.longitud >= -180 &&
      gps.longitud <= 180 &&
      !(gps.latitud === 0 && gps.longitud === 0) &&
      Number.isFinite(gps.precision_gps) &&
      gps.precision_gps > 0 &&
      gps.metodo === 'web_geolocation' &&
      Number.isFinite(Date.parse(gps.fecha_captura))
  );
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error('No se pudo leer la foto privada.'));
    reader.readAsArrayBuffer(blob);
  });
}
