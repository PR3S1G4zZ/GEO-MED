import type { PublicEstablishment } from './establishment';
import type {
  InventoryGpsCapture,
  InventoryClassification,
  InventoryPhotoManifestItem,
  InventoryPhotoMetadata,
  InventoryPrioritizationResult,
  InventoryPrioritizationScores,
  InventorySectorCode,
} from './inventory';

export interface LegacyEstablishmentStagingPayload {
  nombre: string;
  responsable: string;
  comuna_codigo: string;
  barrio_codigo: string | null;
  latitud: number;
  longitud: number;
  precision_gps: number;
  fecha_captura: string;
  consentimiento: {
    aceptado: boolean;
    version_terminos: string;
    hash_contenido: string;
    fecha_aceptacion: string;
  };
  expected_files: {
    fotografia_sha256: string;
    miniatura_sha256: string;
    firma_sha256: string;
  };
}

/** New ficha payload: legacy signature/consent/file slots are intentionally absent. */
export interface InventoryStagingPayload {
  tipo: string;
  nombre: string;
  comuna_codigo: string;
  barrio_codigo?: string | null;
  gps: InventoryGpsCapture;
  /** Duplicated from gps.fecha_captura for the existing public projection. */
  fecha_captura: string;
  sector_codigo: InventorySectorCode;
  priorizacion: InventoryPrioritizationScores;
  version_formula: 'v1';
  fotografias: InventoryPhotoManifestItem[];
  ruta?: string;
  subruta?: string;
  descripcion?: string;
  categoria?: string;
  direccion?: string;
  barrio_vereda_texto?: string;
  contacto_privado?: string;
  rnt?: string;
  operacion?: string;
  servicios?: string;
  accesibilidad?: string;
  seguridad?: string;
  sostenibilidad?: string;
  acuerdos?: string;
}

export type EstablishmentOrInventoryStagingPayload =
  | LegacyEstablishmentStagingPayload
  | InventoryStagingPayload;

export interface EstablishmentStagingResponse {
  already_synced: boolean;
  codigo?: string;
  missing_files?: string[];
  /** UUIDs of every gallery photo that still needs the nested upload, including the cover. */
  missing_photos?: string[];
  priorizacion_resultado?: InventoryPrioritizationResult;
}

export interface StagedPhotoUploadResponse {
  tipo: string;
  id: string;
  mime_type: string;
  tamano: number;
  checksum: string;
}

/** Mutable inventory fields supported by the authenticated PATCH endpoint. */
export interface InventoryUpdatePayload {
  tipo?: string | null;
  nombre?: string | null;
  comuna_codigo?: string | null;
  barrio_codigo?: string | null;
  gps?: InventoryGpsCapture;
  priorizacion?: InventoryPrioritizationScores;
  version_formula?: 'v1';
  ruta?: string | null;
  subruta?: string | null;
  descripcion?: string | null;
  categoria?: string | null;
  direccion?: string | null;
  barrio_vereda_texto?: string | null;
  contacto_privado?: string | null;
  rnt?: string | null;
  operacion?: string | null;
  servicios?: string | null;
  accesibilidad?: string | null;
  seguridad?: string | null;
  sostenibilidad?: string | null;
  acuerdos?: string | null;
}

export interface InventoryMutationResponse {
  establishment: {
    id: string;
    codigo: string;
    priorizacion?: InventoryPrioritizationResult;
  };
}

export interface InventoryPhotoUploadResponse {
  id: string;
  checksum: string;
  mime_type?: string;
  tamano?: number;
  orden?: number;
}

export interface InventoryPrivateFicha {
  ruta?: string;
  subruta?: string;
  tipo: string;
  descripcion?: string;
  categoria?: string;
  direccion?: string;
  barrio_vereda_texto?: string;
  contacto_privado?: string;
  rnt?: string;
  operacion?: string;
  servicios?: string;
  accesibilidad?: string;
  seguridad?: string;
  sostenibilidad?: string;
  acuerdos?: string;
}

export interface InventoryPrioritizationHistory extends InventoryPrioritizationScores {
  id?: string;
  establecimiento_id?: string;
  version_formula: string;
  puntaje_total: number;
  clasificacion: InventoryClassification;
  usuario_id?: string | null;
  creado_en: string;
}

export interface InventoryPrivatePhoto extends InventoryPhotoMetadata {
  download_url?: string;
  creado_por?: string | null;
}

/** Authenticated detail response. Private ficha/photo fields never enter public list APIs. */
export interface InventoryPrivateEstablishment {
  id: string;
  codigo: string;
  nombre: string;
  comuna_codigo: string;
  comuna_nombre: string;
  barrio_codigo: string | null;
  barrio_nombre: string | null;
  latitud: number;
  longitud: number;
  precision_gps: number;
  fecha_captura: string;
  fecha_sincronizacion?: string;
  estado?: string;
  fotografia_url?: string | null;
  miniatura_url?: string | null;
  creado_por?: string | null;
  creado_por_nombre?: string;
  sector_codigo: InventorySectorCode;
  ruta?: string;
  subruta?: string;
  gps: InventoryGpsCapture | null;
  ficha: InventoryPrivateFicha | null;
  priorizaciones: InventoryPrioritizationHistory[];
  fotografias: InventoryPrivatePhoto[];
}

export interface InventoryPrivateDetailResponse {
  establishment: InventoryPrivateEstablishment;
}

export interface CommitStagedEstablishmentResponse {
  establishment: PublicEstablishment & {
    fotografias?: InventoryPhotoMetadata[];
    priorizacion?: InventoryPrioritizationResult;
  };
  idempotent: boolean;
}
