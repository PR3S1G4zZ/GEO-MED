import {
  localDb,
  type GeoLocalDatabase,
  type LocalEstablishmentRecord,
  type LocalFileBlobRecord,
} from '../db/localDb';
import { sha256Hex } from '../data/consentTerms';
import { apiClient, ApiError } from './apiClient';
import type { CharacterizationSubmission } from '../components/form/CharacterizationFormDialog';
import type { PublicEstablishment } from '../types/establishment';

export interface SyncAdapter {
  upsertStaging: typeof apiClient.upsertStaging;
  uploadStagedFile: typeof apiClient.uploadStagedFile;
  commitStagedEstablishment: typeof apiClient.commitStagedEstablishment;
}

const defaultAdapter: SyncAdapter = {
  upsertStaging: apiClient.upsertStaging,
  uploadStagedFile: apiClient.uploadStagedFile,
  commitStagedEstablishment: apiClient.commitStagedEstablishment,
};

let activeSyncPromise: Promise<SyncRunSummary> | null = null;

export interface SyncRunSummary {
  attempted: number;
  synced: number;
  failed: number;
  skippedAuth: boolean;
}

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
    }
  });

  return record;
}

export async function saveLocalDraft(
  draft: Partial<CharacterizationSubmission> & { id: string; nombre: string },
  db: GeoLocalDatabase = localDb
): Promise<LocalEstablishmentRecord> {
  const now = new Date().toISOString();
  const record: LocalEstablishmentRecord = {
    id: draft.id,
    codigo: 'BORR',
    nombre: draft.nombre,
    responsable: draft.responsable ?? '',
    comuna_codigo: draft.comuna_codigo ?? '10',
    comuna_nombre: draft.comuna_nombre ?? 'La Candelaria',
    barrio_codigo: draft.barrio_codigo ?? null,
    barrio_nombre: draft.barrio_nombre ?? null,
    latitud: draft.latitud ?? 6.2442,
    longitud: draft.longitud ?? -75.5812,
    precision_gps: draft.precision_gps ?? 0,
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
    created_at: now,
    updated_at: now,
  };
  await db.establishments.put(record);
  return record;
}

export function computeBackoffMs(attempts: number): number {
  return Math.min(300_000, 3000 * Math.pow(2, Math.max(0, attempts)));
}

export async function syncOneRecord(
  establecimientoId: string,
  token: string,
  options: { db?: GeoLocalDatabase; adapter?: SyncAdapter } = {}
): Promise<boolean> {
  const db = options.db ?? localDb;
  const adapter = options.adapter ?? defaultAdapter;

  const est = await db.establishments.get(establecimientoId);
  if (!est || est.sync_state === 'draft' || est.sync_state === 'synced') {
    return true;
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
    const stagingRes = await adapter.upsertStaging(
      est.id,
      {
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
      },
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
        await adapter.uploadStagedFile(est.id, tipo, item.blob, item.sha256, token);
      }
    }

    const commitRes = await adapter.commitStagedEstablishment(est.id, token);
    await markSynced(db, est.id, commitRes.establishment.codigo);
    return true;
  } catch (err) {
    const message =
      err instanceof ApiError
        ? `${err.message}${err.code ? ` (${err.code})` : ''}`
        : err instanceof Error
          ? err.message
          : 'Error de red durante la sincronización.';
    await markFailed(db, est, message);
    return false;
  }
}

async function markSynced(db: GeoLocalDatabase, id: string, codigo: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', db.establishments, db.syncQueue, async () => {
    await db.establishments.update(id, {
      codigo,
      sync_state: 'synced',
      sync_error: null,
      fecha_sincronizacion: nowIso,
      next_retry_at: null,
      updated_at: nowIso,
    });
    await db.syncQueue.update(id, {
      status: 'synced',
      last_error: null,
      updated_at: nowIso,
    });
  });
}

async function markFailed(
  db: GeoLocalDatabase,
  est: LocalEstablishmentRecord,
  errorMessage: string
): Promise<void> {
  const attempts = (est.retry_count ?? 0) + 1;
  const nextRetry = Date.now() + computeBackoffMs(attempts);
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

export async function runPendingSyncQueue(
  token: string | null | undefined,
  options: { forceAll?: boolean; db?: GeoLocalDatabase; adapter?: SyncAdapter } = {}
): Promise<SyncRunSummary> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const db = options.db ?? localDb;
  const exec = async (): Promise<SyncRunSummary> => {
    const candidates = await db.establishments
      .where('sync_state')
      .anyOf(['pending', 'failed'])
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
    if (r.estado !== 'activo') continue;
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
      miniatura_url: mini ? URL.createObjectURL(mini.blob) : null,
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
