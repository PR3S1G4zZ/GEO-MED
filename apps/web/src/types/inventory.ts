import type { UserRole } from './establishment';

export const INVENTORY_FORMULA_VERSION = 'v1' as const;

export const INVENTORY_SECTOR_CODES = ['DEP', 'SEC-CUL', 'SEC-SOC', 'SEC-DEP'] as const;
export type InventorySectorCode = (typeof INVENTORY_SECTOR_CODES)[number];

export const INVENTORY_SECTOR_LABELS: Record<InventorySectorCode, string> = {
  DEP: 'Deporte',
  'SEC-CUL': 'Santa Elena · Cultura',
  'SEC-SOC': 'Santa Elena · Social',
  'SEC-DEP': 'Santa Elena · Deporte',
};

export const INVENTORY_PRIORITIZATION_WEIGHTS = {
  pertinencia: 20,
  accesibilidad: 15,
  sostenibilidad: 15,
  calidad_seguridad: 15,
  logistica: 15,
  articulacion: 10,
  promocion: 10,
} as const;

export type InventoryPrioritizationCriterion = keyof typeof INVENTORY_PRIORITIZATION_WEIGHTS;

export interface InventoryPrioritizationScores {
  pertinencia: number;
  accesibilidad: number;
  sostenibilidad: number;
  calidad_seguridad: number;
  logistica: number;
  articulacion: number;
  promocion: number;
}

export type InventoryPrioritizationDraftScores = Partial<InventoryPrioritizationScores>;

export type InventoryClassification = 'incluida' | 'complementaria' | 'solo_inventario';

export interface InventoryPrioritizationResult {
  version_formula: string;
  puntaje_total: number;
  clasificacion: InventoryClassification;
}

export interface InventoryGpsCapture {
  latitud: number;
  longitud: number;
  precision_gps: number;
  metodo: 'web_geolocation';
  fecha_captura: string;
}

/** A photo selected in the field UI. Its ID must remain stable across local retries. */
export interface InventoryPhotoInput {
  id: string;
  orden: number;
  blob: Blob;
}

/** Metadata sent in the staging manifest; the file bytes travel through the upload endpoint. */
export interface InventoryPhotoManifestItem {
  id: string;
  orden: number;
  sha256: string;
  mime_type: string;
  size: number;
}

/** Private photo metadata returned after commit. The image bytes stay behind the admin endpoint. */
export interface InventoryPhotoMetadata {
  id: string;
  establecimiento_id: string;
  orden: number;
  mime_type: string;
  size: number;
  sha256: string;
  es_privado: boolean;
  fecha_creacion: string;
}

export interface InventoryAssessmentInput {
  sector_codigo: InventorySectorCode;
  priorizacion: InventoryPrioritizationScores;
  fotografias: InventoryPhotoInput[];
  version_formula?: typeof INVENTORY_FORMULA_VERSION;
}

export interface InventoryAssessmentDraft {
  sector_codigo?: InventorySectorCode;
  priorizacion?: InventoryPrioritizationDraftScores;
  fotografias?: InventoryPhotoInput[];
  version_formula?: typeof INVENTORY_FORMULA_VERSION;
}

export interface InventoryRecordTextFields {
  /** Localized kind chosen by the field worker; free text until an official catalog exists. */
  tipo: string;
  nombre: string;
  comuna_codigo: string;
  barrio_codigo?: string | null;
  /** Display-only labels used by the local explorer; the server validates official codes. */
  comuna_nombre?: string | null;
  barrio_nombre?: string | null;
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

/** Complete inventory form output accepted by local persistence and the inventory staging adapter. */
export interface InventoryCaptureSubmission extends InventoryRecordTextFields, InventoryAssessmentInput {
  id: string;
  gps: InventoryGpsCapture;
  /** Local-only capture owner; omitted from every API payload. */
  capturado_por_id: string;
  capturado_por_nombre: string;
}

export interface InventoryEditorIdentity {
  id: string;
  nombre: string;
  rol: UserRole;
}

/** A complete desired photo list for an edit. New/replacement blobs upload by stable UUID. */
export interface InventoryEditPhotoInput extends InventoryPhotoInput {
  isNew?: boolean;
  replaces_photo_id?: string;
}

/** Local edit request; capture owner remains immutable and editor is stored only on-device. */
export interface InventoryEditSubmission extends Omit<InventoryCaptureSubmission, 'fotografias'> {
  codigo: string;
  fotografias: InventoryEditPhotoInput[];
  fotografias_eliminadas: string[];
  editor: InventoryEditorIdentity;
}

/** Partial offline draft. Missing GPS remains absent and never becomes a fabricated map point. */
export interface InventoryCaptureDraft extends InventoryAssessmentDraft {
  capturado_por_id: string;
  capturado_por_nombre: string;
  id?: string;
  tipo?: string | null;
  nombre?: string;
  comuna_codigo?: string | null;
  barrio_codigo?: string | null;
  comuna_nombre?: string | null;
  barrio_nombre?: string | null;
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
  gps?: InventoryGpsCapture | null;
}

/** Local-only, privacy-safe projection for field inventory lists and detail drawers. */
export interface InventoryExplorerPhoto extends InventoryPhotoManifestItem {
  blob: Blob;
}

export interface InventoryExplorerRecord {
  id: string;
  codigo: string;
  sync_state: 'draft' | 'pending' | 'syncing' | 'synced' | 'failed';
  sector_codigo: InventorySectorCode;
  tipo: string | null;
  nombre: string;
  ruta: string | null;
  subruta: string | null;
  categoria: string | null;
  direccion: string | null;
  descripcion: string | null;
  comuna_codigo: string | null;
  comuna_nombre: string | null;
  barrio_codigo: string | null;
  barrio_nombre: string | null;
  barrio_vereda_texto: string | null;
  gps: InventoryGpsCapture | null;
  fecha_captura: string | null;
  priorizacion: InventoryPrioritizationDraftScores | null;
  priorizacion_resultado: InventoryPrioritizationResult | null;
  fotografias: InventoryExplorerPhoto[];
}
