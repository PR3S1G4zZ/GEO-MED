import Dexie, { type Table } from 'dexie';
import type { ConsentRecord, SyncState, UserRole } from '../types/establishment';
import type {
  InventoryAccesibilidadDetalle,
  InventoryAcuerdosAutorizacionDetalle,
  InventoryActorSurvey,
  InventoryClosingAuthorization,
  InventoryFormalidadEstado,
  InventoryGpsCapture,
  InventoryOperacionDetalle,
  InventoryPrioritizationDraftScores,
  InventoryPrioritizationObservations,
  InventoryPrioritizationResult,
  InventoryRntEstado,
  InventorySectorCode,
  InventorySeguridadDetalle,
  InventoryServiciosDetalle,
  InventorySostenibilidadDetalle,
} from '../types/inventory';

export interface LocalEstablishmentRecord {
  id: string;
  codigo: string; // 'PEND' while unsynced; server-assigned legacy or sector-prefixed code once synced
  nombre: string;
  responsable: string | null;
  comuna_codigo: string | null;
  comuna_nombre: string | null;
  barrio_codigo: string | null;
  barrio_nombre: string | null;
  latitud: number | null;
  longitud: number | null;
  precision_gps: number | null;
  fecha_captura: string | null;
  fecha_sincronizacion: string | null;
  estado: 'activo' | 'inactivo';
  sync_state: SyncState;
  consentimiento: ConsentRecord | null;
  sync_error: string | null;
  retry_count: number;
  next_retry_at: number | null;
  created_at: string;
  updated_at: string;
  /** Marks inventory records & drafts before a route/sector is selected. */
  es_inventario?: boolean;
  sector_codigo?: InventorySectorCode | null;
  priorizacion?: InventoryPrioritizationDraftScores | null;
  priorizacion_observaciones?: InventoryPrioritizationObservations | null;
  version_formula?: 'v1' | null;
  priorizacion_resultado?: InventoryPrioritizationResult | null;
  tipo?: string | null;
  gps?: InventoryGpsCapture | null;
  ruta?: string | null;
  subruta?: string | null;
  descripcion?: string | null;
  categoria?: string | null;
  direccion?: string | null;
  barrio_vereda_texto?: string | null;
  contacto_privado?: string | null;
  responsable_nombre?: string | null;
  responsable_cargo?: string | null;
  responsable_telefono?: string | null;
  responsable_correo?: string | null;
  formalidad_estado?: InventoryFormalidadEstado | null;
  rnt_estado?: InventoryRntEstado | null;
  rnt?: string | null;
  operacion?: string | null;
  operacion_detalle?: InventoryOperacionDetalle | null;
  servicios?: string | null;
  servicios_detalle?: InventoryServiciosDetalle | null;
  accesibilidad?: string | null;
  accesibilidad_detalle?: InventoryAccesibilidadDetalle | null;
  seguridad?: string | null;
  seguridad_detalle?: InventorySeguridadDetalle | null;
  sostenibilidad?: string | null;
  sostenibilidad_detalle?: InventorySostenibilidadDetalle | null;
  acuerdos?: string | null;
  /** Pending synthetic survey; removed from the device after acknowledged synchronization. */
  encuesta_actor?: InventoryActorSurvey | null;
  /** Private signature buffered only until the new capture is acknowledged by the server. */
  cierre_autorizaciones?: InventoryClosingAuthorization | null;
  acuerdos_autorizacion_detalle?: InventoryAcuerdosAutorizacionDetalle | null;
  /** Local-only capture owner. Never included in API staging payloads. */
  capturado_por_id?: string;
  capturado_por_nombre?: string;
  /** Local-only last editor, used to bind offline retries to the editing session. */
  ultimo_editor_por_id?: string;
  ultimo_editor_por_nombre?: string;
  ultimo_editor_por_rol?: UserRole;
}

export interface LocalFileBlobRecord {
  key: string; // `${establecimiento_id}:${tipo}` or a stable gallery photo slot
  establecimiento_id: string;
  tipo: 'fotografia' | 'miniatura' | 'firma' | 'fotografia_galeria';
  /** Stable client-generated UUID used to reconcile/retry each gallery upload. */
  foto_id?: string;
  /** Gallery order is 1-based; the first photo is the cover. */
  orden?: number;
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
  /** `create` keeps the staged UUID; `update` calls the inventory edit API. */
  operation?: 'create' | 'update';
  photo_upload_ids?: string[];
  photo_delete_ids?: string[];
  photo_replacements?: Record<string, string>;
  photo_order_ids?: string[];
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
    // Additive migration: preserve existing establishment/file/queue rows and add indexes
    // used to find inventory records and stable gallery photo slots.
    this.version(2).stores({
      establishments: 'id, codigo, sync_state, comuna_codigo, updated_at, sector_codigo',
      fileBlobs:
        'key, establecimiento_id, tipo, foto_id, [establecimiento_id+orden], [establecimiento_id+tipo]',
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
