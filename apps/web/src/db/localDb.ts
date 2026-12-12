import Dexie, { type Table } from 'dexie';
import type { ConsentRecord, SyncState } from '../types/establishment';

export interface LocalEstablishmentRecord {
  id: string;
  codigo: string; // 'PEND' while unsynced, '1001'..'9999' once synced
  nombre: string;
  responsable: string;
  comuna_codigo: string;
  comuna_nombre: string;
  barrio_codigo: string | null;
  barrio_nombre: string | null;
  latitud: number;
  longitud: number;
  precision_gps: number;
  fecha_captura: string;
  fecha_sincronizacion: string | null;
  estado: 'activo' | 'inactivo';
  sync_state: SyncState;
  consentimiento: ConsentRecord;
  sync_error: string | null;
  retry_count: number;
  next_retry_at: number | null;
  created_at: string;
  updated_at: string;
}

export interface LocalFileBlobRecord {
  key: string; // `${establecimiento_id}:${tipo}`
  establecimiento_id: string;
  tipo: 'fotografia' | 'miniatura' | 'firma';
  blob: Blob;
  sha256: string;
  mime_type: string;
  size: number;
}

export interface LocalSyncQueueRecord {
  id: string;
  establecimiento_id: string;
  status: Exclude<SyncState, 'draft'>;
  attempts: number;
  last_error: string | null;
  next_retry_at: number;
  created_at: string;
  updated_at: string;
}

export class GeoLocalDatabase extends Dexie {
  establishments!: Table<LocalEstablishmentRecord, string>;
  fileBlobs!: Table<LocalFileBlobRecord, string>;
  syncQueue!: Table<LocalSyncQueueRecord, string>;

  constructor(name = 'geo_establecimientos_medellin_db') {
    super(name);
    this.version(1).stores({
      establishments: 'id, codigo, sync_state, comuna_codigo, updated_at',
      fileBlobs: 'key, establecimiento_id, tipo',
      syncQueue: 'id, establecimiento_id, status, next_retry_at',
    });
  }
}

export const localDb = new GeoLocalDatabase();

export async function requestPersistentStorageInfo(): Promise<{
  supported: boolean;
  persisted: boolean;
  usageMB: number | null;
  quotaMB: number | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false, usageMB: null, quotaMB: null };
  }

  let persisted = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = false;
  }

  let usageMB: number | null = null;
  let quotaMB: number | null = null;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usageMB = Number((est.usage / (1024 * 1024)).toFixed(2));
      if (typeof est.quota === 'number') quotaMB = Number((est.quota / (1024 * 1024)).toFixed(0));
    }
  } catch {
    // ignore estimate errors
  }

  return { supported: true, persisted, usageMB, quotaMB };
}
