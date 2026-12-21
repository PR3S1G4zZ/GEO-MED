import {
  localDb,
  type GeoLocalDatabase,
  type LocalEstablishmentRecord,
  type LocalFileBlobRecord,
  type LocalSyncQueueRecord,
} from '../db/localDb';
import { sha256Hex } from '../data/consentTerms';
import { apiClient, ApiError } from './apiClient';
import type { CharacterizationSubmission } from '../components/form/CharacterizationFormDialog';
import type { PublicEstablishment } from '../types/establishment';
import {
  INVENTORY_SECTOR_CODES,
  INVENTORY_FORMULA_VERSION,
  type InventoryAssessmentDraft,
  type InventoryCaptureDraft,
  type InventoryCaptureSubmission,
  type InventoryEditSubmission,
  type InventoryEditorIdentity,
  type InventoryGpsCapture,
  type InventoryPhotoInput,
  type InventoryPhotoManifestItem,
  type InventoryPrioritizationCriterion,
  type InventoryPrioritizationObservations,
  type InventoryPrioritizationResult,
  type InventoryPrioritizationScores,
} from '../types/inventory';
import type {
  InventoryPrioritizationHistory,
  InventoryStagingPayload,
  InventoryUpdatePayload,
  LegacyEstablishmentStagingPayload,
} from '../types/sync';
import { useAppStore } from '../store/useAppStore';
import { SESSION_EXPIRED_MESSAGE } from '../utils/session';
import {
  calculateInventoryPrioritization,
  inventoryPrioritizationResultsMatch,
  selectLatestInventoryPrioritizationEvaluation,
} from '../utils/inventoryPrioritization';

export interface SyncAdapter {
  upsertStaging: typeof apiClient.upsertStaging;
  uploadStagedFile: typeof apiClient.uploadStagedFile;
  uploadStagedGalleryPhoto?: typeof apiClient.uploadStagedGalleryPhoto;
  commitStagedEstablishment: typeof apiClient.commitStagedEstablishment;
  fetchInventoryDetail?: typeof apiClient.fetchInventoryDetail;
  updateInventory?: typeof apiClient.updateInventory;
  uploadInventoryPhoto?: typeof apiClient.uploadInventoryPhoto;
  deleteInventoryPhoto?: typeof apiClient.deleteInventoryPhoto;
  reorderInventoryPhotos?: typeof apiClient.reorderInventoryPhotos;
}

const defaultAdapter: SyncAdapter = {
  upsertStaging: apiClient.upsertStaging,
  uploadStagedFile: apiClient.uploadStagedFile,
  uploadStagedGalleryPhoto: apiClient.uploadStagedGalleryPhoto,
  commitStagedEstablishment: apiClient.commitStagedEstablishment,
  fetchInventoryDetail: apiClient.fetchInventoryDetail,
  updateInventory: apiClient.updateInventory,
  uploadInventoryPhoto: apiClient.uploadInventoryPhoto,
  deleteInventoryPhoto: apiClient.deleteInventoryPhoto,
  reorderInventoryPhotos: apiClient.reorderInventoryPhotos,
};

let activeSyncPromise: Promise<SyncRunSummary> | null = null;

interface SyncOptions {
  db?: GeoLocalDatabase;
  adapter?: SyncAdapter;
  currentUser?: InventoryEditorIdentity | null;
}

export interface SyncRunSummary {
  attempted: number;
  synced: number;
  failed: number;
  skippedAuth: boolean;
}

type LocalDraftInput = Partial<CharacterizationSubmission> & {
  id: string;
  nombre: string;
};

interface PreparedInventoryGallery {
  manifest: InventoryPhotoManifestItem[];
  coverId: string;
  additionalFiles: LocalFileBlobRecord[];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function saveLocalCharacterization(
  submission: CharacterizationSubmission,
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  const now = new Date().toISOString();
  const [photoBytes, thumbBytes, sigBytes] = await Promise.all([
    blobToUint8Array(submission.photoBlob),
    blobToUint8Array(submission.thumbnailBlob),
    blobToUint8Array(submission.signatureBlob),
  ]);

  const [photoHash, thumbHash, sigHash] = await Promise.all([
    sha256Hex(photoBytes),
    sha256Hex(thumbBytes),
    sha256Hex(sigBytes),
  ]);

  const record: LocalEstablishmentRecord = {
    id: submission.id,
    codigo: 'PEND',
    nombre: submission.nombre,
    responsable: submission.responsable,
    comuna_codigo: submission.comuna_codigo,
    comuna_nombre: submission.comuna_nombre,
    barrio_codigo: submission.barrio_codigo,
    barrio_nombre: submission.barrio_nombre,
    latitud: submission.latitud,
    longitud: submission.longitud,
    precision_gps: submission.precision_gps,
    fecha_captura: submission.fecha_captura,
    fecha_sincronizacion: null,
    estado: 'activo',
    sync_state: submission.asDraft ? 'draft' : 'pending',
    consentimiento: submission.consentimiento,
    sync_error: null,
    retry_count: 0,
    next_retry_at: submission.asDraft ? null : Date.now(),
    created_at: now,
    updated_at: now,
  };

  const blobs: LocalFileBlobRecord[] = [
    {
      key: `${submission.id}:fotografia`,
      establecimiento_id: submission.id,
      tipo: 'fotografia',
      blob: submission.photoBlob,
      sha256: photoHash,
      mime_type: submission.photoBlob.type || 'image/jpeg',
      size: submission.photoBlob.size,
    },
    {
      key: `${submission.id}:miniatura`,
      establecimiento_id: submission.id,
      tipo: 'miniatura',
      blob: submission.thumbnailBlob,
      sha256: thumbHash,
      mime_type: submission.thumbnailBlob.type || 'image/jpeg',
      size: submission.thumbnailBlob.size,
    },
    {
      key: `${submission.id}:firma`,
      establecimiento_id: submission.id,
      tipo: 'firma',
      blob: submission.signatureBlob,
      sha256: sigHash,
      mime_type: submission.signatureBlob.type || 'image/png',
      size: submission.signatureBlob.size,
    },
  ];

  await db.transaction('rw', db.establishments, db.fileBlobs, db.syncQueue, async () => {
    await db.establishments.put(record);
    await deleteGalleryPhotoRecords(db, submission.id);
    await db.fileBlobs.bulkPut(blobs);
    if (!submission.asDraft) {
      await db.syncQueue.put({
        id: submission.id,
        establecimiento_id: submission.id,
        status: 'pending',
        attempts: 0,
        last_error: null,
        next_retry_at: Date.now(),
        created_at: now,
        updated_at: now,
      });
    } else {
      await db.syncQueue.delete(submission.id);
    }
  });

  return record;
}

export async function saveLocalDraft(
  draft: LocalDraftInput,
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  const now = new Date().toISOString();
  const existing = await db.establishments.get(draft.id);
  const coordinates = normalizeDraftCoordinates(draft);
  const draftBlobs = await prepareDraftFileBlobs(draft);
  const record: LocalEstablishmentRecord = {
    id: draft.id,
    codigo: 'BORR',
    nombre: draft.nombre,
    responsable: draft.responsable ?? '',
    comuna_codigo: draft.comuna_codigo ?? null,
    comuna_nombre: draft.comuna_nombre ?? null,
    barrio_codigo: draft.barrio_codigo ?? null,
    barrio_nombre: draft.barrio_nombre ?? null,
    latitud: coordinates?.latitud ?? null,
    longitud: coordinates?.longitud ?? null,
    precision_gps: coordinates?.precision_gps ?? null,
    fecha_captura: draft.fecha_captura ?? now,
    fecha_sincronizacion: null,
    estado: 'activo',
    sync_state: 'draft',
    consentimiento: draft.consentimiento ?? {
      nombre_firmante: draft.responsable ?? '',
      aceptado: false,
      version_terminos: 'v1.0-provisional',
      hash_contenido: '',
      fecha_aceptacion: now,
    },
    sync_error: null,
    retry_count: 0,
    next_retry_at: null,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  await db.transaction('rw', db.establishments, db.fileBlobs, db.syncQueue, async () => {
    await db.establishments.put(record);
    if (draftBlobs.length > 0) await db.fileBlobs.bulkPut(draftBlobs);
    await db.syncQueue.delete(draft.id);
  });
  return record;
}

export async function saveLocalInventoryCharacterization(
  submission: InventoryCaptureSubmission,
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  validateInventoryCaptureSubmission(submission);
  const now = new Date().toISOString();
  const existing = await db.establishments.get(submission.id);
  const isExistingInventory = Boolean(
    existing?.es_inventario ||
      existing?.sector_codigo ||
      (existing?.capturado_por_id && existing.consentimiento === null)
  );
  if (existing && !isExistingInventory) {
    throw new Error('No se puede convertir un registro histórico en ficha de inventario.');
  }
  if (existing && existing.sync_state !== 'draft') {
    throw new Error('La ficha ya se guardó. Solo una persona administradora puede editarla una vez sincronizada.');
  }
  if (existing?.capturado_por_id && existing.capturado_por_id !== submission.capturado_por_id) {
    throw new Error('El borrador pertenece a otra persona y no se puede reasignar.');
  }
  const cover = submission.fotografias[0]!;
  const coverHash = await hashBlob(cover.blob);
  const gallery = await prepareInventoryGallery(
    db,
    submission.id,
    cover.blob,
    coverHash,
    submission.fotografias
  );
  const localResult = submission.priorizacion
    ? calculateInventoryPrioritization(submission.priorizacion)
    : null;
  const gps = submission.gps;
  const record: LocalEstablishmentRecord = {
    id: submission.id,
    codigo: 'PEND',
    tipo: submission.tipo.trim(),
    nombre: submission.nombre.trim(),
    responsable: null,
    comuna_codigo: submission.comuna_codigo,
    comuna_nombre: submission.comuna_nombre ?? null,
    barrio_codigo: submission.barrio_codigo ?? null,
    barrio_nombre: submission.barrio_nombre ?? null,
    latitud: gps.latitud,
    longitud: gps.longitud,
    precision_gps: gps.precision_gps,
    gps,
    fecha_captura: gps.fecha_captura,
    fecha_sincronizacion: null,
    estado: 'activo',
    sync_state: 'pending',
    consentimiento: null,
    sync_error: null,
    retry_count: 0,
    next_retry_at: Date.now(),
    created_at: existing?.created_at ?? now,
    updated_at: now,
    es_inventario: true,
    sector_codigo: submission.sector_codigo,
    ...(submission.priorizacion
      ? { priorizacion: submission.priorizacion, version_formula: INVENTORY_FORMULA_VERSION }
      : {}),
    priorizacion_resultado: localResult,
    capturado_por_id: submission.capturado_por_id,
    capturado_por_nombre: submission.capturado_por_nombre.trim(),
    ultimo_editor_por_id: submission.capturado_por_id,
    ultimo_editor_por_nombre: submission.capturado_por_nombre.trim(),
    ultimo_editor_por_rol: currentRoleForUser(submission.capturado_por_id),
    ...optionalInventoryTextFields(submission),
    cierre_autorizaciones: submission.cierre_autorizaciones ?? null,
  };
  const files: LocalFileBlobRecord[] = [
    {
      key: `${submission.id}:fotografia`,
      establecimiento_id: submission.id,
      tipo: 'fotografia',
      foto_id: gallery.coverId,
      orden: 1,
      blob: cover.blob,
      sha256: coverHash,
      mime_type: cover.blob.type || 'image/jpeg',
      size: cover.blob.size,
    },
    ...gallery.additionalFiles,
  ];

  await db.transaction('rw', db.establishments, db.fileBlobs, db.syncQueue, async () => {
    // Re-check in the write transaction so another open tab cannot turn a just-submitted
    // record back into an editable draft while we prepare its photographs.
    const current = await db.establishments.get(record.id);
    if (current && current.sync_state !== 'draft') {
      throw new Error('La ficha ya se guardó. Solo una persona administradora puede editarla una vez sincronizada.');
    }
    await db.establishments.put(record);
    await deleteGalleryPhotoRecords(db, submission.id);
    await db.fileBlobs.bulkPut(files);
    await db.syncQueue.put({
      id: submission.id,
      establecimiento_id: submission.id,
      status: 'pending',
      attempts: 0,
      last_error: null,
      next_retry_at: Date.now(),
      created_at: existing?.created_at ?? now,
      updated_at: now,
      operation: 'create',
    });
  });
  return record;
}

export async function saveLocalInventoryDraft(
  draft: InventoryCaptureDraft,
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  const now = new Date().toISOString();
  const id = draft.id ?? crypto.randomUUID();
  if (!UUID_PATTERN.test(id)) throw new Error('El UUID del borrador no es válido.');
  validateInventoryOwner(draft.capturado_por_id, draft.capturado_por_nombre);
  const existing = await db.establishments.get(id);
  if (existing && existing.sync_state !== 'draft') {
    throw new Error('La ficha ya se guardó. Solo una persona administradora puede editarla una vez sincronizada.');
  }
  const isExistingInventory = Boolean(
    existing?.es_inventario ||
      existing?.sector_codigo ||
      (existing?.capturado_por_id && existing.consentimiento === null)
  );
  if (existing && isExistingInventory && existing.capturado_por_id !== draft.capturado_por_id) {
    throw new Error('El borrador pertenece a otra persona y no se puede reasignar.');
  }
  if (existing && !isExistingInventory) {
    throw new Error('No se puede convertir un registro histórico en borrador de inventario.');
  }
  const resolved = mergeDefinedDraft(existing, { ...draft, id });
  const gps = normalizeDraftInventoryGps(resolved.gps);
  const localResult = tryCalculatePrioritization(resolved.priorizacion ?? null);
  const record: LocalEstablishmentRecord = {
    ...(existing ?? {} as LocalEstablishmentRecord),
    id,
    codigo: 'BORR',
    es_inventario: true,
    tipo: nullableText(resolved.tipo),
    nombre: resolved.nombre?.trim() ?? '',
    responsable: null,
    comuna_codigo: resolved.comuna_codigo ?? null,
    comuna_nombre: resolved.comuna_nombre ?? null,
    barrio_codigo: resolved.barrio_codigo ?? null,
    barrio_nombre: resolved.barrio_nombre ?? null,
    latitud: gps?.latitud ?? null,
    longitud: gps?.longitud ?? null,
    precision_gps: gps?.precision_gps ?? null,
    gps,
    fecha_captura: gps?.fecha_captura ?? null,
    fecha_sincronizacion: null,
    estado: 'activo',
    sync_state: 'draft',
    consentimiento: null,
    sync_error: null,
    retry_count: existing?.retry_count ?? 0,
    next_retry_at: null,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    ...(resolved.sector_codigo ? { sector_codigo: resolved.sector_codigo } : {}),
    ...(resolved.priorizacion ? { priorizacion: resolved.priorizacion } : {}),
    ...(resolved.sector_codigo ? { version_formula: resolved.version_formula ?? INVENTORY_FORMULA_VERSION } : {}),
    priorizacion_resultado: localResult ?? null,
    capturado_por_id: resolved.capturado_por_id,
    capturado_por_nombre: resolved.capturado_por_nombre.trim(),
    ultimo_editor_por_id: existing?.ultimo_editor_por_id ?? resolved.capturado_por_id,
    ultimo_editor_por_nombre:
      existing?.ultimo_editor_por_nombre ?? resolved.capturado_por_nombre.trim(),
    ultimo_editor_por_rol: currentRoleForUser(resolved.capturado_por_id),
    ...optionalInventoryTextFields(resolved),
  };
  const photoFiles =
    resolved.fotografias === undefined
      ? []
      : await prepareInventoryDraftPhotoFiles(id, resolved.fotografias);

  await db.transaction('rw', db.establishments, db.fileBlobs, db.syncQueue, async () => {
    // Re-check in the write transaction so another open tab cannot turn a just-submitted
    // record back into an editable draft while we prepare its photographs.
    const current = await db.establishments.get(record.id);
    if (current && current.sync_state !== 'draft') {
      throw new Error('La ficha ya se guardó. Solo una persona administradora puede editarla una vez sincronizada.');
    }
    await db.establishments.put(record);
    if (resolved.fotografias !== undefined) {
      await deleteInventoryPhotoRecords(db, id, true);
      if (photoFiles.length > 0) await db.fileBlobs.bulkPut(photoFiles);
    }
    await db.syncQueue.delete(id);
  });
  return record;
}

export async function saveLocalInventoryEdit(
  submission: InventoryEditSubmission,
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  validateInventoryEditSubmission(submission);
  const existing = await db.establishments.get(submission.id);
  const priorQueue = await db.syncQueue.get(submission.id);
  if (existing && existing.sync_state !== 'synced') {
    throw new Error('Sincroniza o descarta el cambio pendiente antes de volver a editar la ficha.');
  }
  if (existing && !existing.es_inventario && !existing.sector_codigo) {
    throw new Error('No se puede editar como inventario un registro histórico.');
  }
  if (existing && existing.codigo !== submission.codigo) {
    throw new Error('El código definitivo de la ficha no se puede cambiar.');
  }
  if (existing?.sector_codigo && existing.sector_codigo !== submission.sector_codigo) {
    throw new Error('El sector de una ficha numerada no se puede cambiar.');
  }
  if (existing?.capturado_por_id && existing.capturado_por_id !== submission.capturado_por_id) {
    throw new Error('La persona que capturó la ficha no se puede cambiar.');
  }
  if (
    existing &&
    ((existing.ruta ?? null) !== (submission.ruta ?? null) ||
      (existing.subruta ?? null) !== (submission.subruta ?? null))
  ) {
    throw new Error('La ruta y subruta de una ficha numerada no se pueden cambiar.');
  }
  if (submission.editor.rol !== 'administrador') {
    throw new Error('Solo una persona administradora puede editar una ficha guardada.');
  }

  const now = new Date().toISOString();
  const nextRetryAt = Date.now();
  const photoFiles: LocalFileBlobRecord[] = [];
  const photoUploadIds: string[] = [];
  const photoReplacements: Record<string, string> = {};
  for (const photo of submission.fotografias) {
    const sha256 = await hashBlob(photo.blob);
    const mime_type = photo.blob.type || 'image/jpeg';
    const index = photo.orden - 1;
    photoFiles.push({
      key: index === 0 ? `${submission.id}:fotografia` : `${submission.id}:fotografia:${photo.id}`,
      establecimiento_id: submission.id,
      tipo: index === 0 ? 'fotografia' : 'fotografia_galeria',
      foto_id: photo.id,
      orden: photo.orden,
      blob: photo.blob,
      sha256,
      mime_type,
      size: photo.blob.size,
    });
    if (photo.isNew || photo.replaces_photo_id) photoUploadIds.push(photo.id);
    if (photo.replaces_photo_id) photoReplacements[photo.id] = photo.replaces_photo_id;
  }

  const photoOrderIds = [...submission.fotografias]
    .sort((left, right) => left.orden - right.orden)
    .map((photo) => photo.id);
  const photoDeleteIds = [...new Set(submission.fotografias_eliminadas)].filter(
    (photoId) => !Object.values(photoReplacements).includes(photoId)
  );
  const capturedById = existing?.capturado_por_id ?? submission.capturado_por_id;
  const capturedByName = existing?.capturado_por_nombre ?? submission.capturado_por_nombre.trim();
  const record: LocalEstablishmentRecord = {
    ...(existing ?? {} as LocalEstablishmentRecord),
    id: submission.id,
    codigo: submission.codigo,
    tipo: submission.tipo.trim(),
    nombre: submission.nombre.trim(),
    responsable: existing?.responsable ?? null,
    comuna_codigo: submission.comuna_codigo,
    comuna_nombre: submission.comuna_nombre ?? existing?.comuna_nombre ?? null,
    barrio_codigo: submission.barrio_codigo ?? null,
    barrio_nombre: submission.barrio_nombre ?? null,
    latitud: submission.gps.latitud,
    longitud: submission.gps.longitud,
    precision_gps: submission.gps.precision_gps,
    gps: submission.gps,
    fecha_captura: submission.gps.fecha_captura,
    fecha_sincronizacion: existing?.fecha_sincronizacion ?? null,
    estado: existing?.estado ?? 'activo',
    sync_state: 'pending',
    consentimiento: existing?.consentimiento ?? null,
    sync_error: null,
    retry_count: 0,
    next_retry_at: nextRetryAt,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    es_inventario: true,
    sector_codigo: existing?.sector_codigo ?? submission.sector_codigo,
    capturado_por_id: capturedById,
    capturado_por_nombre: capturedByName,
    ultimo_editor_por_id: submission.editor.id,
    ultimo_editor_por_nombre: submission.editor.nombre.trim(),
    ultimo_editor_por_rol: submission.editor.rol,
    ...optionalInventoryTextFields(submission),
  };

  await db.transaction('rw', db.establishments, db.fileBlobs, db.syncQueue, async () => {
    await db.establishments.put(record);
    await deleteInventoryPhotoRecords(db, submission.id, true);
    await db.fileBlobs.bulkPut(photoFiles);
    await db.syncQueue.put({
      id: submission.id,
      establecimiento_id: submission.id,
      status: 'pending',
      attempts: 0,
      last_error: null,
      next_retry_at: nextRetryAt,
      created_at: priorQueue?.created_at ?? now,
      updated_at: now,
      operation: 'update',
      photo_upload_ids: photoUploadIds,
      photo_delete_ids: photoDeleteIds,
      photo_replacements: photoReplacements,
      photo_order_ids: photoOrderIds,
    });
  });
  return record;
}

function validateInventoryCaptureSubmission(submission: InventoryCaptureSubmission): void {
  if (!UUID_PATTERN.test(submission.id)) throw new Error('El UUID de la ficha no es válido.');
  validateInventoryOwner(submission.capturado_por_id, submission.capturado_por_nombre);
  if (!submission.tipo.trim()) throw new Error('Selecciona el tipo de elemento inventariado.');
  if (submission.nombre.trim().length < 2 || submission.nombre.trim().length > 255) {
    throw new Error('El nombre debe tener entre 2 y 255 caracteres.');
  }
  if (!submission.comuna_codigo.trim()) throw new Error('Selecciona el territorio oficial.');
  if (!INVENTORY_SECTOR_CODES.includes(submission.sector_codigo)) {
    throw new Error('Selecciona un sector válido para el inventario.');
  }
  if (!isValidInventoryGps(submission.gps)) {
    throw new Error('Captura una ubicación GPS real antes de sincronizar la ficha.');
  }
  if (submission.version_formula && submission.version_formula !== INVENTORY_FORMULA_VERSION) {
    throw new Error(`La versión de fórmula ${submission.version_formula} no está soportada por este cliente.`);
  }
  if (submission.cierre_autorizaciones) {
    const cierre = submission.cierre_autorizaciones;
    if (submission.encuesta_actor) throw new Error('La ficha con cierre no admite la encuesta anterior.');
    if (!submission.priorizacion) throw new Error('Completa la matriz de priorización antes de guardar.');
    if (cierre.autoriza_datos !== true || cierre.autoriza_imagen !== true) {
      throw new Error('Se requieren ambas autorizaciones para guardar; puedes guardar un borrador.');
    }
    if (!cierre.version_terminos.trim() || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(cierre.firma_data_url)) {
      throw new Error('Se requiere una firma y su versión de autorización para guardar.');
    }
  }
  if (submission.priorizacion) calculateInventoryPrioritization(submission.priorizacion);
  validateInventoryPhotoInputs(submission.fotografias, true);
}

function validateInventoryEditSubmission(submission: InventoryEditSubmission): void {
  validateInventoryCaptureSubmission(submission);
  if (!submission.codigo.trim() || ['PEND', 'BORR'].includes(submission.codigo)) {
    throw new Error('Solo se puede editar una ficha con código definitivo.');
  }
  validateInventoryOwner(submission.editor.id, submission.editor.nombre);
  const deleted = new Set<string>();
  for (const photoId of submission.fotografias_eliminadas) {
    if (!UUID_PATTERN.test(photoId) || deleted.has(photoId)) {
      throw new Error('La lista de fotografías eliminadas contiene UUID inválidos o repetidos.');
    }
    deleted.add(photoId);
  }
  for (const photo of submission.fotografias) {
    if (photo.replaces_photo_id) {
      if (!UUID_PATTERN.test(photo.replaces_photo_id) || photo.replaces_photo_id === photo.id) {
        throw new Error('La foto reemplazada debe tener un UUID distinto y válido.');
      }
      if (deleted.has(photo.replaces_photo_id)) {
        throw new Error('Una foto no puede reemplazarse y eliminarse en el mismo cambio.');
      }
    }
  }
}

function validateInventoryOwner(id: string, name: string): void {
  if (!UUID_PATTERN.test(id) || !name.trim()) {
    throw new Error('La ficha debe conservar el ID y el nombre de la persona que la capturó.');
  }
}

function mergeDefinedDraft(
  existing: LocalEstablishmentRecord | undefined,
  draft: InventoryCaptureDraft
): InventoryCaptureDraft {
  const supplied = Object.fromEntries(
    Object.entries(draft).filter(([, value]) => value !== undefined)
  );
  return { ...(existing ?? {}), ...supplied } as InventoryCaptureDraft;
}

function currentRoleForUser(userId: string): 'recolector' | 'administrador' {
  const currentUser = resolveCurrentUser(undefined);
  return currentUser?.id === userId ? currentUser.rol : 'recolector';
}

function optionalInventoryTextFields(
  fields: Partial<InventoryCaptureSubmission | InventoryCaptureDraft>
): Pick<
  LocalEstablishmentRecord,
  | 'ruta'
  | 'subruta'
  | 'descripcion'
  | 'categoria'
  | 'direccion'
  | 'barrio_vereda_texto'
  | 'contacto_privado'
  | 'responsable_nombre'
  | 'responsable_cargo'
  | 'responsable_telefono'
  | 'responsable_correo'
  | 'formalidad_estado'
  | 'rnt_estado'
  | 'rnt'
  | 'operacion'
  | 'operacion_detalle'
  | 'servicios'
  | 'servicios_detalle'
  | 'accesibilidad'
  | 'accesibilidad_detalle'
  | 'seguridad'
  | 'seguridad_detalle'
  | 'sostenibilidad'
  | 'sostenibilidad_detalle'
  | 'acuerdos'
  | 'encuesta_actor'
  | 'acuerdos_autorizacion_detalle'
  | 'priorizacion_observaciones'
> {
  return {
    ruta: nullableText(fields.ruta),
    subruta: nullableText(fields.subruta),
    descripcion: nullableText(fields.descripcion),
    categoria: nullableText(fields.categoria),
    direccion: nullableText(fields.direccion),
    barrio_vereda_texto: nullableText(fields.barrio_vereda_texto),
    contacto_privado: nullableText(fields.contacto_privado),
    responsable_nombre: nullableText(fields.responsable_nombre),
    responsable_cargo: nullableText(fields.responsable_cargo),
    responsable_telefono: nullableText(fields.responsable_telefono),
    responsable_correo: nullableText(fields.responsable_correo),
    formalidad_estado: fields.formalidad_estado ?? null,
    rnt_estado: fields.rnt_estado ?? null,
    rnt: nullableText(fields.rnt),
    operacion: nullableText(fields.operacion),
    operacion_detalle: fields.operacion_detalle ?? null,
    servicios: nullableText(fields.servicios),
    servicios_detalle: fields.servicios_detalle ?? null,
    accesibilidad: nullableText(fields.accesibilidad),
    accesibilidad_detalle: fields.accesibilidad_detalle ?? null,
    seguridad: nullableText(fields.seguridad),
    seguridad_detalle: fields.seguridad_detalle ?? null,
    sostenibilidad: nullableText(fields.sostenibilidad),
    sostenibilidad_detalle: fields.sostenibilidad_detalle ?? null,
    acuerdos: nullableText(fields.acuerdos),
    encuesta_actor: fields.encuesta_actor ?? null,
    acuerdos_autorizacion_detalle: fields.acuerdos_autorizacion_detalle ?? null,
    priorizacion_observaciones: normalizeObservations(fields.priorizacion_observaciones),
  };
}

function inventoryPayloadTextFields(
  record: LocalEstablishmentRecord
): Partial<InventoryStagingPayload> {
  const nonEmptyObs = compactObservations(record.priorizacion_observaciones);
  return {
    ...(record.ruta ? { ruta: record.ruta } : {}),
    ...(record.subruta ? { subruta: record.subruta } : {}),
    ...(record.descripcion ? { descripcion: record.descripcion } : {}),
    ...(record.categoria ? { categoria: record.categoria } : {}),
    ...(record.direccion ? { direccion: record.direccion } : {}),
    ...(record.barrio_vereda_texto ? { barrio_vereda_texto: record.barrio_vereda_texto } : {}),
    ...(record.contacto_privado ? { contacto_privado: record.contacto_privado } : {}),
    ...(record.responsable_nombre ? { responsable_nombre: record.responsable_nombre } : {}),
    ...(record.responsable_cargo ? { responsable_cargo: record.responsable_cargo } : {}),
    ...(record.responsable_telefono ? { responsable_telefono: record.responsable_telefono } : {}),
    ...(record.responsable_correo ? { responsable_correo: record.responsable_correo } : {}),
    ...(record.formalidad_estado ? { formalidad_estado: record.formalidad_estado } : {}),
    ...(record.rnt_estado ? { rnt_estado: record.rnt_estado } : {}),
    ...(record.rnt ? { rnt: record.rnt } : {}),
    ...(record.operacion ? { operacion: record.operacion } : {}),
    ...(record.operacion_detalle ? { operacion_detalle: record.operacion_detalle } : {}),
    ...(record.servicios ? { servicios: record.servicios } : {}),
    ...(record.servicios_detalle ? { servicios_detalle: record.servicios_detalle } : {}),
    ...(record.accesibilidad ? { accesibilidad: record.accesibilidad } : {}),
    ...(record.accesibilidad_detalle ? { accesibilidad_detalle: record.accesibilidad_detalle } : {}),
    ...(record.seguridad ? { seguridad: record.seguridad } : {}),
    ...(record.seguridad_detalle ? { seguridad_detalle: record.seguridad_detalle } : {}),
    ...(record.sostenibilidad ? { sostenibilidad: record.sostenibilidad } : {}),
    ...(record.sostenibilidad_detalle ? { sostenibilidad_detalle: record.sostenibilidad_detalle } : {}),
    ...(record.acuerdos ? { acuerdos: record.acuerdos } : {}),
    ...(record.acuerdos_autorizacion_detalle
      ? { acuerdos_autorizacion_detalle: record.acuerdos_autorizacion_detalle }
      : {}),
    ...(nonEmptyObs ? { priorizacion_observaciones: nonEmptyObs } : {}),
  };
}

function normalizeObservations(
  obs: InventoryPrioritizationObservations | null | undefined
): InventoryPrioritizationObservations | null {
  if (!obs) return null;
  const criteria: InventoryPrioritizationCriterion[] = [
    'pertinencia',
    'accesibilidad',
    'sostenibilidad',
    'calidad_seguridad',
    'logistica',
    'articulacion',
    'promocion',
  ];
  const out: InventoryPrioritizationObservations = {};
  for (const key of criteria) {
    const val = obs[key];
    if (val !== undefined) {
      out[key] = nullableText(val);
    }
  }
  return out;
}

function compactObservations(
  obs: InventoryPrioritizationObservations | null | undefined
): InventoryPrioritizationObservations | undefined {
  if (!obs) return undefined;
  const out: InventoryPrioritizationObservations = {};
  let hasAny = false;
  for (const [key, value] of Object.entries(obs)) {
    const clean = nullableText(value);
    if (clean) {
      out[key as InventoryPrioritizationCriterion] = clean;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function nullableText(value: string | null | undefined): string | null {
  const clean = value?.trim();
  return clean ? clean : null;
}

function normalizeDraftInventoryGps(gps: InventoryGpsCapture | null | undefined): InventoryGpsCapture | null {
  return gps && isValidInventoryGps(gps) ? gps : null;
}

function isValidInventoryGps(gps: InventoryGpsCapture): boolean {
  return (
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

function validateInventoryPhotoInputs(photos: InventoryPhotoInput[], requireAtLeastOne: boolean): void {
  if ((requireAtLeastOne && photos.length < 1) || photos.length > 5) {
    throw new Error('La galería debe tener entre una y cinco fotografías.');
  }
  const seenIds = new Set<string>();
  for (const [index, photo] of photos.entries()) {
    if (!UUID_PATTERN.test(photo.id) || seenIds.has(photo.id) || photo.orden !== index + 1) {
      throw new Error('Cada fotografía debe tener un UUID único y orden consecutivo desde uno.');
    }
    if (photo.blob.size <= 0) throw new Error('No se pueden sincronizar fotografías vacías.');
    seenIds.add(photo.id);
  }
}

async function prepareInventoryDraftPhotoFiles(
  establishmentId: string,
  photos: InventoryPhotoInput[]
): Promise<LocalFileBlobRecord[]> {
  validateInventoryPhotoInputs(photos, false);
  const files: LocalFileBlobRecord[] = [];
  for (const [index, photo] of photos.entries()) {
    files.push({
      key: index === 0 ? `${establishmentId}:fotografia` : `${establishmentId}:fotografia:${photo.id}`,
      establecimiento_id: establishmentId,
      tipo: index === 0 ? 'fotografia' : 'fotografia_galeria',
      foto_id: photo.id,
      orden: photo.orden,
      blob: photo.blob,
      sha256: await hashBlob(photo.blob),
      mime_type: photo.blob.type || 'image/jpeg',
      size: photo.blob.size,
    });
  }
  return files;
}

async function deleteInventoryPhotoRecords(
  db: GeoLocalDatabase,
  establishmentId: string,
  includeCover: boolean
): Promise<void> {
  const records = await db.fileBlobs.where('establecimiento_id').equals(establishmentId).toArray();
  const keys = records
    .filter(
      (record) =>
        record.tipo === 'fotografia_galeria' || (includeCover && record.tipo === 'fotografia')
    )
    .map((record) => record.key);
  if (keys.length > 0) await db.fileBlobs.bulkDelete(keys);
}

function normalizeDraftCoordinates(
  draft: Partial<CharacterizationSubmission>
): { latitud: number; longitud: number; precision_gps: number } | null {
  const { latitud, longitud, precision_gps } = draft;
  if (
    typeof latitud !== 'number' ||
    typeof longitud !== 'number' ||
    typeof precision_gps !== 'number' ||
    !Number.isFinite(latitud) ||
    !Number.isFinite(longitud) ||
    !Number.isFinite(precision_gps) ||
    precision_gps <= 0 ||
    latitud < -90 || latitud > 90 ||
    longitud < -180 || longitud > 180 ||
    (latitud === 0 && longitud === 0)
  ) {
    return null;
  }
  return { latitud, longitud, precision_gps };
}

function isCompletePrioritization(
  scores: InventoryAssessmentDraft['priorizacion'] | null
): scores is InventoryPrioritizationScores {
  return Boolean(
    scores &&
      Object.values(scores).length === 7 &&
      Object.values(scores).every((score) => typeof score === 'number' && Number.isFinite(score)) &&
      'pertinencia' in scores &&
      'accesibilidad' in scores &&
      'sostenibilidad' in scores &&
      'calidad_seguridad' in scores &&
      'logistica' in scores &&
      'articulacion' in scores &&
      'promocion' in scores
  );
}

function tryCalculatePrioritization(
  scores: InventoryAssessmentDraft['priorizacion'] | null
): InventoryPrioritizationResult | undefined {
  if (!isCompletePrioritization(scores)) return undefined;
  try {
    return calculateInventoryPrioritization(scores);
  } catch {
    return undefined;
  }
}

async function prepareInventoryGallery(
  db: GeoLocalDatabase,
  establishmentId: string,
  coverBlob: Blob,
  coverHash: string,
  inputPhotos?: InventoryPhotoInput[]
): Promise<PreparedInventoryGallery> {
  const existingCover = await db.fileBlobs.get(`${establishmentId}:fotografia`);
  const photos = inputPhotos?.length
    ? [...inputPhotos].sort((a, b) => a.orden - b.orden)
    : [{ id: existingCover?.foto_id ?? crypto.randomUUID(), orden: 1, blob: coverBlob }];

  if (photos.length < 1 || photos.length > 5) {
    throw new Error('La galería debe tener entre una y cinco fotografías.');
  }
  const seenIds = new Set<string>();
  const manifest: InventoryPhotoManifestItem[] = [];
  const additionalFiles: LocalFileBlobRecord[] = [];

  for (const [index, photo] of photos.entries()) {
    if (!UUID_PATTERN.test(photo.id) || seenIds.has(photo.id)) {
      throw new Error('Cada fotografía debe tener un UUID único y estable.');
    }
    if (photo.orden !== index + 1) {
      throw new Error('El orden de las fotografías debe ser consecutivo desde uno.');
    }
    if (photo.blob.size <= 0) {
      throw new Error('No se pueden sincronizar fotografías vacías.');
    }
    seenIds.add(photo.id);
    const sha256 = await hashBlob(photo.blob);
    if (index === 0 && sha256 !== coverHash) {
      throw new Error('La primera fotografía de la galería debe coincidir con la portada.');
    }
    const mime_type = photo.blob.type || 'image/jpeg';
    manifest.push({ id: photo.id, orden: photo.orden, sha256, mime_type, size: photo.blob.size });
    if (index > 0) {
      additionalFiles.push({
        key: `${establishmentId}:fotografia:${photo.id}`,
        establecimiento_id: establishmentId,
        tipo: 'fotografia_galeria',
        foto_id: photo.id,
        orden: photo.orden,
        blob: photo.blob,
        sha256,
        mime_type,
        size: photo.blob.size,
      });
    }
  }

  return { manifest, coverId: manifest[0]!.id, additionalFiles };
}

async function prepareDraftFileBlobs(draft: LocalDraftInput): Promise<LocalFileBlobRecord[]> {
  const blobs: LocalFileBlobRecord[] = [];
  const coverHash = draft.photoBlob ? await hashBlob(draft.photoBlob) : undefined;

  if (draft.photoBlob) {
    blobs.push({
      key: `${draft.id}:fotografia`,
      establecimiento_id: draft.id,
      tipo: 'fotografia',
      blob: draft.photoBlob,
      sha256: coverHash!,
      mime_type: draft.photoBlob.type || 'image/jpeg',
      size: draft.photoBlob.size,
    });
  }
  if (draft.thumbnailBlob) {
    blobs.push({
      key: `${draft.id}:miniatura`,
      establecimiento_id: draft.id,
      tipo: 'miniatura',
      blob: draft.thumbnailBlob,
      sha256: await hashBlob(draft.thumbnailBlob),
      mime_type: draft.thumbnailBlob.type || 'image/jpeg',
      size: draft.thumbnailBlob.size,
    });
  }
  if (draft.signatureBlob) {
    blobs.push({
      key: `${draft.id}:firma`,
      establecimiento_id: draft.id,
      tipo: 'firma',
      blob: draft.signatureBlob,
      sha256: await hashBlob(draft.signatureBlob),
      mime_type: draft.signatureBlob.type || 'image/png',
      size: draft.signatureBlob.size,
    });
  }

  return blobs;
}

async function deleteGalleryPhotoRecords(db: GeoLocalDatabase, establishmentId: string): Promise<void> {
  const keys = await db.fileBlobs
    .where('[establecimiento_id+tipo]')
    .equals([establishmentId, 'fotografia_galeria'])
    .primaryKeys();
  if (keys.length > 0) await db.fileBlobs.bulkDelete(keys);
}

async function hashBlob(blob: Blob): Promise<string> {
  return sha256Hex(await blobToUint8Array(blob));
}

interface InventoryStagingData {
  sector_codigo: (typeof INVENTORY_SECTOR_CODES)[number];
  priorizacion?: InventoryPrioritizationScores;
  version_formula: typeof INVENTORY_FORMULA_VERSION;
  manifest: InventoryPhotoManifestItem[];
  photosById: Map<string, LocalFileBlobRecord>;
  localResult?: InventoryPrioritizationResult;
}

async function loadInventoryStagingData(
  db: GeoLocalDatabase,
  establishment: LocalEstablishmentRecord
): Promise<InventoryStagingData> {
  const cover = await db.fileBlobs.get(`${establishment.id}:fotografia`);
  if (!cover) throw new Error('Falta la foto de portada local de la ficha de inventario.');
  if (!establishment.sector_codigo) throw new Error('La ficha de inventario no tiene sector.');
  if (!INVENTORY_SECTOR_CODES.includes(establishment.sector_codigo)) {
    throw new Error('La ficha contiene un sector que el cliente no reconoce.');
  }
  if (!establishment.tipo?.trim()) throw new Error('La ficha de inventario no tiene tipo.');
  if (!establishment.nombre.trim() || !establishment.comuna_codigo) {
    throw new Error('La ficha no tiene nombre o territorio oficial.');
  }
  if (!establishment.gps || !isValidInventoryGps(establishment.gps)) {
    throw new Error('La ficha no tiene una captura GPS real válida.');
  }
  if (!cover.foto_id || cover.orden !== 1) {
    throw new Error('Falta la identidad estable de la foto portada para sincronizar la galería.');
  }
  const scores = establishment.priorizacion ?? undefined;
  if (scores && !isCompletePrioritization(scores)) {
    throw new Error('La ficha no tiene los siete criterios de priorización completos.');
  }
  const version_formula = establishment.version_formula ?? INVENTORY_FORMULA_VERSION;
  if (version_formula !== INVENTORY_FORMULA_VERSION) {
    throw new Error(`La versión de fórmula ${version_formula} no está soportada por este cliente.`);
  }

  const storedPhotos = await db.fileBlobs
    .where('[establecimiento_id+tipo]')
    .equals([establishment.id, 'fotografia_galeria'])
    .toArray();
  const photos = [cover, ...storedPhotos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  if (photos.length < 1 || photos.length > 5) {
    throw new Error('La galería debe tener entre una y cinco fotografías.');
  }

  const seenIds = new Set<string>();
  const manifest: InventoryPhotoManifestItem[] = [];
  const photosById = new Map<string, LocalFileBlobRecord>();
  for (const [index, photo] of photos.entries()) {
    if (!photo.foto_id || !UUID_PATTERN.test(photo.foto_id) || seenIds.has(photo.foto_id)) {
      throw new Error('La galería tiene un identificador de foto inválido o repetido.');
    }
    if (photo.orden !== index + 1) {
      throw new Error('El orden local de las fotografías debe ser consecutivo desde uno.');
    }
    seenIds.add(photo.foto_id);
    manifest.push({
      id: photo.foto_id,
      orden: photo.orden,
      sha256: photo.sha256,
      mime_type: photo.mime_type,
      size: photo.size,
    });
    photosById.set(photo.foto_id, photo);
  }
  if (manifest[0]?.sha256 !== cover.sha256) {
    throw new Error('El checksum de portada no coincide con la primera fotografía de la galería.');
  }

  return {
    sector_codigo: establishment.sector_codigo,
    priorizacion: scores,
    version_formula,
    manifest,
    photosById,
    localResult: scores ? calculateInventoryPrioritization(scores) : undefined,
  };
}

async function fetchInventoryPrioritizationResult(
  establishmentId: string,
  expectedCode: string,
  token: string,
  inventory: Required<Pick<InventoryStagingData, 'priorizacion' | 'localResult'>>,
  adapter: SyncAdapter
): Promise<{
  submittedResult: InventoryPrioritizationResult;
  latestScores: InventoryPrioritizationScores;
  latestResult: InventoryPrioritizationResult;
  latestObservations?: InventoryPrioritizationObservations | null;
}> {
  if (!adapter.fetchInventoryDetail) {
    throw new Error('Se requiere consultar el detalle privado para validar la ficha ya sincronizada.');
  }
  const response = await adapter.fetchInventoryDetail(establishmentId, token);
  const establishment = response.establishment;
  if (establishment?.id !== establishmentId || establishment.codigo !== expectedCode) {
    throw new Error('El detalle privado no coincide con la ficha sincronizada por UUID y código.');
  }

  const evaluations = establishment.priorizaciones;
  const latestEvaluation = selectLatestInventoryPrioritizationEvaluation(evaluations);
  if (latestEvaluation.version_formula !== INVENTORY_FORMULA_VERSION) {
    throw new Error(`La ficha sincronizada usa una fórmula no soportada: ${latestEvaluation.version_formula}.`);
  }

  const submittedEvaluations = evaluations.filter(
    (evaluation) =>
      evaluation.version_formula === INVENTORY_FORMULA_VERSION &&
      inventoryPrioritizationScoresMatch(inventory.priorizacion, scoresFromEvaluation(evaluation))
  );
  if (submittedEvaluations.length === 0) {
    throw new Error('El historial del servidor no contiene la priorización enviada por esta ficha.');
  }
  const submittedEvaluation = selectLatestInventoryPrioritizationEvaluation(submittedEvaluations);
  const submittedResult = resultFromEvaluation(submittedEvaluation);
  if (!inventoryPrioritizationResultsMatch(inventory.localResult, submittedResult)) {
    throw new Error('La priorización enviada no coincide con su evaluación histórica del servidor.');
  }

  const latestScores = scoresFromEvaluation(latestEvaluation);
  const latestResult = resultFromEvaluation(latestEvaluation);
  const calculatedLatestResult = calculateInventoryPrioritization(latestScores);
  if (!inventoryPrioritizationResultsMatch(calculatedLatestResult, latestResult)) {
    throw new Error('La priorización más reciente del servidor no coincide con la fórmula local.');
  }
  return {
    submittedResult,
    latestScores,
    latestResult,
    latestObservations: latestEvaluation.observaciones ?? null,
  };
}

function scoresFromEvaluation(
  evaluation: InventoryPrioritizationHistory
): InventoryPrioritizationScores {
  return {
    pertinencia: evaluation.pertinencia,
    accesibilidad: evaluation.accesibilidad,
    sostenibilidad: evaluation.sostenibilidad,
    calidad_seguridad: evaluation.calidad_seguridad,
    logistica: evaluation.logistica,
    articulacion: evaluation.articulacion,
    promocion: evaluation.promocion,
  };
}

function resultFromEvaluation(
  evaluation: InventoryPrioritizationHistory
): InventoryPrioritizationResult {
  return {
    version_formula: evaluation.version_formula,
    puntaje_total: evaluation.puntaje_total,
    clasificacion: evaluation.clasificacion,
  };
}

function inventoryPrioritizationScoresMatch(
  local: InventoryPrioritizationScores,
  server: InventoryPrioritizationScores
): boolean {
  const criteria: Array<keyof InventoryPrioritizationScores> = [
    'pertinencia',
    'accesibilidad',
    'sostenibilidad',
    'calidad_seguridad',
    'logistica',
    'articulacion',
    'promocion',
  ];
  return criteria.every(
    (criterion) =>
      Number.isFinite(local[criterion]) &&
      Number.isFinite(server[criterion]) &&
      local[criterion] === server[criterion]
  );
}

export function computeBackoffMs(attempts: number): number {
  return Math.min(300_000, 3000 * Math.pow(2, Math.max(0, attempts)));
}

function resolveCurrentUser(
  override: InventoryEditorIdentity | null | undefined
): InventoryEditorIdentity | null {
  if (override !== undefined) return override;
  return useAppStore.getState().authSession?.user ?? null;
}

function inventorySyncAllowed(
  record: LocalEstablishmentRecord,
  operation: 'create' | 'update',
  currentUser: InventoryEditorIdentity | null
): boolean {
  if (!currentUser?.id) return false;
  const expectedUserId =
    operation === 'update' ? record.ultimo_editor_por_id : record.capturado_por_id;
  return Boolean(expectedUserId && expectedUserId === currentUser.id);
}

async function markOwnershipBlocked(
  db: GeoLocalDatabase,
  record: LocalEstablishmentRecord,
  queue: LocalSyncQueueRecord | undefined,
  currentUser: InventoryEditorIdentity | null,
  operation: 'create' | 'update'
): Promise<void> {
  const expectedName =
    operation === 'update'
      ? record.ultimo_editor_por_nombre
      : record.capturado_por_nombre;
  const message = currentUser
    ? `Esta ${operation === 'update' ? 'edición' : 'captura'} pertenece a ${expectedName || 'otra sesión'}. Inicia sesión con la cuenta que la guardó para sincronizarla.`
    : 'Inicia sesión con la cuenta que creó o editó esta ficha para sincronizarla.';
  if (record.sync_state === 'failed' && record.sync_error === message) return;

  const now = new Date().toISOString();
  const retryAt = Date.now();
  await db.transaction('rw', db.establishments, db.syncQueue, async () => {
    await db.establishments.update(record.id, {
      sync_state: 'failed',
      sync_error: message,
      next_retry_at: retryAt,
      updated_at: now,
    });
    await db.syncQueue.put({
      ...(queue ?? {}),
      id: record.id,
      establecimiento_id: record.id,
      status: 'failed',
      attempts: queue?.attempts ?? record.retry_count,
      last_error: message,
      next_retry_at: retryAt,
      created_at: queue?.created_at ?? record.created_at,
      updated_at: now,
      operation,
    });
  });
}

export async function syncOneRecord(
  establecimientoId: string,
  token: string,
  options: SyncOptions = {}
): Promise<boolean> {
  const db = options.db ?? localDb;
  const adapter = options.adapter ?? defaultAdapter;

  const est = await db.establishments.get(establecimientoId);
  if (!est || est.sync_state === 'draft' || est.sync_state === 'synced') {
    return true;
  }

  if (est.es_inventario || est.sector_codigo) {
    const currentUser = resolveCurrentUser(options.currentUser);
    const queue = await db.syncQueue.get(est.id);
    const operation = queue?.operation ?? 'create';
    if (!inventorySyncAllowed(est, operation, currentUser)) {
      await markOwnershipBlocked(db, est, queue, currentUser, operation);
      return false;
    }
    if (operation === 'update') {
      return syncInventoryEditRecord(est, token, db, adapter);
    }
    return syncInventoryRecord(est, token, db, adapter);
  }

  if (
    est.latitud === null ||
    est.longitud === null ||
    est.precision_gps === null ||
    est.comuna_codigo === null ||
    est.fecha_captura === null ||
    est.responsable === null ||
    est.consentimiento === null
  ) {
    await markFailed(
      db,
      est,
      'El registro heredado no tiene ubicación, territorio, contacto o consentimiento válidos para sincronizar.'
    );
    return false;
  }

  const [foto, mini, firma] = await Promise.all([
    db.fileBlobs.get(`${establecimientoId}:fotografia`),
    db.fileBlobs.get(`${establecimientoId}:miniatura`),
    db.fileBlobs.get(`${establecimientoId}:firma`),
  ]);

  if (!foto || !mini || !firma) {
    const errMsg = 'Faltan archivos locales (fotografía, miniatura o firma) para sincronizar.';
    await markFailed(db, est, errMsg);
    return false;
  }

  const nowIso = new Date().toISOString();
  await db.establishments.update(est.id, { sync_state: 'syncing', sync_error: null, updated_at: nowIso });
  await db.syncQueue.update(est.id, { status: 'syncing', last_error: null, updated_at: nowIso });

  try {
    const payload: LegacyEstablishmentStagingPayload = {
      nombre: est.nombre,
      responsable: est.responsable,
      comuna_codigo: est.comuna_codigo,
      barrio_codigo: est.barrio_codigo,
      latitud: est.latitud,
      longitud: est.longitud,
      precision_gps: est.precision_gps,
      fecha_captura: est.fecha_captura,
      consentimiento: {
        aceptado: est.consentimiento.aceptado,
        version_terminos: est.consentimiento.version_terminos,
        hash_contenido: est.consentimiento.hash_contenido,
        fecha_aceptacion: est.consentimiento.fecha_aceptacion,
      },
      expected_files: {
        fotografia_sha256: foto.sha256,
        miniatura_sha256: mini.sha256,
        firma_sha256: firma.sha256,
      },
    };

    const stagingRes = await adapter.upsertStaging(
      est.id,
      payload,
      token
    );

    if (stagingRes.already_synced && stagingRes.codigo) {
      await markSynced(db, est.id, stagingRes.codigo);
      return true;
    }

    const blobMap: Record<'fotografia' | 'miniatura' | 'firma', LocalFileBlobRecord> = {
      fotografia: foto,
      miniatura: mini,
      firma,
    };

    const missing = stagingRes.missing_files ?? ['fotografia', 'miniatura', 'firma'];
    for (const tipo of missing) {
      if (tipo === 'fotografia' || tipo === 'miniatura' || tipo === 'firma') {
        const item = blobMap[tipo];
        const uploadRes = await adapter.uploadStagedFile(est.id, tipo, item.blob, item.sha256, token);
        if (uploadRes.checksum.toLowerCase() !== item.sha256.toLowerCase()) {
          throw new Error(`El servidor confirmó un checksum distinto para ${tipo}.`);
        }
      }
    }

    const commitRes = await adapter.commitStagedEstablishment(est.id, token);
    if (commitRes.establishment.id !== est.id) {
      throw new Error('El servidor confirmó una ficha con un UUID distinto al local.');
    }
    await markSynced(db, est.id, commitRes.establishment.codigo);
    return true;
  } catch (err) {
    await markFailed(db, est, syncErrorMessage(err, 'Error de red durante la sincronización.'), isUnauthorized(err));
    return false;
  }
}

async function syncInventoryRecord(
  establishment: LocalEstablishmentRecord,
  token: string,
  db: GeoLocalDatabase,
  adapter: SyncAdapter
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  await db.establishments.update(establishment.id, {
    sync_state: 'syncing',
    sync_error: null,
    updated_at: nowIso,
  });
  await db.syncQueue.update(establishment.id, {
    status: 'syncing',
    last_error: null,
    updated_at: nowIso,
  });

  try {
    const inventory = await loadInventoryStagingData(db, establishment);
    const gps = establishment.gps!;
    const payload: InventoryStagingPayload = {
      tipo: establishment.tipo!.trim(),
      nombre: establishment.nombre.trim(),
      comuna_codigo: establishment.comuna_codigo!,
      barrio_codigo: establishment.barrio_codigo,
      gps,
      fecha_captura: gps.fecha_captura,
      sector_codigo: inventory.sector_codigo,
      ...(inventory.priorizacion
        ? { priorizacion: inventory.priorizacion, version_formula: inventory.version_formula }
        : {}),
      fotografias: inventory.manifest,
      ...(establishment.cierre_autorizaciones ? { cierre_autorizaciones: establishment.cierre_autorizaciones } : {}),
      ...(establishment.encuesta_actor ? { encuesta_actor: establishment.encuesta_actor } : {}),
      ...inventoryPayloadTextFields(establishment),
    };
    const stagingRes = await adapter.upsertStaging(establishment.id, payload, token);

    if (stagingRes.already_synced) {
      if (!stagingRes.codigo || ['PEND', 'BORR'].includes(stagingRes.codigo)) {
        throw new Error('El servidor marcó la ficha como sincronizada sin devolver su código definitivo.');
      }
      if (!inventory.priorizacion || !inventory.localResult) {
        await markSynced(db, establishment.id, stagingRes.codigo);
        return true;
      }
      const serverState = await fetchInventoryPrioritizationResult(
        establishment.id,
        stagingRes.codigo,
        token,
        { priorizacion: inventory.priorizacion, localResult: inventory.localResult },
        adapter
      );
      if (
        stagingRes.priorizacion_resultado &&
        !inventoryPrioritizationResultsMatch(serverState.submittedResult, stagingRes.priorizacion_resultado) &&
        !inventoryPrioritizationResultsMatch(serverState.latestResult, stagingRes.priorizacion_resultado)
      ) {
        throw new Error('El staging devuelve una priorización ajena al historial privado de la ficha.');
      }
      await markSynced(
        db,
        establishment.id,
        stagingRes.codigo,
        serverState.latestResult,
        serverState.latestScores,
        serverState.latestObservations
      );
      return true;
    }

    const authoritativeResult = stagingRes.priorizacion_resultado;
    if (inventory.localResult) {
      if (!authoritativeResult) {
        throw new Error('El servidor no devolvió el resultado autoritativo de priorización v1.');
      }
      await db.establishments.update(establishment.id, {
        priorizacion_resultado: authoritativeResult,
      });
      if (!inventoryPrioritizationResultsMatch(inventory.localResult, authoritativeResult)) {
        throw new Error(
          `El resultado de priorización local (${inventory.localResult.puntaje_total}) no coincide con el del servidor (${authoritativeResult.puntaje_total}); el registro sigue guardado y no se finalizó la sincronización.`
        );
      }
    }

    if (!Array.isArray(stagingRes.missing_photos)) {
      throw new Error('El servidor no devolvió la lista de fotografías faltantes para la galería.');
    }
    for (const photoId of new Set(stagingRes.missing_photos)) {
      const photo = inventory.photosById.get(photoId);
      if (!photo) {
        throw new Error(`El servidor solicitó una fotografía que no existe localmente (${photoId}).`);
      }
      if (!adapter.uploadStagedGalleryPhoto) {
        throw new Error('El adaptador no permite subir fotografías de la ficha.');
      }
      const uploadRes = await adapter.uploadStagedGalleryPhoto(
        establishment.id,
        photoId,
        photo.blob,
        photo.sha256,
        token
      );
      if (
        uploadRes.id !== photoId ||
        uploadRes.checksum.toLowerCase() !== photo.sha256.toLowerCase()
      ) {
        throw new Error(`El servidor confirmó una identidad o checksum distinto para la foto ${photoId}.`);
      }
    }

    const commitRes = await adapter.commitStagedEstablishment(establishment.id, token);
    if (commitRes.establishment.id !== establishment.id) {
      throw new Error('El servidor confirmó una ficha con un UUID distinto al local.');
    }
    if (!commitRes.establishment.codigo || ['PEND', 'BORR'].includes(commitRes.establishment.codigo)) {
      throw new Error('El commit no devolvió un código definitivo para la ficha.');
    }
    const committedResult = commitRes.establishment.priorizacion ?? authoritativeResult;
    if (inventory.localResult) {
      if (!committedResult || !inventoryPrioritizationResultsMatch(inventory.localResult, committedResult)) {
        throw new Error('La priorización del commit no coincide con la fórmula local v1.');
      }
    }
    await markSynced(
      db,
      establishment.id,
      commitRes.establishment.codigo,
      inventory.localResult ? committedResult : undefined
    );
    return true;
  } catch (err) {
    await markFailed(
      db,
      establishment,
      syncErrorMessage(err, 'Error de red durante la sincronización.'),
      isUnauthorized(err)
    );
    return false;
  }
}

async function syncInventoryEditRecord(
  establishment: LocalEstablishmentRecord,
  token: string,
  db: GeoLocalDatabase,
  adapter: SyncAdapter
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  await db.establishments.update(establishment.id, {
    sync_state: 'syncing',
    sync_error: null,
    updated_at: nowIso,
  });
  await db.syncQueue.update(establishment.id, {
    status: 'syncing',
    last_error: null,
    updated_at: nowIso,
  });

  try {
    const queue = await db.syncQueue.get(establishment.id);
    if (!queue || queue.operation !== 'update') {
      throw new Error('Falta el detalle local de la edición pendiente.');
    }
    if (!adapter.updateInventory || !adapter.uploadInventoryPhoto || !adapter.reorderInventoryPhotos) {
      throw new Error('El adaptador no permite sincronizar la edición de inventario.');
    }

    const inventory = await loadInventoryStagingData(db, establishment);
    const response = await adapter.updateInventory(
      establishment.id,
      inventoryUpdatePayload(establishment),
      token
    );
    if (response.establishment.id !== establishment.id || response.establishment.codigo !== establishment.codigo) {
      throw new Error('El servidor devolvió una ficha distinta o cambió su código definitivo.');
    }

    for (const photoId of queue.photo_upload_ids ?? []) {
      const photo = inventory.photosById.get(photoId);
      if (!photo) throw new Error(`Falta localmente la foto pendiente de subir (${photoId}).`);
      const upload = await adapter.uploadInventoryPhoto(
        establishment.id,
        photoId,
        photo.blob,
        photo.sha256,
        token,
        queue.photo_replacements?.[photoId]
      );
      if (upload.id !== photoId || upload.checksum.toLowerCase() !== photo.sha256.toLowerCase()) {
        throw new Error(`El servidor confirmó una identidad o checksum distinto para la foto ${photoId}.`);
      }
    }

    if (!adapter.deleteInventoryPhoto && (queue.photo_delete_ids?.length ?? 0) > 0) {
      throw new Error('El adaptador no permite eliminar fotos de la ficha.');
    }
    for (const photoId of queue.photo_delete_ids ?? []) {
      try {
        await adapter.deleteInventoryPhoto!(establishment.id, photoId, token);
      } catch (error) {
        // A lost response after a successful DELETE is safe to retry: absence is the target state.
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
      }
    }

    if (!adapter.reorderInventoryPhotos) {
      throw new Error('El adaptador no permite ordenar fotos de la ficha.');
    }
    await adapter.reorderInventoryPhotos(
      establishment.id,
      queue.photo_order_ids ?? inventory.manifest.map((photo) => photo.id),
      token
    );
    await markSynced(db, establishment.id, response.establishment.codigo);
    return true;
  } catch (err) {
    await markFailed(
      db,
      establishment,
      syncErrorMessage(err, 'Error de red durante la sincronización de la edición.'),
      isUnauthorized(err)
    );
    return false;
  }
}

function inventoryUpdatePayload(record: LocalEstablishmentRecord): InventoryUpdatePayload {
  if (
    !record.tipo?.trim() ||
    !record.nombre.trim() ||
    !record.comuna_codigo ||
    !record.gps ||
    !isValidInventoryGps(record.gps)
  ) {
    throw new Error('La edición no contiene los campos y datos GPS requeridos.');
  }
  return {
    tipo: record.tipo,
    nombre: record.nombre,
    comuna_codigo: record.comuna_codigo,
    barrio_codigo: record.barrio_codigo,
    gps: record.gps,
    // The score is edited only from the admin panel; resending it from here could overwrite newer evaluations.
    ruta: record.ruta,
    subruta: record.subruta,
    descripcion: record.descripcion,
    categoria: record.categoria,
    direccion: record.direccion,
    barrio_vereda_texto: record.barrio_vereda_texto,
    contacto_privado: record.contacto_privado,
    ...(record.responsable_nombre !== undefined ? { responsable_nombre: record.responsable_nombre } : {}),
    ...(record.responsable_cargo !== undefined ? { responsable_cargo: record.responsable_cargo } : {}),
    ...(record.responsable_telefono !== undefined ? { responsable_telefono: record.responsable_telefono } : {}),
    ...(record.responsable_correo !== undefined ? { responsable_correo: record.responsable_correo } : {}),
    ...(record.formalidad_estado !== undefined ? { formalidad_estado: record.formalidad_estado } : {}),
    ...(record.rnt_estado !== undefined ? { rnt_estado: record.rnt_estado } : {}),
    rnt: record.rnt,
    operacion: record.operacion,
    ...(record.operacion_detalle !== undefined ? { operacion_detalle: record.operacion_detalle } : {}),
    servicios: record.servicios,
    ...(record.servicios_detalle !== undefined ? { servicios_detalle: record.servicios_detalle } : {}),
    accesibilidad: record.accesibilidad,
    ...(record.accesibilidad_detalle !== undefined ? { accesibilidad_detalle: record.accesibilidad_detalle } : {}),
    seguridad: record.seguridad,
    ...(record.seguridad_detalle !== undefined ? { seguridad_detalle: record.seguridad_detalle } : {}),
    sostenibilidad: record.sostenibilidad,
    ...(record.sostenibilidad_detalle !== undefined ? { sostenibilidad_detalle: record.sostenibilidad_detalle } : {}),
    acuerdos: record.acuerdos,
    ...(record.acuerdos_autorizacion_detalle !== undefined
      ? { acuerdos_autorizacion_detalle: record.acuerdos_autorizacion_detalle }
      : {}),
  };
}

async function markSynced(
  db: GeoLocalDatabase,
  id: string,
  codigo: string,
  authoritativeResult?: InventoryPrioritizationResult,
  authoritativeScores?: InventoryPrioritizationScores,
  authoritativeObservations?: InventoryPrioritizationObservations | null
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', db.establishments, db.syncQueue, async () => {
    await db.establishments.update(id, {
      codigo,
      sync_state: 'synced',
      encuesta_actor: null,
      cierre_autorizaciones: null,
      sync_error: null,
      fecha_sincronizacion: nowIso,
      next_retry_at: null,
      updated_at: nowIso,
      ...(authoritativeScores ? { priorizacion: authoritativeScores } : {}),
      ...(authoritativeResult ? { priorizacion_resultado: authoritativeResult } : {}),
      ...(authoritativeObservations !== undefined
        ? { priorizacion_observaciones: authoritativeObservations }
        : {}),
    });
    await db.syncQueue.update(id, {
      status: 'synced',
      last_error: null,
      updated_at: nowIso,
      photo_upload_ids: [],
      photo_delete_ids: [],
      photo_replacements: {},
      photo_order_ids: [],
    });
  });
}

function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

// Keeps the server's own reason so the exact rejection stays visible on the record.
function syncErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return `${SESSION_EXPIRED_MESSAGE} (rechazo del servidor 401: ${err.message})`;
    return `${err.message}${err.code ? ` (${err.code})` : ''}`;
  }
  return err instanceof Error ? err.message : fallback;
}

async function markFailed(
  db: GeoLocalDatabase,
  est: LocalEstablishmentRecord,
  errorMessage: string,
  retryAfterLogin = false
): Promise<void> {
  // An expired session says nothing about the record: don't back off, retry as soon as the user logs in.
  const attempts = retryAfterLogin ? (est.retry_count ?? 0) : (est.retry_count ?? 0) + 1;
  const nextRetry = retryAfterLogin ? Date.now() : Date.now() + computeBackoffMs(attempts);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', db.establishments, db.syncQueue, async () => {
    await db.establishments.update(est.id, {
      sync_state: 'failed',
      sync_error: errorMessage,
      retry_count: attempts,
      next_retry_at: nextRetry,
      updated_at: nowIso,
    });
    await db.syncQueue.update(est.id, {
      status: 'failed',
      attempts,
      last_error: errorMessage,
      next_retry_at: nextRetry,
      updated_at: nowIso,
    });
  });
}

/** True while a sync run is sending records, so a version reload can wait for it. */
export function isSyncRunning(): boolean {
  return activeSyncPromise !== null;
}

export async function runPendingSyncQueue(
  token: string | null | undefined,
  options: SyncOptions & { forceAll?: boolean } = {}
): Promise<SyncRunSummary> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const db = options.db ?? localDb;
  const exec = async (): Promise<SyncRunSummary> => {
    const candidates = await db.establishments
      .where('sync_state')
      .anyOf(['pending', 'failed', 'syncing'])
      .toArray();

    if (candidates.length === 0) {
      return { attempted: 0, synced: 0, failed: 0, skippedAuth: false };
    }

    if (!token) {
      return { attempted: 0, synced: 0, failed: 0, skippedAuth: true };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { attempted: 0, synced: 0, failed: 0, skippedAuth: false };
    }

    const now = Date.now();
    const due = options.forceAll
      ? candidates
      : candidates.filter((c) => c.sync_state === 'pending' || (c.next_retry_at ?? 0) <= now);

    let synced = 0;
    let failed = 0;
    for (const item of due) {
      const ok = await syncOneRecord(item.id, token, options);
      if (ok) synced += 1;
      else failed += 1;
    }

    return {
      attempted: due.length,
      synced,
      failed,
      skippedAuth: false,
    };
  };

  activeSyncPromise = exec().finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

export async function loadLocalEstablishmentsForMap(
  db: GeoLocalDatabase = localDb
): Promise<PublicEstablishment[]> {
  const rows = await db.establishments.toArray();
  const results: PublicEstablishment[] = [];
  for (const r of rows) {
    // Inventory records are projected by the inventory explorer, which owns gallery URLs.
    // Keep them out of this legacy map path before reading blobs or allocating object URLs.
    if (r.es_inventario || r.sector_codigo) continue;
    if (
      r.estado !== 'activo' ||
      r.sync_state === 'draft' ||
      r.latitud === null ||
      r.longitud === null ||
      !Number.isFinite(r.latitud) ||
      !Number.isFinite(r.longitud) ||
      r.precision_gps === null ||
      r.fecha_captura === null ||
      r.comuna_codigo === null ||
      r.comuna_nombre === null ||
      (r.latitud === 0 && r.longitud === 0)
    ) {
      continue;
    }
    const [foto, mini] = await Promise.all([
      db.fileBlobs.get(`${r.id}:fotografia`),
      db.fileBlobs.get(`${r.id}:miniatura`),
    ]);
    results.push({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      comuna_codigo: r.comuna_codigo,
      comuna_nombre: r.comuna_nombre,
      barrio_codigo: r.barrio_codigo,
      barrio_nombre: r.barrio_nombre,
      latitud: r.latitud,
      longitud: r.longitud,
      precision_gps: r.precision_gps,
      fecha_captura: r.fecha_captura,
      fecha_sincronizacion: r.fecha_sincronizacion,
      estado: r.estado,
      fotografia_url: foto ? URL.createObjectURL(foto.blob) : null,
      miniatura_url: mini
        ? URL.createObjectURL(mini.blob)
        : foto
          ? URL.createObjectURL(foto.blob)
          : null,
      sync_state: r.sync_state,
      is_local_only: r.sync_state !== 'synced',
      sync_error: r.sync_error,
    });
  }
  return results;
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo binario.'));
    reader.readAsArrayBuffer(blob);
  });
}
