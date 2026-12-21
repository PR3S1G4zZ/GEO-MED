import type { InventoryPrioritizationHistory } from './sync';

export type SyncState = 'draft' | 'pending' | 'syncing' | 'synced' | 'failed';

export type EstablishmentEstado = 'activo' | 'inactivo';

export type UserRole = 'recolector' | 'administrador';

export interface UserProfile {
  id: string;
  email: string;
  nombre: string;
  rol: UserRole;
}

export interface PublicEstablishment {
  id: string;
  codigo: string; // "1001".."9999" or "PEND" when local-only
  nombre: string;
  comuna_codigo: string;
  comuna_nombre: string;
  barrio_codigo: string | null;
  barrio_nombre: string | null;
  latitud: number;
  longitud: number;
  precision_gps: number;
  fecha_captura: string;
  fecha_sincronizacion?: string | null;
  estado: EstablishmentEstado;
  fotografia_url: string | null;
  miniatura_url: string | null;
  /** Inventory classification and operational routing from the public safe projection. */
  sector_codigo?: string;
  tipo?: string;
  ruta?: string;
  subruta?: string;
  sync_state: SyncState;
  is_local_only?: boolean;
  sync_error?: string | null;
}

export interface ConsentRecord {
  id?: string;
  nombre_firmante: string;
  aceptado: boolean;
  version_terminos: string;
  hash_contenido: string;
  fecha_aceptacion: string;
}

export interface AdminEstablishment extends PublicEstablishment {
  responsable: string;
  consentimiento?: ConsentRecord | null;
  firma_url: string | null;
  priorizaciones?: InventoryPrioritizationHistory[] | null;
  arcgis_object_id?: number | null;
  arcgis_global_id?: string | null;
  actualizado_en: string;
}

export interface AuditEntry {
  id: string;
  establecimiento_id: string;
  usuario_id?: string | null;
  usuario_nombre?: string;
  accion: string;
  detalle_anterior?: Record<string, unknown> | null;
  detalle_nuevo?: Record<string, unknown> | null;
  creado_en: string;
}

export interface SyncJob {
  id: string;
  establecimiento_id: string;
  establecimiento_codigo?: string;
  establecimiento_nombre?: string;
  destino: string;
  estado: 'pendiente' | 'procesando' | 'completado' | 'fallido';
  intentos: number;
  ultimo_error?: string | null;
  proximo_reintento?: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface AdminMetrics {
  total_activos: number;
  total_inactivos: number;
  recientes_7_dias: number;
  pendientes_arcgis: number;
  errores_sync: number;
  por_territorio: Array<{
    comuna_codigo: string;
    comuna_nombre: string;
    cantidad: number;
  }>;
}
