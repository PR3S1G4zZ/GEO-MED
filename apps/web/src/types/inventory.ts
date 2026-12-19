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

export interface InventoryRouteOption {
  value: InventorySectorCode;
  label: string;
  sector_codigo: InventorySectorCode;
  ruta: string;
  subruta: string;
}

export const INVENTORY_ROUTE_OPTIONS: readonly InventoryRouteOption[] = [
  {
    value: 'DEP',
    label: 'Ruta Deporte',
    sector_codigo: 'DEP',
    ruta: 'Ruta Deporte',
    subruta: 'Deporte',
  },
  {
    value: 'SEC-CUL',
    label: 'Santa Elena · Cultura',
    sector_codigo: 'SEC-CUL',
    ruta: 'Santa Elena',
    subruta: 'Cultura',
  },
  {
    value: 'SEC-SOC',
    label: 'Santa Elena · Social',
    sector_codigo: 'SEC-SOC',
    ruta: 'Santa Elena',
    subruta: 'Social',
  },
  {
    value: 'SEC-DEP',
    label: 'Santa Elena · Deporte',
    sector_codigo: 'SEC-DEP',
    ruta: 'Santa Elena',
    subruta: 'Deporte',
  },
] as const;

export const INVENTORY_RECORD_TYPES = [
  'Atractivo',
  'Operador',
  'Prestador',
  'Escenario',
  'Servicio complementario',
  'Infraestructura de apoyo',
] as const;
export type InventoryRecordType = (typeof INVENTORY_RECORD_TYPES)[number];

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

export type InventoryPrioritizationObservations = Partial<
  Record<InventoryPrioritizationCriterion, string | null>
>;

export type InventoryClassification = 'incluida' | 'complementaria' | 'solo_inventario';

export interface InventoryPrioritizationResult {
  version_formula: string;
  puntaje_total: number;
  clasificacion: InventoryClassification;
}

export type InventoryFormalidadEstado =
  | 'formalizado'
  | 'en_proceso'
  | 'informal'
  | 'organizacion_comunitaria'
  | 'no_aplica'
  | 'por_verificar';

export type InventoryRntEstado =
  | 'tiene_rnt'
  | 'otra_habilitacion'
  | 'no_aplica'
  | 'por_verificar';

export type InventoryModalidadAtencion = 'horario_fijo' | 'solo_con_cita' | 'por_confirmar';

export type InventoryDiaSemana =
  | 'lunes'
  | 'martes'
  | 'miercoles'
  | 'jueves'
  | 'viernes'
  | 'sabado'
  | 'domingo';

export type InventoryReservaPrevia = 'si' | 'no' | 'por_confirmar';

export type InventoryTarifaTipo = 'gratuito' | 'con_costo' | 'segun_actividad' | 'por_confirmar' | 'no_aplica';

export interface InventoryTurnoHorario {
  inicio: string;
  fin: string;
}

export interface InventoryDiaHorario {
  dia: InventoryDiaSemana;
  activo: boolean;
  turnos?: InventoryTurnoHorario[];
}

export interface InventoryOperacionDetalle {
  modalidad_atencion: InventoryModalidadAtencion;
  dias?: InventoryDiaHorario[];
  reserva_previa?: InventoryReservaPrevia;
  reserva_canal?: string;
  disponibilidad_cita?: string;
  capacidad?: string;
  tarifa_tipo?: InventoryTarifaTipo;
  tarifa_detalle?: string;
  duracion_recorrido?: string;
  observaciones?: string;
}

export type InventoryServicioEstado = 'ofrece' | 'no_ofrece' | 'sin_verificar';

export interface InventoryServiciosDetalle {
  alimentacion: InventoryServicioEstado;
  banos: InventoryServicioEstado;
  parqueadero: InventoryServicioEstado;
  guianza: InventoryServicioEstado;
  transporte: InventoryServicioEstado;
  otros: InventoryServicioEstado;
  otros_detalle?: string;
}

export type InventoryAccesibilidadBaseEstado = 'si' | 'no' | 'parcial' | 'por_verificar';

export type InventoryAccesibilidadIdiomaEstado =
  | InventoryAccesibilidadBaseEstado
  | 'bajo_reserva';

export interface InventoryAccesibilidadItem<
  TState extends string = InventoryAccesibilidadIdiomaEstado,
> {
  estado: TState;
  observacion?: string;
}

export interface InventoryAccesibilidadDetalle {
  movilidad_reducida: InventoryAccesibilidadItem<InventoryAccesibilidadBaseEstado>;
  senalizacion: InventoryAccesibilidadItem<InventoryAccesibilidadBaseEstado>;
  material_ingles: InventoryAccesibilidadItem<InventoryAccesibilidadBaseEstado>;
  atencion_oral_ingles: InventoryAccesibilidadItem<InventoryAccesibilidadIdiomaEstado>;
  guianza_ingles: InventoryAccesibilidadItem<InventoryAccesibilidadIdiomaEstado>;
}

export interface InventorySeguridadDetalle {
  medidas_seguridad?: string;
}

export type InventoryRestriccionesEstado = 'aplica' | 'no_aplica' | 'por_verificar';

export interface InventorySostenibilidadDetalle {
  manejo_ambiental_residuos?: string;
  restricciones_aplica?: InventoryRestriccionesEstado;
  restricciones_detalle?: string;
}

export type InventoryDisposicionParticipar = 'si' | 'no' | 'por_confirmar';

export type InventoryAutorizacionEstado =
  | 'aceptada'
  | 'pendiente'
  | 'no_autorizada'
  | 'no_aplica';

export interface InventoryAutorizacionDetalle {
  estado: InventoryAutorizacionEstado;
  alcance?: string;
  version?: string;
  fecha?: string;
  evidencia_ref?: string;
}

export interface InventoryAcuerdosAutorizacionDetalle {
  disposicion_participar: InventoryDisposicionParticipar;
  acuerdos_notas?: string;
  autorizacion_datos: InventoryAutorizacionDetalle;
  autorizacion_imagen: InventoryAutorizacionDetalle;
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
  /** New A+C captures provide scores; historical requests and edits may omit them. */
  priorizacion?: InventoryPrioritizationScores;
  priorizacion_observaciones?: InventoryPrioritizationObservations | null;
  fotografias: InventoryPhotoInput[];
  version_formula?: typeof INVENTORY_FORMULA_VERSION;
}

export interface InventoryAssessmentDraft {
  sector_codigo?: InventorySectorCode;
  priorizacion?: InventoryPrioritizationDraftScores;
  priorizacion_observaciones?: InventoryPrioritizationObservations | null;
  fotografias?: InventoryPhotoInput[];
  version_formula?: typeof INVENTORY_FORMULA_VERSION;
}

export interface InventoryRecordTextFields {
  /** Localized kind chosen by the field worker; structured catalog with historical edit compatibility. */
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
  acuerdos_autorizacion_detalle?: InventoryAcuerdosAutorizacionDetalle | null;
}

export const ACTOR_DOCUMENT_TYPES = [
  ['CC', 'Cédula de ciudadanía'],
  ['CE', 'Cédula de extranjería'],
  ['PA', 'Pasaporte'],
  ['TI', 'Tarjeta de identidad'],
  ['PPT', 'Permiso por Protección Temporal'],
  ['OTRO', 'Otro documento'],
] as const;

export type ActorDocumentType = (typeof ACTOR_DOCUMENT_TYPES)[number][0];

export interface InventoryActorSurvey {
  tipo_actor: string;
  tipo_documento: ActorDocumentType;
  numero_documento: string;
  nombre: string;
  respuestas: number[];
  valoracion_global: number;
  recomendacion: number;
  mejor_parte?: string;
  mejoraria?: string;
  sugerencias?: string;
  autoriza_datos: boolean;
  autoriza_imagen: boolean;
  firma_data_url: string;
}

export interface InventoryClosingAuthorization {
  autoriza_datos: boolean;
  autoriza_imagen: boolean;
  firma_data_url: string;
  version_terminos: string;
}

export interface InventoryClosingPolicy {
  habilitado: boolean;
  modo?: 'prueba' | 'oficial';
  version_terminos?: string;
  texto?: string;
}

/** Complete inventory form output accepted by local persistence and the inventory staging adapter. */
export interface InventoryCaptureSubmission extends InventoryRecordTextFields, InventoryAssessmentInput {
  encuesta_actor?: InventoryActorSurvey;
  cierre_autorizaciones?: InventoryClosingAuthorization;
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
  encuesta_actor?: InventoryActorSurvey | null;
  es_inventario?: boolean;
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
  acuerdos_autorizacion_detalle?: InventoryAcuerdosAutorizacionDetalle | null;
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
  es_inventario?: boolean;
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
  fotografias: InventoryExplorerPhoto[];
}
