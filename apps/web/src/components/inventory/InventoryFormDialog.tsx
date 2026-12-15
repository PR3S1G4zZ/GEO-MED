import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ImagePlus,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';
import { CURRENT_CONSENT_TERMS } from '../../data/consentTerms';
import { processEstablishmentPhoto } from '../../utils/imageProcessing';
import {
  calculateInventoryPrioritization,
  computeCriterionSubtotal,
} from '../../utils/inventoryPrioritization';
import type { SyncState } from '../../types/establishment';
import {
  INVENTORY_FORMULA_VERSION,
  INVENTORY_PRIORITIZATION_WEIGHTS,
  INVENTORY_RECORD_TYPES,
  INVENTORY_ROUTE_OPTIONS,
  INVENTORY_SECTOR_CODES,
  type InventoryAccesibilidadBaseEstado,
  type InventoryAccesibilidadDetalle,
  type InventoryAccesibilidadIdiomaEstado,
  type InventoryAcuerdosAutorizacionDetalle,
  type InventoryAutorizacionDetalle,
  type InventoryAutorizacionEstado,
  type InventoryCaptureDraft,
  type InventoryCaptureSubmission,
  type InventoryDiaHorario,
  type InventoryDiaSemana,
  type InventoryDisposicionParticipar,
  type InventoryEditPhotoInput,
  type InventoryEditSubmission,
  type InventoryFormalidadEstado,
  type InventoryModalidadAtencion,
  type InventoryOperacionDetalle,
  type InventoryPhotoInput,
  type InventoryPrioritizationCriterion,
  type InventoryPrioritizationObservations,
  type InventoryPrioritizationScores,
  type InventoryReservaPrevia,
  type InventoryRestriccionesEstado,
  type InventoryRntEstado,
  type InventorySectorCode,
  type InventorySeguridadDetalle,
  type InventoryServicioEstado,
  type InventoryServiciosDetalle,
  type InventorySostenibilidadDetalle,
  type InventoryTarifaTipo,
  type InventoryTurnoHorario,
} from '../../types/inventory';

export interface InventoryFormDialogProps {
  open: boolean;
  isOnline: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitRecord: (record: InventoryCaptureSubmission) => Promise<void>;
  onSaveDraft?: (draft: InventoryCaptureDraft & { id: string; nombre: string }) => Promise<void>;
  initialDraft?: InventoryResumableDraft | null;
  initialRecord?: InventoryEditableRecord | null;
  onUpdateRecord?: (record: InventoryEditSubmission) => Promise<void>;
  onRequestLogin?: () => void;
  externalModalOpen?: boolean;
}

export interface InventoryEditablePhoto extends InventoryEditPhotoInput {
  thumbnailDataUrl?: string;
}

/** Private edit response mapped by the parent after owner/admin GET and authenticated photo download. */
export interface InventoryEditableRecord extends Omit<InventoryEditSubmission, 'fotografias'> {
  fotografias: InventoryEditablePhoto[];
  creado_por_nombre?: string | null;
  fecha_captura?: string | null;
  updated_at?: string | null;
  sync_state?: SyncState;
}

/** Local-only draft passed back in to resume capture; photos remain device blobs. */
export interface InventoryResumableDraft extends Omit<InventoryCaptureDraft, 'fotografias'> {
  id: string;
  nombre: string;
  fotografias?: Array<InventoryPhotoInput & { thumbnailDataUrl?: string }>;
  creado_por_nombre?: string | null;
  fecha_captura?: string | null;
  updated_at?: string | null;
  sync_state?: SyncState;
}

interface PhotoPreview extends InventoryEditPhotoInput {
  thumbnailDataUrl: string;
}

type PrioritizationDraft = Record<InventoryPrioritizationCriterion, string>;
type ObservationDraft = Record<InventoryPrioritizationCriterion, string>;

interface GeneralFormValues {
  sector_codigo: InventorySectorCode | '';
  ruta: string;
  subruta: string;
  tipo: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  direccion: string;
  comuna_codigo: string;
  barrio_codigo: string;
  barrio_vereda_texto: string;
  contacto_privado: string;
  responsable_nombre: string;
  responsable_cargo: string;
  responsable_telefono: string;
  responsable_correo: string;
  formalidad_estado: InventoryFormalidadEstado;
  rnt_estado: InventoryRntEstado;
  rnt: string;
}

interface OperacionFormState {
  modalidad_atencion: InventoryModalidadAtencion;
  dias: InventoryDiaHorario[];
  reserva_previa: InventoryReservaPrevia;
  reserva_canal: string;
  disponibilidad_cita: string;
  capacidad: string;
  tarifa_tipo: InventoryTarifaTipo;
  tarifa_detalle: string;
  duracion_recorrido: string;
  observaciones: string;
}

interface AutorizacionFormState {
  estado: InventoryAutorizacionEstado;
  alcance: string;
  version: string;
  fecha: string;
  evidencia_ref: string;
}

interface AcuerdosFormState {
  disposicion_participar: InventoryDisposicionParticipar;
  acuerdos_notas: string;
  autorizacion_datos: AutorizacionFormState;
  autorizacion_imagen: AutorizacionFormState;
}

interface AccesibilidadFormState {
  movilidad_reducida: { estado: InventoryAccesibilidadBaseEstado; observacion: string };
  senalizacion: { estado: InventoryAccesibilidadBaseEstado; observacion: string };
  material_ingles: { estado: InventoryAccesibilidadBaseEstado; observacion: string };
  atencion_oral_ingles: { estado: InventoryAccesibilidadIdiomaEstado; observacion: string };
  guianza_ingles: { estado: InventoryAccesibilidadIdiomaEstado; observacion: string };
}

interface SeguridadSostenibilidadFormState {
  medidas_seguridad: string;
  manejo_ambiental_residuos: string;
  restricciones_aplica: InventoryRestriccionesEstado;
  restricciones_detalle: string;
}

interface ServiciosFormState {
  alimentacion: InventoryServicioEstado;
  banos: InventoryServicioEstado;
  parqueadero: InventoryServicioEstado;
  guianza: InventoryServicioEstado;
  transporte: InventoryServicioEstado;
  otros: InventoryServicioEstado;
  otros_detalle: string;
}

const DAYS_OF_WEEK: Array<{ key: InventoryDiaSemana; label: string }> = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miércoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
  { key: 'sabado', label: 'Sábado' },
  { key: 'domingo', label: 'Domingo' },
];

const FORMALIDAD_OPTIONS: Array<{ value: InventoryFormalidadEstado; label: string }> = [
  { value: 'por_verificar', label: 'Por verificar' },
  { value: 'formalizado', label: 'Formalizado' },
  { value: 'en_proceso', label: 'En proceso de formalización' },
  { value: 'informal', label: 'Informal' },
  { value: 'organizacion_comunitaria', label: 'Organización comunitaria' },
  { value: 'no_aplica', label: 'No aplica' },
];

const RNT_OPTIONS: Array<{ value: InventoryRntEstado; label: string }> = [
  { value: 'por_verificar', label: 'Por verificar' },
  { value: 'tiene_rnt', label: 'Tiene RNT' },
  { value: 'otra_habilitacion', label: 'Otra habilitación' },
  { value: 'no_aplica', label: 'No aplica' },
];

const SERVICE_ITEMS: Array<{ key: keyof Omit<ServiciosFormState, 'otros_detalle'>; label: string }> = [
  { key: 'alimentacion', label: 'Alimentación' },
  { key: 'banos', label: 'Baños' },
  { key: 'parqueadero', label: 'Parqueadero' },
  { key: 'guianza', label: 'Guianza' },
  { key: 'transporte', label: 'Transporte' },
  { key: 'otros', label: 'Otros servicios' },
];

const SERVICE_STATES: Array<{ value: InventoryServicioEstado; label: string }> = [
  { value: 'ofrece', label: 'Ofrece' },
  { value: 'no_ofrece', label: 'No ofrece' },
  { value: 'sin_verificar', label: 'Sin verificar' },
];

const BASE_ACCESSIBILITY_STATES: Array<{ value: InventoryAccesibilidadBaseEstado; label: string }> = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: 'parcial', label: 'Parcial' },
  { value: 'por_verificar', label: 'Por verificar' },
];

const LANGUAGE_ACCESSIBILITY_STATES: Array<{
  value: InventoryAccesibilidadIdiomaEstado;
  label: string;
}> = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: 'parcial', label: 'Parcial' },
  { value: 'bajo_reserva', label: 'Bajo reserva' },
  { value: 'por_verificar', label: 'Por verificar' },
];

const AUTHORIZATION_STATES: Array<{ value: InventoryAutorizacionEstado; label: string }> = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'aceptada', label: 'Aceptada' },
  { value: 'no_autorizada', label: 'No autorizada' },
  { value: 'no_aplica', label: 'No aplica' },
];

const CRITERIA: Array<{
  key: InventoryPrioritizationCriterion;
  label: string;
  help: string;
}> = [
  {
    key: 'pertinencia',
    label: 'Pertinencia con el eje de entretenimiento',
    help: 'Relación directa con la vocación y experiencia turística o recreativa de la ruta.',
  },
  {
    key: 'accesibilidad',
    label: 'Accesibilidad física y comunicacional',
    help: 'Acceso para las personas, señalización, inclusión e información disponible.',
  },
  {
    key: 'sostenibilidad',
    label: 'Sostenibilidad y protección del patrimonio',
    help: 'Prácticas ambientales, respeto comunitario y cuidado patrimonial.',
  },
  {
    key: 'calidad_seguridad',
    label: 'Calidad y seguridad del servicio',
    help: 'Condición del servicio, infraestructura, medidas de cuidado y entorno.',
  },
  {
    key: 'logistica',
    label: 'Conectividad y viabilidad logística',
    help: 'Facilidad de llegada, transporte, operación, abastecimiento y articulación en ruta.',
  },
  {
    key: 'articulacion',
    label: 'Articulación con actores y comunidad',
    help: 'Coordinación con organizaciones, prestadores y redes del territorio.',
  },
  {
    key: 'promocion',
    label: 'Potencial de promoción y comercialización',
    help: 'Capacidad de difusión, posicionamiento y oferta estructurada.',
  },
];

const BLOCK_SECTIONS = [
  { id: 'bloque-1', shortLabel: '1. Identificación' },
  { id: 'bloque-2', shortLabel: '2. Ubicación' },
  { id: 'bloque-3', shortLabel: '3. Responsable' },
  { id: 'bloque-4', shortLabel: '4. Operación' },
  { id: 'bloque-5', shortLabel: '5. Servicios' },
  { id: 'bloque-6', shortLabel: '6. Accesibilidad' },
  { id: 'bloque-7', shortLabel: '7. Seguridad y sostenibilidad' },
  { id: 'bloque-8', shortLabel: '8. Acuerdos' },
  { id: 'bloque-9', shortLabel: '9. Priorización (Anexo C)' },
  { id: 'bloque-10', shortLabel: '10. Fotos y cierre' },
] as const;

type BlockSectionId = (typeof BLOCK_SECTIONS)[number]['id'];

const EMPTY_GENERAL: GeneralFormValues = {
  sector_codigo: '',
  ruta: '',
  subruta: '',
  tipo: '',
  nombre: '',
  descripcion: '',
  categoria: '',
  direccion: '',
  comuna_codigo: '',
  barrio_codigo: '',
  barrio_vereda_texto: '',
  contacto_privado: '',
  responsable_nombre: '',
  responsable_cargo: '',
  responsable_telefono: '',
  responsable_correo: '',
  formalidad_estado: 'por_verificar',
  rnt_estado: 'por_verificar',
  rnt: '',
};

function createEmptyDias(): InventoryDiaHorario[] {
  return DAYS_OF_WEEK.map(({ key }) => ({ dia: key, activo: false, turnos: [] }));
}

function createEmptyOperacion(): OperacionFormState {
  return {
    modalidad_atencion: 'por_confirmar',
    dias: createEmptyDias(),
    reserva_previa: 'por_confirmar',
    reserva_canal: '',
    disponibilidad_cita: '',
    capacidad: '',
    tarifa_tipo: 'por_confirmar',
    tarifa_detalle: '',
    duracion_recorrido: '',
    observaciones: '',
  };
}

function createEmptyServicios(): ServiciosFormState {
  return {
    alimentacion: 'sin_verificar',
    banos: 'sin_verificar',
    parqueadero: 'sin_verificar',
    guianza: 'sin_verificar',
    transporte: 'sin_verificar',
    otros: 'sin_verificar',
    otros_detalle: '',
  };
}

function createEmptyAccesibilidad(): AccesibilidadFormState {
  return {
    movilidad_reducida: { estado: 'por_verificar', observacion: '' },
    senalizacion: { estado: 'por_verificar', observacion: '' },
    material_ingles: { estado: 'por_verificar', observacion: '' },
    atencion_oral_ingles: { estado: 'por_verificar', observacion: '' },
    guianza_ingles: { estado: 'por_verificar', observacion: '' },
  };
}

function createEmptySeguridadSostenibilidad(): SeguridadSostenibilidadFormState {
  return {
    medidas_seguridad: '',
    manejo_ambiental_residuos: '',
    restricciones_aplica: 'por_verificar',
    restricciones_detalle: '',
  };
}

function createEmptyAcuerdos(): AcuerdosFormState {
  return {
    disposicion_participar: 'por_confirmar',
    acuerdos_notas: '',
    autorizacion_datos: {
      estado: 'pendiente',
      alcance: '',
      version: CURRENT_CONSENT_TERMS.version,
      fecha: '',
      evidencia_ref: '',
    },
    autorizacion_imagen: {
      estado: 'pendiente',
      alcance: '',
      version: CURRENT_CONSENT_TERMS.version,
      fecha: '',
      evidencia_ref: '',
    },
  };
}

const EMPTY_SCORES: PrioritizationDraft = {
  pertinencia: '',
  accesibilidad: '',
  sostenibilidad: '',
  calidad_seguridad: '',
  logistica: '',
  articulacion: '',
  promocion: '',
};

const EMPTY_OBSERVATIONS: ObservationDraft = {
  pertinencia: '',
  accesibilidad: '',
  sostenibilidad: '',
  calidad_seguridad: '',
  logistica: '',
  articulacion: '',
  promocion: '',
};

const HHMM_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function parseTimeToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (!HHMM_REGEX.test(trimmed)) return null;
  const hh = Number(trimmed.slice(0, 2));
  const mm = Number(trimmed.slice(3, 5));
  return hh * 60 + mm;
}

function validateDayTurns(dayLabel: string, turnos: InventoryTurnoHorario[] | undefined): string | null {
  if (!turnos || turnos.length === 0) {
    return `${dayLabel}: agrega al menos un turno con hora de inicio y fin.`;
  }
  const parsedRanges: Array<{ start: number; end: number }> = [];
  for (const turno of turnos) {
    if (!turno.inicio.trim() || !turno.fin.trim()) {
      return `${dayLabel}: completa la hora de inicio y fin de cada turno.`;
    }
    const start = parseTimeToMinutes(turno.inicio);
    const end = parseTimeToMinutes(turno.fin);
    if (start === null || end === null) {
      return `${dayLabel}: ingresa horas válidas en formato HH:MM.`;
    }
    if (end <= start) {
      return `${dayLabel}: la hora de fin debe ser posterior a la hora de inicio.`;
    }
    for (const prev of parsedRanges) {
      if (start < prev.end && prev.start < end) {
        return `${dayLabel}: los turnos no pueden solaparse.`;
      }
    }
    parsedRanges.push({ start, end });
  }
  return null;
}

function parseScoreInput(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!normalized || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 5 ? parsed : null;
}

function isValidOptionalEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed) return true;
  if (trimmed.length > 255 || /[\s<>]/.test(trimmed)) return false;
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at >= trimmed.length - 1) return false;
  const domain = trimmed.slice(at + 1);
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('El dispositivo no puede generar un identificador seguro para la ficha.');
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getGpsErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return 'El permiso de ubicación fue denegado. Actívalo en el navegador y vuelve a leer el GPS.';
  }
  if (error.code === error.TIMEOUT) {
    return 'El GPS tardó demasiado. Intenta de nuevo al aire libre.';
  }
  return 'No se pudo leer la ubicación actual. Verifica el GPS y vuelve a intentar.';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo preparar la vista previa de la fotografía.'));
    reader.readAsDataURL(blob);
  });
}

function isoDateToInput(value: string | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  return '';
}

function inputDateToRfc3339(dateInput: string): string | undefined {
  const trimmed = dateInput.trim();
  if (!trimmed) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;
  return `${trimmed}T00:00:00.000Z`;
}

type HydratableSource = InventoryResumableDraft | InventoryEditableRecord;

function hydrateGeneral(source: HydratableSource): GeneralFormValues {
  const routeOption = INVENTORY_ROUTE_OPTIONS.find((opt) => opt.value === source.sector_codigo);
  const hasRntText = Boolean(source.rnt?.trim());
  const rntEstado: InventoryRntEstado =
    source.rnt_estado ?? (hasRntText ? 'tiene_rnt' : 'por_verificar');
  const clearRnt = rntEstado === 'no_aplica' || rntEstado === 'por_verificar';
  return {
    sector_codigo: source.sector_codigo ?? '',
    ruta: source.ruta ?? routeOption?.ruta ?? '',
    subruta: source.subruta ?? routeOption?.subruta ?? '',
    tipo: source.tipo ?? '',
    nombre: source.nombre ?? '',
    descripcion: source.descripcion ?? '',
    categoria: source.categoria ?? '',
    direccion: source.direccion ?? '',
    comuna_codigo: source.comuna_codigo ?? '',
    barrio_codigo: source.barrio_codigo ?? '',
    barrio_vereda_texto: source.barrio_vereda_texto ?? '',
    contacto_privado: source.contacto_privado ?? '',
    responsable_nombre: source.responsable_nombre ?? '',
    responsable_cargo: source.responsable_cargo ?? '',
    responsable_telefono: source.responsable_telefono ?? '',
    responsable_correo: source.responsable_correo ?? '',
    formalidad_estado: source.formalidad_estado ?? 'por_verificar',
    rnt_estado: rntEstado,
    rnt: clearRnt ? '' : (source.rnt ?? ''),
  };
}

function hydrateOperacion(source: HydratableSource): OperacionFormState {
  const base = createEmptyOperacion();
  const detail = source.operacion_detalle;
  if (!detail) {
    return {
      ...base,
      observaciones: source.operacion ?? '',
    };
  }
  const incomingByDay = new Map((detail.dias ?? []).map((item) => [item.dia, item]));
  const dias = DAYS_OF_WEEK.map(({ key }) => {
    const found = incomingByDay.get(key);
    if (!found) return { dia: key, activo: false, turnos: [] };
    return {
      dia: key,
      activo: Boolean(found.activo),
      turnos: found.turnos?.length
        ? found.turnos.map((t) => ({ inicio: t.inicio, fin: t.fin }))
        : found.activo
          ? [{ inicio: '', fin: '' }]
          : [],
    };
  });
  return {
    modalidad_atencion: detail.modalidad_atencion ?? 'por_confirmar',
    dias,
    reserva_previa: detail.reserva_previa ?? 'por_confirmar',
    reserva_canal: detail.reserva_canal ?? '',
    disponibilidad_cita: detail.disponibilidad_cita ?? '',
    capacidad: detail.capacidad ?? '',
    tarifa_tipo: detail.tarifa_tipo ?? 'por_confirmar',
    tarifa_detalle: detail.tarifa_detalle ?? '',
    duracion_recorrido: detail.duracion_recorrido ?? '',
    observaciones: detail.observaciones ?? source.operacion ?? '',
  };
}

function hydrateServicios(source: HydratableSource): ServiciosFormState {
  const base = createEmptyServicios();
  const detail = source.servicios_detalle;
  if (!detail) return base;
  return {
    alimentacion: detail.alimentacion ?? 'sin_verificar',
    banos: detail.banos ?? 'sin_verificar',
    parqueadero: detail.parqueadero ?? 'sin_verificar',
    guianza: detail.guianza ?? 'sin_verificar',
    transporte: detail.transporte ?? 'sin_verificar',
    otros: detail.otros ?? 'sin_verificar',
    otros_detalle: detail.otros === 'ofrece' ? (detail.otros_detalle ?? '') : '',
  };
}

function hydrateAccesibilidad(source: HydratableSource): AccesibilidadFormState {
  const base = createEmptyAccesibilidad();
  const detail = source.accesibilidad_detalle;
  if (!detail) return base;
  return {
    movilidad_reducida: {
      estado: detail.movilidad_reducida?.estado ?? 'por_verificar',
      observacion: detail.movilidad_reducida?.observacion ?? '',
    },
    senalizacion: {
      estado: detail.senalizacion?.estado ?? 'por_verificar',
      observacion: detail.senalizacion?.observacion ?? '',
    },
    material_ingles: {
      estado: detail.material_ingles?.estado ?? 'por_verificar',
      observacion: detail.material_ingles?.observacion ?? '',
    },
    atencion_oral_ingles: {
      estado: detail.atencion_oral_ingles?.estado ?? 'por_verificar',
      observacion: detail.atencion_oral_ingles?.observacion ?? '',
    },
    guianza_ingles: {
      estado: detail.guianza_ingles?.estado ?? 'por_verificar',
      observacion: detail.guianza_ingles?.observacion ?? '',
    },
  };
}

function hydrateSeguridadSostenibilidad(source: HydratableSource): SeguridadSostenibilidadFormState {
  return {
    medidas_seguridad: source.seguridad_detalle?.medidas_seguridad ?? source.seguridad ?? '',
    manejo_ambiental_residuos:
      source.sostenibilidad_detalle?.manejo_ambiental_residuos ?? source.sostenibilidad ?? '',
    restricciones_aplica: source.sostenibilidad_detalle?.restricciones_aplica ?? 'por_verificar',
    restricciones_detalle:
      source.sostenibilidad_detalle?.restricciones_aplica === 'aplica'
        ? (source.sostenibilidad_detalle?.restricciones_detalle ?? '')
        : '',
  };
}

function hydrateAcuerdos(source: HydratableSource): AcuerdosFormState {
  const base = createEmptyAcuerdos();
  const detail = source.acuerdos_autorizacion_detalle;
  if (!detail) {
    return {
      ...base,
      acuerdos_notas: source.acuerdos ?? '',
    };
  }
  return {
    disposicion_participar: detail.disposicion_participar ?? 'por_confirmar',
    acuerdos_notas: detail.acuerdos_notas ?? source.acuerdos ?? '',
    autorizacion_datos: {
      estado: detail.autorizacion_datos?.estado ?? 'pendiente',
      alcance: detail.autorizacion_datos?.alcance ?? '',
      version: detail.autorizacion_datos?.version ?? CURRENT_CONSENT_TERMS.version,
      fecha: isoDateToInput(detail.autorizacion_datos?.fecha),
      evidencia_ref: detail.autorizacion_datos?.evidencia_ref ?? '',
    },
    autorizacion_imagen: {
      estado: detail.autorizacion_imagen?.estado ?? 'pendiente',
      alcance: detail.autorizacion_imagen?.alcance ?? '',
      version: detail.autorizacion_imagen?.version ?? CURRENT_CONSENT_TERMS.version,
      fecha: isoDateToInput(detail.autorizacion_imagen?.fecha),
      evidencia_ref: detail.autorizacion_imagen?.evidencia_ref ?? '',
    },
  };
}

function scoresToDraft(
  scores: Partial<InventoryPrioritizationScores> | null | undefined
): PrioritizationDraft {
  return Object.fromEntries(
    CRITERIA.map(({ key }) => [key, scores?.[key] === undefined ? '' : String(scores[key])])
  ) as PrioritizationDraft;
}

function observationsToDraft(
  obs: InventoryPrioritizationObservations | null | undefined
): ObservationDraft {
  return Object.fromEntries(
    CRITERIA.map(({ key }) => [key, obs?.[key] ?? ''])
  ) as ObservationDraft;
}

function buildOperacionPayload(state: OperacionFormState): InventoryOperacionDetalle {
  const out: InventoryOperacionDetalle = {
    modalidad_atencion: state.modalidad_atencion,
    reserva_previa: state.reserva_previa,
    tarifa_tipo: state.tarifa_tipo,
  };
  if (state.modalidad_atencion === 'horario_fijo') {
    out.dias = state.dias.map((day) => ({
      dia: day.dia,
      activo: day.activo,
      ...(day.activo && day.turnos?.length
        ? {
            turnos: day.turnos.map((t) => ({
              inicio: t.inicio.trim(),
              fin: t.fin.trim(),
            })),
          }
        : {}),
    }));
  }
  if (state.reserva_canal.trim()) out.reserva_canal = state.reserva_canal.trim();
  if (state.modalidad_atencion === 'solo_con_cita' && state.disponibilidad_cita.trim()) {
    out.disponibilidad_cita = state.disponibilidad_cita.trim();
  }
  if (state.capacidad.trim()) out.capacidad = state.capacidad.trim();
  if (state.tarifa_detalle.trim()) out.tarifa_detalle = state.tarifa_detalle.trim();
  if (state.duracion_recorrido.trim()) out.duracion_recorrido = state.duracion_recorrido.trim();
  if (state.observaciones.trim()) out.observaciones = state.observaciones.trim();
  return out;
}

function buildServiciosPayload(state: ServiciosFormState): InventoryServiciosDetalle {
  return {
    alimentacion: state.alimentacion,
    banos: state.banos,
    parqueadero: state.parqueadero,
    guianza: state.guianza,
    transporte: state.transporte,
    otros: state.otros,
    ...(state.otros === 'ofrece' && state.otros_detalle.trim()
      ? { otros_detalle: state.otros_detalle.trim() }
      : {}),
  };
}

function buildAccesibilidadPayload(state: AccesibilidadFormState): InventoryAccesibilidadDetalle {
  return {
    movilidad_reducida: {
      estado: state.movilidad_reducida.estado,
      ...(state.movilidad_reducida.observacion.trim()
        ? { observacion: state.movilidad_reducida.observacion.trim() }
        : {}),
    },
    senalizacion: {
      estado: state.senalizacion.estado,
      ...(state.senalizacion.observacion.trim()
        ? { observacion: state.senalizacion.observacion.trim() }
        : {}),
    },
    material_ingles: {
      estado: state.material_ingles.estado,
      ...(state.material_ingles.observacion.trim()
        ? { observacion: state.material_ingles.observacion.trim() }
        : {}),
    },
    atencion_oral_ingles: {
      estado: state.atencion_oral_ingles.estado,
      ...(state.atencion_oral_ingles.observacion.trim()
        ? { observacion: state.atencion_oral_ingles.observacion.trim() }
        : {}),
    },
    guianza_ingles: {
      estado: state.guianza_ingles.estado,
      ...(state.guianza_ingles.observacion.trim()
        ? { observacion: state.guianza_ingles.observacion.trim() }
        : {}),
    },
  };
}

function buildSeguridadPayload(state: SeguridadSostenibilidadFormState): InventorySeguridadDetalle | undefined {
  const medidas = state.medidas_seguridad.trim();
  return medidas ? { medidas_seguridad: medidas } : undefined;
}

function buildSostenibilidadPayload(
  state: SeguridadSostenibilidadFormState
): InventorySostenibilidadDetalle | undefined {
  const manejo = state.manejo_ambiental_residuos.trim();
  const detalle = state.restricciones_aplica === 'aplica' ? state.restricciones_detalle.trim() : '';
  if (!manejo && state.restricciones_aplica === 'por_verificar' && !detalle) {
    return { restricciones_aplica: 'por_verificar' };
  }
  return {
    ...(manejo ? { manejo_ambiental_residuos: manejo } : {}),
    restricciones_aplica: state.restricciones_aplica,
    ...(detalle ? { restricciones_detalle: detalle } : {}),
  };
}

function buildAutorizacionItem(item: AutorizacionFormState): InventoryAutorizacionDetalle {
  const fecha = inputDateToRfc3339(item.fecha);
  return {
    estado: item.estado,
    ...(item.alcance.trim() ? { alcance: item.alcance.trim() } : {}),
    ...(item.version.trim() ? { version: item.version.trim() } : {}),
    ...(fecha ? { fecha } : {}),
    ...(item.evidencia_ref.trim() ? { evidencia_ref: item.evidencia_ref.trim() } : {}),
  };
}

function buildAcuerdosPayload(state: AcuerdosFormState): InventoryAcuerdosAutorizacionDetalle {
  return {
    disposicion_participar: state.disposicion_participar,
    ...(state.acuerdos_notas.trim() ? { acuerdos_notas: state.acuerdos_notas.trim() } : {}),
    autorizacion_datos: buildAutorizacionItem(state.autorizacion_datos),
    autorizacion_imagen: buildAutorizacionItem(state.autorizacion_imagen),
  };
}

function summarizeOperacion(op: InventoryOperacionDetalle): string | undefined {
  const parts: string[] = [];
  if (op.modalidad_atencion === 'horario_fijo') {
    const active = (op.dias ?? [])
      .filter((d) => d.activo && d.turnos?.length)
      .map((d) => {
        const label = DAYS_OF_WEEK.find((day) => day.key === d.dia)?.label ?? d.dia;
        const slots = d.turnos!.map((t) => `${t.inicio}-${t.fin}`).join(', ');
        return `${label} ${slots}`;
      });
    parts.push(active.length ? `Horario fijo: ${active.join('; ')}` : 'Horario fijo');
  } else if (op.modalidad_atencion === 'solo_con_cita') {
    parts.push('Solo con cita');
    if (op.disponibilidad_cita) parts.push(`Disponibilidad: ${op.disponibilidad_cita}`);
  } else {
    parts.push('Modalidad por confirmar');
  }
  if (op.reserva_previa) {
    const reservaLabel =
      op.reserva_previa === 'si' ? 'Sí' : op.reserva_previa === 'no' ? 'No' : 'Por confirmar';
    parts.push(`Reserva previa: ${reservaLabel}`);
  }
  if (op.reserva_canal) parts.push(`Canal: ${op.reserva_canal}`);
  if (op.capacidad) parts.push(`Capacidad: ${op.capacidad}`);
  if (op.tarifa_tipo) {
    const tarifaMap: Record<InventoryTarifaTipo, string> = {
      gratuito: 'Gratuito',
      con_costo: 'Con costo',
      por_confirmar: 'Por confirmar',
      no_aplica: 'No aplica',
    };
    parts.push(`Tarifa: ${tarifaMap[op.tarifa_tipo]}`);
  }
  if (op.tarifa_detalle) parts.push(op.tarifa_detalle);
  if (op.duracion_recorrido) parts.push(`Duración: ${op.duracion_recorrido}`);
  if (op.observaciones) parts.push(op.observaciones);
  const summary = parts.join(' · ').trim();
  return summary ? summary.slice(0, 4000) : undefined;
}

function summarizeServicios(svc: InventoryServiciosDetalle): string | undefined {
  const offered: string[] = [];
  const notOffered: string[] = [];
  for (const { key, label } of SERVICE_ITEMS) {
    if (svc[key] === 'ofrece') {
      offered.push(key === 'otros' && svc.otros_detalle ? `${label} (${svc.otros_detalle})` : label);
    } else if (svc[key] === 'no_ofrece') {
      notOffered.push(label);
    }
  }
  const parts: string[] = [];
  if (offered.length) parts.push(`Ofrece: ${offered.join(', ')}`);
  if (notOffered.length) parts.push(`No ofrece: ${notOffered.join(', ')}`);
  if (!parts.length) parts.push('Servicios sin verificar');
  return parts.join(' · ').slice(0, 4000);
}

function summarizeAccesibilidad(acc: InventoryAccesibilidadDetalle): string | undefined {
  const items: Array<[string, string, string | undefined]> = [
    ['Movilidad reducida', acc.movilidad_reducida.estado, acc.movilidad_reducida.observacion],
    ['Señalización', acc.senalizacion.estado, acc.senalizacion.observacion],
    ['Material en inglés', acc.material_ingles.estado, acc.material_ingles.observacion],
    ['Atención oral en inglés', acc.atencion_oral_ingles.estado, acc.atencion_oral_ingles.observacion],
    ['Guianza en inglés', acc.guianza_ingles.estado, acc.guianza_ingles.observacion],
  ];
  const lines = items
    .filter(([, estado, obs]) => estado !== 'por_verificar' || Boolean(obs))
    .map(([label, estado, obs]) => {
      const stateLabel =
        estado === 'si'
          ? 'Sí'
          : estado === 'no'
            ? 'No'
            : estado === 'parcial'
              ? 'Parcial'
              : estado === 'bajo_reserva'
                ? 'Bajo reserva'
                : 'Por verificar';
      return `${label}: ${stateLabel}${obs ? ` (${obs})` : ''}`;
    });
  return lines.length ? lines.join(' · ').slice(0, 4000) : 'Accesibilidad e idioma por verificar';
}

function summarizeSostenibilidad(sos: InventorySostenibilidadDetalle | undefined): string | undefined {
  if (!sos) return undefined;
  const parts: string[] = [];
  if (sos.manejo_ambiental_residuos) parts.push(sos.manejo_ambiental_residuos);
  if (sos.restricciones_aplica && sos.restricciones_aplica !== 'por_verificar') {
    parts.push(
      sos.restricciones_aplica === 'aplica'
        ? `Restricciones: aplica${sos.restricciones_detalle ? ` (${sos.restricciones_detalle})` : ''}`
        : 'Restricciones: no aplica'
    );
  }
  const text = parts.join(' · ').trim();
  return text ? text.slice(0, 4000) : undefined;
}

function summarizeAcuerdos(ac: InventoryAcuerdosAutorizacionDetalle): string | undefined {
  const disp =
    ac.disposicion_participar === 'si'
      ? 'Sí'
      : ac.disposicion_participar === 'no'
        ? 'No'
        : 'Por confirmar';
  const authLabel = (estado: InventoryAutorizacionEstado) =>
    estado === 'aceptada'
      ? 'Aceptada'
      : estado === 'no_autorizada'
        ? 'No autorizada'
        : estado === 'no_aplica'
          ? 'No aplica'
          : 'Pendiente';
  const parts = [
    `Disposición a participar: ${disp}`,
    `Datos: ${authLabel(ac.autorizacion_datos.estado)}`,
    `Imagen: ${authLabel(ac.autorizacion_imagen.estado)}`,
  ];
  if (ac.acuerdos_notas) parts.push(ac.acuerdos_notas);
  return parts.join(' · ').slice(0, 4000);
}

function buildObservationsPayload(
  obsDraft: ObservationDraft,
  preserveEmptyMap = false
): InventoryPrioritizationObservations | undefined {
  const out: InventoryPrioritizationObservations = {};
  let hasAny = false;
  for (const { key } of CRITERIA) {
    const trimmed = obsDraft[key].trim();
    if (trimmed) {
      out[key] = trimmed;
      hasAny = true;
    } else {
      out[key] = null;
    }
  }
  if (hasAny) return out;
  return preserveEmptyMap ? {} : undefined;
}

export function InventoryFormDialog({
  open,
  isOnline,
  onOpenChange,
  onSubmitRecord,
  onSaveDraft,
  initialDraft = null,
  initialRecord = null,
  onUpdateRecord,
  onRequestLogin,
  externalModalOpen = false,
}: InventoryFormDialogProps) {
  const author = useAppStore((state) => state.authSession?.user);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const sectionRefs = useRef<Partial<Record<BlockSectionId, HTMLElement | null>>>({});

  const [values, setValues] = useState<GeneralFormValues>(EMPTY_GENERAL);
  const [operacion, setOperacion] = useState<OperacionFormState>(() => createEmptyOperacion());
  const [servicios, setServicios] = useState<ServiciosFormState>(() => createEmptyServicios());
  const [accesibilidad, setAccesibilidad] = useState<AccesibilidadFormState>(() =>
    createEmptyAccesibilidad()
  );
  const [seguridadSost, setSeguridadSost] = useState<SeguridadSostenibilidadFormState>(() =>
    createEmptySeguridadSostenibilidad()
  );
  const [acuerdos, setAcuerdos] = useState<AcuerdosFormState>(() => createEmptyAcuerdos());
  const [termsExpanded, setTermsExpanded] = useState(false);

  const [scoreDraft, setScoreDraft] = useState<PrioritizationDraft>(EMPTY_SCORES);
  const [obsDraft, setObsDraft] = useState<ObservationDraft>(EMPTY_OBSERVATIONS);
  const [photos, setPhotos] = useState<PhotoPreview[]>([]);
  const [gps, setGps] = useState<InventoryCaptureSubmission['gps'] | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [savedPhotosLoadFailed, setSavedPhotosLoadFailed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState<BlockSectionId>('bloque-1');

  const barrios = values.comuna_codigo ? getBarriosByComuna(values.comuna_codigo) : [];
  const territorio = values.comuna_codigo ? getTerritorioByCodigo(values.comuna_codigo) : undefined;

  const result = useMemo(() => {
    const parsed = {} as InventoryPrioritizationScores;
    for (const { key } of CRITERIA) {
      const score = parseScoreInput(scoreDraft[key]);
      if (score === null) return null;
      parsed[key] = score;
    }
    return calculateInventoryPrioritization(parsed);
  }, [scoreDraft]);

  const isEditing = Boolean(initialRecord);
  const isFinalizedLocal =
    isEditing ||
    initialDraft?.sync_state === 'pending' ||
    initialDraft?.sync_state === 'syncing' ||
    initialDraft?.sync_state === 'failed';
  const captureOwner = initialRecord ?? initialDraft;
  const legacyServicios = captureOwner?.servicios_detalle ? undefined : captureOwner?.servicios || undefined;
  const legacyAccesibilidad = captureOwner?.accesibilidad_detalle ? undefined : captureOwner?.accesibilidad || undefined;
  const hasCurrentAuthor = Boolean(author?.id && author.nombre.trim());
  const canEditRecord =
    !initialRecord ||
    author?.rol === 'administrador' ||
    author?.id === initialRecord.capturado_por_id;
  const canResumeDraft = !initialDraft || author?.id === initialDraft.capturado_por_id;
  const authorError = !hasCurrentAuthor
    ? 'Inicia sesión institucional para guardar la ficha y registrar quién la capturó.'
    : !canEditRecord
      ? 'Solo la persona que creó esta ficha o un usuario administrador puede editarla.'
      : !canResumeDraft
        ? 'Este borrador pertenece a otra persona. Inicia sesión con la cuenta que lo creó.'
        : null;

  useEffect(() => {
    let cancelled = false;
    if (!open) {
      setValues(EMPTY_GENERAL);
      setOperacion(createEmptyOperacion());
      setServicios(createEmptyServicios());
      setAccesibilidad(createEmptyAccesibilidad());
      setSeguridadSost(createEmptySeguridadSostenibilidad());
      setAcuerdos(createEmptyAcuerdos());
      setTermsExpanded(false);
      setScoreDraft(EMPTY_SCORES);
      setObsDraft(EMPTY_OBSERVATIONS);
      setPhotos([]);
      setGps(null);
      setGpsStatus('idle');
      setGpsError(null);
      setPhotoError(null);
      setPhotoStatus(null);
      setLoadingPhotos(false);
      setSavedPhotosLoadFailed(false);
      setErrors({});
      setSubmitError(null);
      setActiveSection('bloque-1');
      return undefined;
    }

    const source = initialRecord ?? initialDraft;
    setValues(source ? hydrateGeneral(source) : EMPTY_GENERAL);
    setOperacion(source ? hydrateOperacion(source) : createEmptyOperacion());
    setServicios(source ? hydrateServicios(source) : createEmptyServicios());
    setAccesibilidad(source ? hydrateAccesibilidad(source) : createEmptyAccesibilidad());
    setSeguridadSost(
      source ? hydrateSeguridadSostenibilidad(source) : createEmptySeguridadSostenibilidad()
    );
    setAcuerdos(source ? hydrateAcuerdos(source) : createEmptyAcuerdos());
    setScoreDraft(scoresToDraft(source?.priorizacion));
    setObsDraft(observationsToDraft(source?.priorizacion_observaciones));
    setGps(source?.gps ?? null);
    setGpsStatus(source?.gps ? 'success' : 'idle');
    setGpsError(null);
    setPhotoError(null);
    setPhotoStatus(null);
    setSavedPhotosLoadFailed(false);
    setErrors({});
    setSubmitError(null);
    setPhotos([]);

    const incomingPhotos = source?.fotografias ?? [];
    setLoadingPhotos(incomingPhotos.length > 0);
    if (incomingPhotos.length === 0) {
      return () => {
        cancelled = true;
      };
    }
    void Promise.all(
      incomingPhotos.map(async (photo) => ({
        ...photo,
        isNew: false,
        thumbnailDataUrl:
          'thumbnailDataUrl' in photo && photo.thumbnailDataUrl
            ? photo.thumbnailDataUrl
            : await blobToDataUrl(photo.blob),
      }))
    )
      .then((prepared) => {
        if (!cancelled) {
          setPhotos(prepared);
          setLoadingPhotos(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPhotoError(
            error instanceof Error ? error.message : 'No se pudieron cargar las fotos guardadas.'
          );
          setLoadingPhotos(false);
          setSavedPhotosLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, initialRecord?.id, initialDraft?.id]);

  const clearError = (key: string) => {
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const setValue = <K extends keyof GeneralFormValues>(key: K, value: GeneralFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key);
  };

  const handleRouteChange = (sectorCode: InventorySectorCode | '') => {
    const opt = INVENTORY_ROUTE_OPTIONS.find((item) => item.value === sectorCode);
    setValues((current) => ({
      ...current,
      sector_codigo: sectorCode,
      ruta: opt?.ruta ?? '',
      subruta: opt?.subruta ?? '',
    }));
    clearError('sector_codigo');
  };

  const handleRntEstadoChange = (nextEstado: InventoryRntEstado) => {
    const shouldClear = nextEstado === 'no_aplica' || nextEstado === 'por_verificar';
    setValues((current) => ({
      ...current,
      rnt_estado: nextEstado,
      rnt: shouldClear ? '' : current.rnt,
    }));
    clearError('rnt');
  };

  const captureGps = () => {
    setGpsStatus('loading');
    setGpsError(null);
    clearError('gps');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsError('Este navegador no dispone de geolocalización. No se asignaron coordenadas.');
      return;
    }

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude, accuracy } = position.coords;
          if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            !Number.isFinite(accuracy) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180 ||
            accuracy < 0 ||
            (latitude === 0 && longitude === 0)
          ) {
            setGpsStatus('error');
            setGpsError(
              'La lectura GPS no es válida. No se sobrescribieron coordenadas. Intenta de nuevo.'
            );
            return;
          }
          const readingTime =
            Number.isFinite(position.timestamp) && position.timestamp > 0
              ? position.timestamp
              : Date.now();
          setGps({
            latitud: latitude,
            longitud: longitude,
            precision_gps: accuracy,
            metodo: 'web_geolocation',
            fecha_captura: new Date(readingTime).toISOString(),
          });
          setGpsStatus('success');
        },
        (error) => {
          setGpsStatus('error');
          setGpsError(getGpsErrorMessage(error));
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
      );
    } catch {
      setGpsStatus('error');
      setGpsError(
        'No se pudo iniciar la lectura GPS. Verifica el permiso y reintenta; tu borrador permanece guardado.'
      );
    }
  };

  const toggleDayActive = (dia: InventoryDiaSemana, active: boolean) => {
    setOperacion((current) => ({
      ...current,
      dias: current.dias.map((d) => {
        if (d.dia !== dia) return d;
        return {
          ...d,
          activo: active,
          turnos: active
            ? d.turnos && d.turnos.length > 0
              ? d.turnos
              : [{ inicio: '', fin: '' }]
            : d.turnos,
        };
      }),
    }));
    clearError('operacion-dias');
    clearError(`operacion-dia-${dia}`);
  };

  const activateAllDays = () => {
    setOperacion((current) => ({
      ...current,
      dias: current.dias.map((d) => ({
        ...d,
        activo: true,
        turnos: d.turnos && d.turnos.length > 0 ? d.turnos : [{ inicio: '', fin: '' }],
      })),
    }));
    clearError('operacion-dias');
  };

  const updateDayTurn = (
    dia: InventoryDiaSemana,
    turnIndex: number,
    field: 'inicio' | 'fin',
    value: string
  ) => {
    setOperacion((current) => ({
      ...current,
      dias: current.dias.map((d) => {
        if (d.dia !== dia) return d;
        const turnos = (d.turnos ?? []).map((t, i) =>
          i === turnIndex ? { ...t, [field]: value } : t
        );
        return { ...d, turnos };
      }),
    }));
    clearError(`operacion-dia-${dia}`);
  };

  const addDayTurn = (dia: InventoryDiaSemana) => {
    setOperacion((current) => ({
      ...current,
      dias: current.dias.map((d) => {
        if (d.dia !== dia) return d;
        return { ...d, turnos: [...(d.turnos ?? []), { inicio: '', fin: '' }] };
      }),
    }));
    clearError(`operacion-dia-${dia}`);
  };

  const removeDayTurn = (dia: InventoryDiaSemana, turnIndex: number) => {
    setOperacion((current) => ({
      ...current,
      dias: current.dias.map((d) => {
        if (d.dia !== dia) return d;
        return { ...d, turnos: (d.turnos ?? []).filter((_, i) => i !== turnIndex) };
      }),
    }));
    clearError(`operacion-dia-${dia}`);
  };

  const replicateScheduleToCheckedDays = (sourceDia: InventoryDiaSemana) => {
    setOperacion((current) => {
      const source = current.dias.find((d) => d.dia === sourceDia);
      if (!source) return current;
      const clonedTurnos = (source.turnos ?? []).map((t) => ({ ...t }));
      return {
        ...current,
        dias: current.dias.map((d) =>
          d.activo ? { ...d, turnos: clonedTurnos.map((t) => ({ ...t })) } : d
        ),
      };
    });
    setErrors((current) => {
      const next = { ...current };
      for (const { key } of DAYS_OF_WEEK) delete next[`operacion-dia-${key}`];
      return next;
    });
  };

  const appendFiles = async (fileList: FileList | null) => {
    if (!fileList?.length || loadingPhotos || savedPhotosLoadFailed) return;
    const files = Array.from(fileList);
    const availableSlots = Math.max(0, 5 - photos.length);
    if (availableSlots === 0) {
      setPhotoError('La ficha permite hasta 5 fotografías. Elimina una para agregar otra.');
      return;
    }
    setProcessingPhotos(true);
    setPhotoError(null);
    setPhotoStatus(null);
    clearError('fotografias');
    const acceptedFiles = files.slice(0, availableSlots);
    const rejectedCount = files.length - acceptedFiles.length;
    const additions: PhotoPreview[] = [];
    let firstFailure: string | null = null;
    try {
      for (const file of acceptedFiles) {
        try {
          const processed = await processEstablishmentPhoto(file);
          additions.push({
            id: createUuid(),
            orden: photos.length + additions.length + 1,
            blob: processed.photoBlob,
            thumbnailDataUrl: processed.thumbnailDataUrl,
            isNew: true,
          });
        } catch (error) {
          firstFailure ??=
            error instanceof Error ? error.message : 'No se pudo procesar la fotografía.';
        }
      }
      if (additions.length) {
        setPhotos((current) =>
          [...current, ...additions].map((photo, index) => ({ ...photo, orden: index + 1 }))
        );
        setPhotoStatus(
          `${additions.length} ${additions.length === 1 ? 'fotografía agregada' : 'fotografías agregadas'}.`
        );
      }
      if (rejectedCount > 0) {
        firstFailure ??= `Solo cabían ${availableSlots} fotografía(s); el resto no se agregó.`;
      }
      setPhotoError(firstFailure);
    } finally {
      setProcessingPhotos(false);
    }
  };

  const replacePhoto = async (index: number, file: File | undefined) => {
    if (!file || loadingPhotos || savedPhotosLoadFailed) return;
    setProcessingPhotos(true);
    setPhotoError(null);
    setPhotoStatus(null);
    try {
      const processed = await processEstablishmentPhoto(file);
      // Update only after processing succeeds so any error preserves the previous photo intact.
      setPhotos((current) =>
        current.map((photo, photoIndex) => {
          if (photoIndex !== index) return photo;
          const replacesPhotoId =
            photo.replaces_photo_id ?? (isEditing && !photo.isNew ? photo.id : undefined);
          return {
            id: createUuid(),
            orden: photoIndex + 1,
            blob: processed.photoBlob,
            thumbnailDataUrl: processed.thumbnailDataUrl,
            isNew: true,
            ...(replacesPhotoId ? { replaces_photo_id: replacesPhotoId } : {}),
          };
        })
      );
      setPhotoStatus(`Fotografía ${index + 1} reemplazada.`);
    } catch (error) {
      setPhotoError(
        error instanceof Error ? error.message : 'No se pudo procesar la fotografía de reemplazo.'
      );
    } finally {
      setProcessingPhotos(false);
    }
  };

  const movePhoto = (from: number, to: number) => {
    setPhotos((current) => {
      if (to < 0 || to >= current.length) return current;
      const next = [...current];
      const [photo] = next.splice(from, 1);
      if (!photo) return current;
      next.splice(to, 0, photo);
      return next.map((item, index) => ({ ...item, orden: index + 1 }));
    });
    setPhotoStatus('Orden de fotografías actualizado. La primera será la portada.');
  };

  const removePhoto = (index: number) => {
    if (isFinalizedLocal && photos.length <= 1) {
      setPhotoError('Una ficha finalizada debe conservar al menos 1 fotografía (puedes reemplazarla).');
      return;
    }
    setPhotos((current) =>
      current
        .filter((_, photoIndex) => photoIndex !== index)
        .map((photo, photoIndex) => ({ ...photo, orden: photoIndex + 1 }))
    );
    setPhotoError(null);
    setPhotoStatus('Fotografía eliminada de esta ficha.');
  };

  const validate = (): InventoryPrioritizationScores | null => {
    const nextErrors: Record<string, string> = {};
    if (!values.sector_codigo) {
      nextErrors.sector_codigo = 'Selecciona una ruta o subruta para la ficha.';
    }
    if (!values.tipo.trim() || values.tipo.trim().length < 2) {
      nextErrors.tipo = 'Selecciona el tipo de registro.';
    }
    if (values.nombre.trim().length < 2) {
      nextErrors.nombre = 'Ingresa un nombre de al menos 2 caracteres.';
    } else if (values.nombre.trim().length > 255) {
      nextErrors.nombre = 'El nombre no puede superar 255 caracteres.';
    }
    if (!values.comuna_codigo) {
      nextErrors.comuna_codigo = 'Selecciona una comuna o corregimiento oficial.';
    }
    if (!gps) {
      nextErrors.gps = 'Lee una ubicación GPS actual antes de guardar la ficha.';
    }
    if (values.responsable_nombre.trim() && values.responsable_nombre.trim().length < 2) {
      nextErrors.responsable_nombre = 'El nombre del responsable debe tener al menos 2 caracteres.';
    }
    if (!isValidOptionalEmail(values.responsable_correo)) {
      nextErrors.responsable_correo = 'Ingresa un correo electrónico válido o déjalo vacío.';
    }
    if (
      (values.rnt_estado === 'tiene_rnt' || values.rnt_estado === 'otra_habilitacion') &&
      !values.rnt.trim()
    ) {
      nextErrors.rnt =
        values.rnt_estado === 'tiene_rnt'
          ? 'Ingresa el número de RNT.'
          : 'Ingresa el número o referencia de habilitación.';
    }

    if (operacion.modalidad_atencion === 'horario_fijo') {
      const activeDays = operacion.dias.filter((d) => d.activo);
      if (activeDays.length === 0) {
        nextErrors['operacion-dias'] =
          'Selecciona al menos un día activo para el horario fijo.';
      } else {
        for (const day of activeDays) {
          const dayLabel = DAYS_OF_WEEK.find((item) => item.key === day.dia)?.label ?? day.dia;
          const dayErr = validateDayTurns(dayLabel, day.turnos);
          if (dayErr) nextErrors[`operacion-dia-${day.dia}`] = dayErr;
        }
      }
    }

    if (photos.length < 1 || photos.length > 5) {
      nextErrors.fotografias = 'Agrega entre 1 y 5 fotografías.';
    }

    const parsed = {} as InventoryPrioritizationScores;
    for (const { key, label } of CRITERIA) {
      const score = parseScoreInput(scoreDraft[key]);
      if (score === null) {
        nextErrors[`score-${key}`] = scoreDraft[key].trim()
          ? `${label}: ingresa un número entre 0 y 5. Usa coma o punto decimal.`
          : `${label}: ingresa una puntuación. El valor 0 es válido.`;
      } else {
        parsed[key] = score;
      }
    }

    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) {
      return null;
    }
    return parsed;
  };

  const buildStructuredFields = () => {
    const selectedTerritory = getTerritorioByCodigo(values.comuna_codigo);
    const selectedNeighborhood = barrios.find((barrio) => barrio.codigo === values.barrio_codigo);
    const routeOption = INVENTORY_ROUTE_OPTIONS.find((opt) => opt.value === values.sector_codigo);
    const resolvedRuta = isEditing
      ? initialRecord?.ruta ?? undefined
      : values.ruta.trim() || routeOption?.ruta || undefined;
    const resolvedSubruta = isEditing
      ? initialRecord?.subruta ?? undefined
      : values.subruta.trim() || routeOption?.subruta || undefined;
    const clearRnt = values.rnt_estado === 'no_aplica' || values.rnt_estado === 'por_verificar';

    const opDetail = buildOperacionPayload(operacion);
    const svcDetail = buildServiciosPayload(servicios);
    const accDetail = buildAccesibilidadPayload(accesibilidad);
    const keepLegacyServicios = Boolean(legacyServicios) && SERVICE_ITEMS.every(({ key }) => servicios[key] === 'sin_verificar');
    const keepLegacyAccesibilidad = Boolean(legacyAccesibilidad) && Object.values(accesibilidad)
      .every(({ estado, observacion }) => estado === 'por_verificar' && !observacion.trim());
    const segDetail = buildSeguridadPayload(seguridadSost);
    const sosDetail = buildSostenibilidadPayload(seguridadSost);
    const acDetail = buildAcuerdosPayload(acuerdos);
    const obsPayload = buildObservationsPayload(obsDraft, isEditing);

    return {
      ruta: resolvedRuta,
      subruta: resolvedSubruta,
      tipo: values.tipo.trim(),
      nombre: values.nombre.trim(),
      descripcion: values.descripcion.trim() || undefined,
      categoria: values.categoria.trim() || undefined,
      direccion: values.direccion.trim() || undefined,
      comuna_codigo: values.comuna_codigo,
      comuna_nombre: selectedTerritory?.nombre,
      barrio_codigo: selectedNeighborhood?.codigo ?? undefined,
      barrio_nombre: selectedNeighborhood?.nombre,
      barrio_vereda_texto: values.barrio_vereda_texto.trim() || undefined,
      contacto_privado: values.contacto_privado.trim() || undefined,
      responsable_nombre: values.responsable_nombre.trim() || undefined,
      responsable_cargo: values.responsable_cargo.trim() || undefined,
      responsable_telefono: values.responsable_telefono.trim() || undefined,
      responsable_correo: values.responsable_correo.trim() || undefined,
      formalidad_estado: values.formalidad_estado,
      rnt_estado: values.rnt_estado,
      rnt: clearRnt ? undefined : values.rnt.trim() || undefined,
      operacion: summarizeOperacion(opDetail),
      operacion_detalle: opDetail,
      servicios: keepLegacyServicios ? legacyServicios : summarizeServicios(svcDetail),
      servicios_detalle: keepLegacyServicios ? undefined : svcDetail,
      accesibilidad: keepLegacyAccesibilidad ? legacyAccesibilidad : summarizeAccesibilidad(accDetail),
      accesibilidad_detalle: keepLegacyAccesibilidad ? undefined : accDetail,
      seguridad: segDetail?.medidas_seguridad || undefined,
      seguridad_detalle: segDetail,
      sostenibilidad: summarizeSostenibilidad(sosDetail),
      sostenibilidad_detalle: sosDetail,
      acuerdos: summarizeAcuerdos(acDetail),
      acuerdos_autorizacion_detalle: acDetail,
      priorizacion_observaciones: obsPayload,
    };
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || processingPhotos || loadingPhotos || savedPhotosLoadFailed) return;
    if (authorError || !author) {
      setSubmitError(authorError ?? 'Inicia sesión institucional para guardar la ficha.');
      return;
    }
    if (initialRecord && !onUpdateRecord) {
      setSubmitError('No está disponible la edición de esta ficha en este momento.');
      return;
    }
    const scores = validate();
    if (!scores || !gps) return;
    setSubmitting(true);
    try {
      const capturadoPorId = captureOwner?.capturado_por_id ?? author.id;
      const capturadoPorNombre = captureOwner?.capturado_por_nombre ?? author.nombre;
      const fields = buildStructuredFields();

      if (initialRecord) {
        const replacedPhotoIds = new Set(
          photos.flatMap((photo) => (photo.replaces_photo_id ? [photo.replaces_photo_id] : []))
        );
        const currentPhotoIds = new Set(photos.map((photo) => photo.id));
        const deletedPhotoIds = initialRecord.fotografias
          .map((photo) => photo.id)
          .filter((id) => !currentPhotoIds.has(id) && !replacedPhotoIds.has(id));
        await onUpdateRecord!({
          id: initialRecord.id,
          codigo: initialRecord.codigo,
          ...fields,
          ruta: initialRecord.ruta ?? null,
          subruta: initialRecord.subruta ?? null,
          sector_codigo: initialRecord.sector_codigo,
          gps,
          priorizacion: scores,
          version_formula: INVENTORY_FORMULA_VERSION,
          capturado_por_id: initialRecord.capturado_por_id,
          capturado_por_nombre: initialRecord.capturado_por_nombre,
          fotografias: photos.map(({ id, orden, blob, isNew, replaces_photo_id }) => ({
            id,
            orden,
            blob,
            ...(isNew ? { isNew: true } : {}),
            ...(replaces_photo_id ? { replaces_photo_id } : {}),
          })),
          fotografias_eliminadas: deletedPhotoIds,
          editor: { id: author.id, nombre: author.nombre, rol: author.rol },
        });
      } else {
        await onSubmitRecord({
          id: initialDraft?.id ?? createUuid(),
          ...fields,
          sector_codigo: values.sector_codigo as InventorySectorCode,
          gps,
          priorizacion: scores,
          version_formula: INVENTORY_FORMULA_VERSION,
          capturado_por_id: capturadoPorId,
          capturado_por_nombre: capturadoPorNombre,
          fotografias: photos.map((photo, index) => ({
            id: photo.id,
            orden: index + 1,
            blob: photo.blob,
          })),
        });
      }
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'No pudimos guardar la ficha en este dispositivo. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!onSaveDraft || submitting || processingPhotos || loadingPhotos || savedPhotosLoadFailed) return;
    if (authorError || !author) {
      setSubmitError(authorError ?? 'Inicia sesión institucional para guardar un borrador.');
      return;
    }
    const nombre = values.nombre.trim();
    if (nombre.length < 2) {
      setErrors((current) => ({
        ...current,
        nombre: 'Ingresa al menos 2 caracteres para guardar el borrador.',
      }));
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const scores = {} as Partial<InventoryPrioritizationScores>;
      for (const { key } of CRITERIA) {
        const parsed = parseScoreInput(scoreDraft[key]);
        if (parsed !== null) scores[key] = parsed;
      }
      const capturadoPorId = captureOwner?.capturado_por_id ?? author.id;
      const capturadoPorNombre = captureOwner?.capturado_por_nombre ?? author.nombre;
      const fields = buildStructuredFields();
      await onSaveDraft({
        id: initialDraft?.id ?? createUuid(),
        ...fields,
        ...(values.sector_codigo ? { sector_codigo: values.sector_codigo } : {}),
        ...(gps ? { gps } : {}),
        ...(Object.keys(scores).length ? { priorizacion: scores } : {}),
        version_formula: INVENTORY_FORMULA_VERSION,
        capturado_por_id: capturadoPorId,
        capturado_por_nombre: capturadoPorNombre,
        fotografias: photos.map((photo, index) => ({
          id: photo.id,
          orden: index + 1,
          blob: photo.blob,
        })),
      });
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'No pudimos guardar el borrador en este dispositivo. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const completedBlocksCount = useMemo(() => {
    let count = 0;
    if (values.sector_codigo && values.tipo && values.nombre.trim().length >= 2) count++;
    if (values.comuna_codigo && gps) count++;
    if (
      values.responsable_nombre.trim() ||
      values.formalidad_estado !== 'por_verificar' ||
      values.rnt_estado !== 'por_verificar'
    ) {
      count++;
    }
    const hasValidFixedDays =
      operacion.modalidad_atencion === 'horario_fijo' &&
      operacion.dias.some((d) => d.activo && !validateDayTurns(d.dia, d.turnos));
    if (
      (operacion.modalidad_atencion === 'horario_fijo' && hasValidFixedDays) ||
      (operacion.modalidad_atencion === 'solo_con_cita' &&
        Boolean(operacion.reserva_canal.trim() || operacion.disponibilidad_cita.trim())) ||
      Boolean(operacion.capacidad.trim() || operacion.tarifa_detalle.trim())
    ) {
      count++;
    }
    if (SERVICE_ITEMS.some(({ key }) => servicios[key] !== 'sin_verificar')) count++;
    if (
      Object.values(accesibilidad).some(
        (item) => item.estado !== 'por_verificar' || Boolean(item.observacion.trim())
      )
    ) {
      count++;
    }
    if (
      seguridadSost.medidas_seguridad.trim() ||
      seguridadSost.manejo_ambiental_residuos.trim() ||
      seguridadSost.restricciones_aplica !== 'por_verificar'
    ) {
      count++;
    }
    if (
      acuerdos.disposicion_participar !== 'por_confirmar' ||
      acuerdos.autorizacion_datos.estado !== 'pendiente' ||
      acuerdos.autorizacion_imagen.estado !== 'pendiente' ||
      acuerdos.acuerdos_notas.trim()
    ) {
      count++;
    }
    if (result !== null) count++;
    if (photos.length >= 1 && photos.length <= 5) count++;
    return count;
  }, [
    values,
    gps,
    operacion,
    servicios,
    accesibilidad,
    seguridadSost,
    acuerdos,
    result,
    photos.length,
  ]);

  const jumpToSection = (sectionId: BlockSectionId) => {
    setActiveSection(sectionId);
    sectionRefs.current[sectionId]?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const syncStatusLabel = (() => {
    const state = initialRecord?.sync_state ?? initialDraft?.sync_state;
    if (isEditing && (!state || state === 'synced')) return 'Sincronizado';
    if (state === 'pending' || state === 'syncing' || state === 'failed') {
      return 'Pendiente de sincronizar';
    }
    return 'Borrador';
  })();

  const syncStatusClasses =
    syncStatusLabel === 'Sincronizado'
      ? 'border-status-synced/30 bg-status-synced-bg text-status-synced'
      : syncStatusLabel === 'Pendiente de sincronizar'
        ? 'border-status-pending/30 bg-status-pending-bg text-status-pending'
        : 'border-border-strong bg-muted text-ink-secondary';

  const displayAuthor =
    captureOwner?.capturado_por_nombre?.trim() ||
    (captureOwner as { creado_por_nombre?: string | null } | null)?.creado_por_nombre?.trim() ||
    author?.nombre ||
    'Sesión institucional requerida';

  const displayTimestamp =
    gps?.fecha_captura ?? captureOwner?.fecha_captura ?? captureOwner?.updated_at ?? null;

  const isLegacyCustomRoute =
    isEditing &&
    Boolean(values.ruta) &&
    !INVENTORY_ROUTE_OPTIONS.some(
      (opt) =>
        opt.value === values.sector_codigo &&
        opt.ruta === values.ruta &&
        opt.subruta === values.subruta
    );

  const isLegacyCustomTipo =
    Boolean(values.tipo) &&
    !(INVENTORY_RECORD_TYPES as readonly string[]).includes(values.tipo);

  const fieldClassName =
    'min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted focus:border-brand-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 md:text-sm';
  const labelClassName = 'mb-1.5 block text-sm font-semibold text-ink-primary';
  const hintClassName = 'mt-1 text-xs leading-relaxed text-ink-secondary';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={!externalModalOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1500] bg-ink-primary/45" />
        <Dialog.Content
          aria-describedby="inventory-form-description"
          onPointerDownOutside={(event) => {
            if ((event.target as HTMLElement | null)?.closest('[role="dialog"]')) {
              event.preventDefault();
            }
          }}
          onFocusOutside={(event) => {
            if ((event.target as HTMLElement | null)?.closest('[role="dialog"]')) {
              event.preventDefault();
            }
          }}
          className="fixed inset-0 z-[1520] flex flex-col bg-surface md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[92dvh] md:w-[calc(100%-32px)] md:max-w-5xl md:-translate-x-1/2 md:-translate-y-1/2 md:overflow-hidden md:rounded-2xl md:shadow-float"
        >
          {/* Header */}
          <div
            className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 md:px-6"
            style={{ paddingTop: 'max(12px, var(--safe-top))' }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Title className="font-display text-lg font-bold tracking-tight text-ink-primary sm:text-xl">
                  {isEditing
                    ? 'Editar ficha de inventario'
                    : initialDraft
                      ? 'Completar borrador de inventario'
                      : 'Nueva ficha de inventario'}
                </Dialog.Title>
                {isEditing &&
                  initialRecord?.codigo &&
                  (!(INVENTORY_SECTOR_CODES as readonly string[]).includes(
                    initialRecord.sector_codigo
                  ) ||
                    author?.rol === 'administrador') && (
                    <span className="inline-flex items-center rounded-full border border-border-subtle bg-muted px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-primary">
                      {initialRecord.codigo}
                    </span>
                  )}
              </div>
              <Dialog.Description
                id="inventory-form-description"
                className="text-xs text-ink-secondary"
              >
                Ficha única A+C · Caracterización territorial y priorización técnica · Medellín y
                Santa Elena
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar ficha de inventario"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Progress Bar + Section Jump Anchors */}
          <div className="shrink-0 border-b border-border-subtle bg-canvas px-4 py-2.5 md:px-6">
            <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
              <span className="font-semibold text-ink-primary">
                Avance de ficha: {completedBlocksCount} de 10 bloques
              </span>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${syncStatusClasses}`}>
                {syncStatusLabel}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Progreso de diligenciamiento de la ficha A+C"
              aria-valuemin={0}
              aria-valuemax={10}
              aria-valuenow={completedBlocksCount}
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-accent transition-all duration-150"
                style={{ width: `${(completedBlocksCount / 10) * 100}%` }}
              />
            </div>
            <nav
              aria-label="Secciones de la ficha A+C"
              className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5"
            >
              {BLOCK_SECTIONS.map((sec) => {
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => jumpToSection(sec.id)}
                    aria-current={isActive ? 'step' : undefined}
                    className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue ${
                      isActive
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border-subtle bg-surface text-ink-secondary hover:bg-muted hover:text-ink-primary'
                    }`}
                  >
                    {sec.shortLabel}
                  </button>
                );
              })}
            </nav>
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto px-4 py-2 md:px-6">
              {authorError && (
                <div
                  role="alert"
                  className="my-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-error/30 bg-status-error-bg px-3.5 py-2.5 text-xs font-semibold text-status-error"
                >
                  <span>{authorError}</span>
                  {!hasCurrentAuthor && onRequestLogin && (
                    <button
                      type="button"
                      onClick={onRequestLogin}
                      className="min-h-11 rounded-full bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover"
                    >
                      Iniciar sesión
                    </button>
                  )}
                </div>
              )}

              {/* BLOQUE 1: Identificación */}
              <section
                id="bloque-1"
                ref={(node) => {
                  sectionRefs.current['bloque-1'] = node;
                }}
                aria-labelledby="inventory-block1-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block1-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    1. Identificación
                  </h2>
                  <p className={hintClassName}>
                    {isEditing
                      ? 'La ruta y el código guardado permanecen bloqueados en esta edición.'
                      : 'Selecciona la ruta territorial y los datos básicos del punto.'}
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-route-select">
                      Ruta / subruta <span aria-hidden="true">*</span>
                    </label>
                    <select
                      id="inventory-route-select"
                      value={isLegacyCustomRoute ? '__legacy__' : values.sector_codigo}
                      onChange={(event) =>
                        handleRouteChange(event.target.value as InventorySectorCode | '')
                      }
                      disabled={isEditing}
                      className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`}
                      aria-required="true"
                      aria-invalid={Boolean(errors.sector_codigo)}
                      aria-describedby={errors.sector_codigo ? 'inventory-route-error' : undefined}
                    >
                      <option value="">Selecciona una ruta o subruta</option>
                      {isLegacyCustomRoute && (
                        <option value="__legacy__">
                          {[values.ruta, values.subruta].filter(Boolean).join(' · ')}
                        </option>
                      )}
                      {INVENTORY_ROUTE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {errors.sector_codigo && (
                      <p
                        id="inventory-route-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.sector_codigo}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-type">
                      Tipo de registro <span aria-hidden="true">*</span>
                    </label>
                    <select
                      id="inventory-type"
                      value={values.tipo}
                      onChange={(event) => setValue('tipo', event.target.value)}
                      className={fieldClassName}
                      aria-required="true"
                      aria-invalid={Boolean(errors.tipo)}
                      aria-describedby={errors.tipo ? 'inventory-type-error' : undefined}
                    >
                      <option value="">Selecciona un tipo de registro</option>
                      {isLegacyCustomTipo && <option value={values.tipo}>{values.tipo}</option>}
                      {INVENTORY_RECORD_TYPES.map((tipoOption) => (
                        <option key={tipoOption} value={tipoOption}>
                          {tipoOption}
                        </option>
                      ))}
                    </select>
                    {errors.tipo && (
                      <p
                        id="inventory-type-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.tipo}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-name">
                      Nombre <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="inventory-name"
                      value={values.nombre}
                      onChange={(event) => setValue('nombre', event.target.value)}
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Nombre del atractivo, escenario o prestador"
                      aria-required="true"
                      aria-invalid={Boolean(errors.nombre)}
                      aria-describedby={errors.nombre ? 'inventory-name-error' : undefined}
                    />
                    {errors.nombre && (
                      <p
                        id="inventory-name-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.nombre}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-category">
                      Categoría
                    </label>
                    <input
                      id="inventory-category"
                      value={values.categoria}
                      onChange={(event) => setValue('categoria', event.target.value)}
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Ej. Patrimonio cultural, recreación, gastronomía"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClassName} htmlFor="inventory-description">
                    Descripción
                  </label>
                  <textarea
                    id="inventory-description"
                    value={values.descripcion}
                    onChange={(event) => setValue('descripcion', event.target.value)}
                    rows={3}
                    maxLength={4000}
                    className={`${fieldClassName} min-h-24 resize-y`}
                    placeholder="Describe el punto, experiencia o servicio observado en campo."
                  />
                </div>
              </section>

              {/* BLOQUE 2: Ubicación */}
              <section
                id="bloque-2"
                ref={(node) => {
                  sectionRefs.current['bloque-2'] = node;
                }}
                aria-labelledby="inventory-block2-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block2-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    2. Ubicación
                  </h2>
                  <p className={hintClassName}>
                    La dirección escrita y las coordenadas GPS son independientes. Editar una no
                    sobrescribe la otra.
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-territory">
                      Comuna o corregimiento <span aria-hidden="true">*</span>
                    </label>
                    <select
                      id="inventory-territory"
                      value={values.comuna_codigo}
                      onChange={(event) => {
                        setValue('comuna_codigo', event.target.value);
                        setValue('barrio_codigo', '');
                      }}
                      className={fieldClassName}
                      aria-required="true"
                      aria-invalid={Boolean(errors.comuna_codigo)}
                      aria-describedby={
                        errors.comuna_codigo ? 'inventory-territory-error' : undefined
                      }
                    >
                      <option value="">Selecciona territorio</option>
                      {COMUNAS_CORREGIMIENTOS.map((item) => (
                        <option key={item.codigo} value={item.codigo}>
                          {item.identifica} · {item.nombre}
                        </option>
                      ))}
                    </select>
                    {errors.comuna_codigo && (
                      <p
                        id="inventory-territory-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.comuna_codigo}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-neighborhood">
                      Barrio oficial
                    </label>
                    <select
                      id="inventory-neighborhood"
                      value={values.barrio_codigo}
                      onChange={(event) => setValue('barrio_codigo', event.target.value)}
                      disabled={!values.comuna_codigo || barrios.length === 0}
                      className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`}
                    >
                      <option value="">
                        {barrios.length
                          ? 'Sin seleccionar'
                          : territorio?.tipo === 'corregimiento'
                            ? 'No aplica barrio urbano'
                            : 'Selecciona territorio primero'}
                      </option>
                      {barrios.map((item) => (
                        <option key={item.codigo} value={item.codigo}>
                          {item.nombre}
                        </option>
                      ))}
                    </select>
                    {territorio?.tipo === 'corregimiento' && barrios.length === 0 && (
                      <p className={hintClassName}>
                        Los corregimientos no tienen barrios urbanos en este catálogo. El campo es
                        opcional y no asignamos veredas ficticias.
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <label className={labelClassName} htmlFor="inventory-rural-reference">
                      Vereda o complemento territorial{' '}
                      <span className="font-normal text-ink-secondary">(opcional)</span>
                    </label>
                    <input
                      id="inventory-rural-reference"
                      value={values.barrio_vereda_texto}
                      onChange={(event) => setValue('barrio_vereda_texto', event.target.value)}
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Nombre de vereda o referencia sectorial reportada en campo"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={labelClassName} htmlFor="inventory-address">
                      Dirección o referencia de acceso
                    </label>
                    <input
                      id="inventory-address"
                      value={values.direccion}
                      onChange={(event) => setValue('direccion', event.target.value)}
                      maxLength={512}
                      className={fieldClassName}
                      placeholder="Escribe la dirección o referencia de llegada observada"
                    />
                  </div>

                  <div className="md:col-span-2 rounded-xl border border-border-subtle bg-canvas p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                          <MapPin className="h-4 w-4 text-brand-cyan" aria-hidden="true" />
                          Ubicación GPS actual <span aria-hidden="true">*</span>
                        </h3>
                        <p className={hintClassName}>
                          WGS84 · lectura directa del dispositivo · no modifica la dirección escrita
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={captureGps}
                        disabled={gpsStatus === 'loading'}
                        aria-required="true"
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-soft px-4 text-sm font-semibold text-accent hover:bg-accent-soft/75 disabled:opacity-60"
                      >
                        {gpsStatus === 'loading' ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : gps ? (
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Crosshair className="h-4 w-4" aria-hidden="true" />
                        )}
                        {gpsStatus === 'loading'
                          ? 'Leyendo GPS…'
                          : gps
                            ? 'Recapturar GPS'
                            : 'Leer ubicación GPS'}
                      </button>
                    </div>
                    {gps && (
                      <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-xs tabular-nums">
                        <dt className="text-ink-secondary">Latitud WGS84</dt>
                        <dd className="text-right font-mono font-semibold text-ink-primary">
                          {gps.latitud.toFixed(6)}°
                        </dd>
                        <dt className="text-ink-secondary">Longitud WGS84</dt>
                        <dd className="text-right font-mono font-semibold text-ink-primary">
                          {gps.longitud.toFixed(6)}°
                        </dd>
                        <dt className="text-ink-secondary">Precisión leída</dt>
                        <dd className="text-right font-mono font-semibold text-ink-primary">
                          ±{gps.precision_gps} m
                        </dd>
                        <dt className="text-ink-secondary">Método</dt>
                        <dd className="text-right font-semibold text-ink-primary">
                          Web Geolocation API
                        </dd>
                        <dt className="text-ink-secondary">Hora de lectura</dt>
                        <dd className="text-right font-semibold text-ink-primary">
                          {new Date(gps.fecha_captura).toLocaleString('es-CO')}
                        </dd>
                      </dl>
                    )}
                    {(gpsError || errors.gps) && (
                      <p role="alert" className="mt-3 text-xs font-semibold text-status-error">
                        {gpsError || errors.gps}
                      </p>
                    )}
                    {gpsStatus === 'success' && gps && (
                      <p role="status" className="mt-3 text-xs font-semibold text-status-synced">
                        Ubicación actual leída desde el dispositivo.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* BLOQUE 3: Responsable y formalidad */}
              <section
                id="bloque-3"
                ref={(node) => {
                  sectionRefs.current['bloque-3'] = node;
                }}
                aria-labelledby="inventory-block3-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block3-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    3. Responsable y formalidad
                  </h2>
                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-ink-secondary">
                    <ShieldCheck
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-purple"
                      aria-hidden="true"
                    />
                    <span>
                      Contacto privado del lugar o actor evaluado (uso institucional interno; no se
                      publica en el mapa ni reemplaza a quien diligencia esta ficha).
                    </span>
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-resp-name">
                      Nombre del responsable o contacto
                    </label>
                    <input
                      id="inventory-resp-name"
                      value={values.responsable_nombre}
                      onChange={(event) => setValue('responsable_nombre', event.target.value)}
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Nombre completo de contacto en el lugar"
                      aria-invalid={Boolean(errors.responsable_nombre)}
                      aria-describedby={
                        errors.responsable_nombre ? 'inventory-resp-name-error' : undefined
                      }
                    />
                    {errors.responsable_nombre && (
                      <p
                        id="inventory-resp-name-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.responsable_nombre}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-resp-cargo">
                      Cargo o rol
                    </label>
                    <input
                      id="inventory-resp-cargo"
                      value={values.responsable_cargo}
                      onChange={(event) => setValue('responsable_cargo', event.target.value)}
                      maxLength={150}
                      className={fieldClassName}
                      placeholder="Ej. Propietario, administrador, guía líder"
                    />
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-resp-phone">
                      Teléfono
                    </label>
                    <input
                      id="inventory-resp-phone"
                      type="tel"
                      value={values.responsable_telefono}
                      onChange={(event) => setValue('responsable_telefono', event.target.value)}
                      maxLength={64}
                      className={fieldClassName}
                      placeholder="Número de contacto privado"
                    />
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-resp-email">
                      Correo electrónico
                    </label>
                    <input
                      id="inventory-resp-email"
                      type="email"
                      value={values.responsable_correo}
                      onChange={(event) => setValue('responsable_correo', event.target.value)}
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="contacto@ejemplo.org"
                      aria-invalid={Boolean(errors.responsable_correo)}
                      aria-describedby={
                        errors.responsable_correo ? 'inventory-resp-email-error' : undefined
                      }
                    />
                    {errors.responsable_correo && (
                      <p
                        id="inventory-resp-email-error"
                        role="alert"
                        className="mt-1 text-xs font-semibold text-status-error"
                      >
                        {errors.responsable_correo}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-formalidad">
                      Estado de formalidad
                    </label>
                    <select
                      id="inventory-formalidad"
                      value={values.formalidad_estado}
                      onChange={(event) =>
                        setValue(
                          'formalidad_estado',
                          event.target.value as InventoryFormalidadEstado
                        )
                      }
                      className={fieldClassName}
                    >
                      {FORMALIDAD_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="inventory-rnt-estado">
                      Estado de RNT / habilitación
                    </label>
                    <select
                      id="inventory-rnt-estado"
                      value={values.rnt_estado}
                      onChange={(event) =>
                        handleRntEstadoChange(event.target.value as InventoryRntEstado)
                      }
                      className={fieldClassName}
                    >
                      {RNT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(values.rnt_estado === 'tiene_rnt' ||
                    values.rnt_estado === 'otra_habilitacion') && (
                    <div className="md:col-span-2">
                      <label className={labelClassName} htmlFor="inventory-rnt">
                        {values.rnt_estado === 'tiene_rnt'
                          ? 'Número de RNT'
                          : 'Número de habilitación'}{' '}
                        <span aria-hidden="true">*</span>
                      </label>
                      <input
                        id="inventory-rnt"
                        value={values.rnt}
                        onChange={(event) => setValue('rnt', event.target.value)}
                        maxLength={120}
                        className={fieldClassName}
                        placeholder={
                          values.rnt_estado === 'tiene_rnt'
                            ? 'Ingresa el número oficial de RNT'
                            : 'Ingresa la habilitación o registro reportado'
                        }
                        aria-required="true"
                        aria-invalid={Boolean(errors.rnt)}
                        aria-describedby={errors.rnt ? 'inventory-rnt-error' : undefined}
                      />
                      {errors.rnt && (
                        <p
                          id="inventory-rnt-error"
                          role="alert"
                          className="mt-1 text-xs font-semibold text-status-error"
                        >
                          {errors.rnt}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* BLOQUE 4: Operación */}
              <section
                id="bloque-4"
                ref={(node) => {
                  sectionRefs.current['bloque-4'] = node;
                }}
                aria-labelledby="inventory-block4-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block4-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    4. Operación
                  </h2>
                  <p className={hintClassName}>
                    Registra la modalidad de atención, horarios por día, reserva previa, capacidad
                    y tarifa.
                  </p>
                </div>

                <fieldset className="space-y-2">
                  <legend className={labelClassName}>Modalidad de atención</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['horario_fijo', 'Horario fijo'],
                        ['solo_con_cita', 'Solo con cita'],
                        ['por_confirmar', 'Por confirmar'],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        htmlFor={`op-mod-${value}`}
                        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition ${
                          operacion.modalidad_atencion === value
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                        }`}
                      >
                        <input
                          id={`op-mod-${value}`}
                          type="radio"
                          name="operacion-modalidad"
                          value={value}
                          checked={operacion.modalidad_atencion === value}
                          onChange={() => {
                            setOperacion((current) => ({ ...current, modalidad_atencion: value }));
                            clearError('operacion-dias');
                          }}
                          className="h-4 w-4 accent-accent"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {operacion.modalidad_atencion === 'por_confirmar' && (
                  <p
                    role="status"
                    className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs font-semibold text-ink-secondary"
                  >
                    Canal u horario no conocido no equivale a cerrado.
                  </p>
                )}

                {operacion.modalidad_atencion === 'horario_fijo' && (
                  <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        Días y turnos de atención
                      </span>
                      <button
                        type="button"
                        onClick={activateAllDays}
                        className="min-h-11 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-accent hover:bg-accent-soft"
                      >
                        Todos los días
                      </button>
                    </div>

                    {errors['operacion-dias'] && (
                      <p role="alert" className="text-xs font-semibold text-status-error">
                        {errors['operacion-dias']}
                      </p>
                    )}

                    <div className="divide-y divide-border-subtle">
                      {DAYS_OF_WEEK.map(({ key, label }) => {
                        const dayState = operacion.dias.find((d) => d.dia === key) ?? {
                          dia: key,
                          activo: false,
                          turnos: [],
                        };
                        const dayError = errors[`operacion-dia-${key}`];
                        const liveError = dayState.activo
                          ? (() => {
                              const filled = (dayState.turnos ?? []).filter(
                                (t) => t.inicio.trim() && t.fin.trim()
                              );
                              if (!filled.length) return null;
                              return validateDayTurns(label, filled);
                            })()
                          : null;
                        const shownError = dayError || liveError;

                        return (
                          <div key={key} className="py-2.5">
                            <label
                              htmlFor={`op-day-${key}`}
                              className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink-primary"
                            >
                              <input
                                id={`op-day-${key}`}
                                type="checkbox"
                                checked={dayState.activo}
                                onChange={(event) => toggleDayActive(key, event.target.checked)}
                                className="h-4 w-4 rounded border-border-strong accent-accent"
                              />
                              <span>{label}</span>
                            </label>

                            {dayState.activo && (
                              <fieldset
                                aria-label={`Horario de ${label}`}
                                className="mt-2 space-y-2 pl-6"
                              >
                                {(dayState.turnos ?? []).map((turno, tIndex) => (
                                  <div
                                    key={`${key}-t-${tIndex}`}
                                    className="flex flex-wrap items-end gap-2"
                                  >
                                    <div>
                                      <label
                                        htmlFor={`op-day-${key}-t${tIndex}-start`}
                                        className="mb-1 block text-xs font-medium text-ink-secondary"
                                      >
                                        Hora de inicio turno {tIndex + 1}
                                      </label>
                                      <input
                                        id={`op-day-${key}-t${tIndex}-start`}
                                        type="time"
                                        value={turno.inicio}
                                        onChange={(event) =>
                                          updateDayTurn(key, tIndex, 'inicio', event.target.value)
                                        }
                                        aria-invalid={Boolean(shownError)}
                                        className="min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-base text-ink-primary md:text-sm"
                                      />
                                    </div>
                                    <div>
                                      <label
                                        htmlFor={`op-day-${key}-t${tIndex}-end`}
                                        className="mb-1 block text-xs font-medium text-ink-secondary"
                                      >
                                        Hora de fin turno {tIndex + 1}
                                      </label>
                                      <input
                                        id={`op-day-${key}-t${tIndex}-end`}
                                        type="time"
                                        value={turno.fin}
                                        onChange={(event) =>
                                          updateDayTurn(key, tIndex, 'fin', event.target.value)
                                        }
                                        aria-invalid={Boolean(shownError)}
                                        className="min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-base text-ink-primary md:text-sm"
                                      />
                                    </div>
                                    {(dayState.turnos?.length ?? 0) > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeDayTurn(key, tIndex)}
                                        aria-label={`Quitar turno ${tIndex + 1} de ${label}`}
                                        className="min-h-11 rounded-full border border-status-error/30 px-3 text-xs font-semibold text-status-error hover:bg-status-error-bg"
                                      >
                                        Quitar turno
                                      </button>
                                    )}
                                  </div>
                                ))}

                                <div className="flex flex-wrap gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => addDayTurn(key)}
                                    aria-label={`Agregar segundo turno para ${label}`}
                                    className="min-h-11 rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold text-ink-primary hover:bg-muted"
                                  >
                                    {(dayState.turnos?.length ?? 0) >= 2
                                      ? 'Agregar otro turno'
                                      : 'Agregar segundo turno'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => replicateScheduleToCheckedDays(key)}
                                    aria-label={`Replicar horario a días marcados desde ${label}`}
                                    className="min-h-11 rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold text-accent hover:bg-accent-soft"
                                  >
                                    Replicar horario a días marcados
                                  </button>
                                </div>

                                {shownError && (
                                  <p
                                    role="alert"
                                    className="text-xs font-semibold text-status-error"
                                  >
                                    {shownError}
                                  </p>
                                )}
                              </fieldset>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {operacion.modalidad_atencion === 'horario_fijo' && (
                  <fieldset className="space-y-2">
                    <legend className={labelClassName}>¿Requiere reserva previa?</legend>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ['si', 'Sí'],
                          ['no', 'No'],
                          ['por_confirmar', 'Por confirmar'],
                        ] as const
                      ).map(([val, lbl]) => (
                        <label
                          key={val}
                          htmlFor={`op-reserva-${val}`}
                          className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold ${
                            operacion.reserva_previa === val
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                          }`}
                        >
                          <input
                            id={`op-reserva-${val}`}
                            type="radio"
                            name="operacion-reserva-previa"
                            value={val}
                            checked={operacion.reserva_previa === val}
                            onChange={() =>
                              setOperacion((current) => ({ ...current, reserva_previa: val }))
                            }
                            className="h-4 w-4 accent-accent"
                          />
                          <span>
                            <span className="sr-only">¿Requiere reserva previa? · </span>
                            {lbl}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  {operacion.modalidad_atencion !== 'por_confirmar' && (
                    <div>
                      <label className={labelClassName} htmlFor="op-reserva-canal">
                        Canal o instrucciones de reserva
                      </label>
                      <input
                        id="op-reserva-canal"
                        value={operacion.reserva_canal}
                        onChange={(event) =>
                          setOperacion((current) => ({
                            ...current,
                            reserva_canal: event.target.value,
                          }))
                        }
                        maxLength={500}
                        className={fieldClassName}
                        placeholder="Ej. WhatsApp, taquilla presencial o sitio web"
                      />
                    </div>
                  )}

                  {operacion.modalidad_atencion === 'solo_con_cita' && (
                    <div>
                      <label className={labelClassName} htmlFor="op-disponibilidad-cita">
                        Disponibilidad habitual (si se conoce)
                      </label>
                      <input
                        id="op-disponibilidad-cita"
                        value={operacion.disponibilidad_cita}
                        onChange={(event) =>
                          setOperacion((current) => ({
                            ...current,
                            disponibilidad_cita: event.target.value,
                          }))
                        }
                        maxLength={500}
                        className={fieldClassName}
                        placeholder="Ej. Fines de semana o grupos bajo programación"
                      />
                    </div>
                  )}

                  <div>
                    <label className={labelClassName} htmlFor="op-capacidad">
                      Capacidad aproximada
                    </label>
                    <input
                      id="op-capacidad"
                      value={operacion.capacidad}
                      onChange={(event) =>
                        setOperacion((current) => ({ ...current, capacidad: event.target.value }))
                      }
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Ej. 25 personas por recorrido"
                    />
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="op-duracion">
                      Duración estimada del recorrido o visita
                    </label>
                    <input
                      id="op-duracion"
                      value={operacion.duracion_recorrido}
                      onChange={(event) =>
                        setOperacion((current) => ({
                          ...current,
                          duracion_recorrido: event.target.value,
                        }))
                      }
                      maxLength={255}
                      className={fieldClassName}
                      placeholder="Ej. 90 minutos"
                    />
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="op-tarifa-tipo">
                      Tipo de tarifa
                    </label>
                    <select
                      id="op-tarifa-tipo"
                      value={operacion.tarifa_tipo}
                      onChange={(event) =>
                        setOperacion((current) => ({
                          ...current,
                          tarifa_tipo: event.target.value as InventoryTarifaTipo,
                        }))
                      }
                      className={fieldClassName}
                    >
                      <option value="por_confirmar">Por confirmar</option>
                      <option value="gratuito">Gratuito</option>
                      <option value="con_costo">Con costo</option>
                      <option value="no_aplica">No aplica</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="op-tarifa-detalle">
                      Detalle de tarifa o condiciones
                    </label>
                    <input
                      id="op-tarifa-detalle"
                      value={operacion.tarifa_detalle}
                      onChange={(event) =>
                        setOperacion((current) => ({
                          ...current,
                          tarifa_detalle: event.target.value,
                        }))
                      }
                      maxLength={500}
                      className={fieldClassName}
                      placeholder="Valor aproximado, rangos o condiciones"
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClassName} htmlFor="op-observaciones">
                    Observaciones de operación
                  </label>
                  <textarea
                    id="op-observaciones"
                    value={operacion.observaciones}
                    onChange={(event) =>
                      setOperacion((current) => ({
                        ...current,
                        observaciones: event.target.value,
                      }))
                    }
                    rows={2}
                    maxLength={2000}
                    className={`${fieldClassName} min-h-20 resize-y`}
                    placeholder="Condiciones especiales, estacionalidad o notas operativas"
                  />
                </div>
              </section>

              {/* BLOQUE 5: Servicios */}
              <section
                id="bloque-5"
                ref={(node) => {
                  sectionRefs.current['bloque-5'] = node;
                }}
                aria-labelledby="inventory-block5-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block5-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    5. Servicios
                  </h2>
                  <p className={hintClassName}>
                    Indica si el punto ofrece cada servicio. Si no pudo validarse en campo,
                    conserva Sin verificar.
                  </p>
                </div>
                <div className="divide-y divide-border-subtle">
                  {SERVICE_ITEMS.map(({ key, label }) => (
                    <fieldset key={key} className="py-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <legend className="text-sm font-semibold text-ink-primary">{label}</legend>
                        <div className="flex flex-wrap gap-2">
                          {SERVICE_STATES.map((opt) => (
                            <label
                              key={opt.value}
                              htmlFor={`svc-${key}-${opt.value}`}
                              className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                                servicios[key] === opt.value
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                              }`}
                            >
                              <input
                                id={`svc-${key}-${opt.value}`}
                                type="radio"
                                name={`svc-${key}`}
                                value={opt.value}
                                checked={servicios[key] === opt.value}
                                onChange={() =>
                                  setServicios((current) => ({
                                    ...current,
                                    [key]: opt.value,
                                    ...(key === 'otros' && opt.value !== 'ofrece'
                                      ? { otros_detalle: '' }
                                      : {}),
                                  }))
                                }
                                className="h-4 w-4 accent-accent"
                              />
                              <span>
                                <span className="sr-only">{label} · </span>
                                {opt.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </fieldset>
                  ))}
                </div>
                {servicios.otros === 'ofrece' && (
                  <div>
                    <label className={labelClassName} htmlFor="svc-otros-detalle">
                      Detalle de otros servicios
                    </label>
                    <input
                      id="svc-otros-detalle"
                      value={servicios.otros_detalle}
                      onChange={(event) =>
                        setServicios((current) => ({
                          ...current,
                          otros_detalle: event.target.value,
                        }))
                      }
                      maxLength={1000}
                      className={fieldClassName}
                      placeholder="Especifica qué otros servicios ofrece"
                    />
                  </div>
                )}
              </section>

              {/* BLOQUE 6: Accesibilidad e idioma */}
              <section
                id="bloque-6"
                ref={(node) => {
                  sectionRefs.current['bloque-6'] = node;
                }}
                aria-labelledby="inventory-block6-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block6-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    6. Accesibilidad e idioma
                  </h2>
                  <p className={hintClassName}>
                    Cada criterio es independiente. Tener material en inglés no implica contar con
                    guianza en inglés.
                  </p>
                </div>

                <div className="divide-y divide-border-subtle">
                  {(
                    [
                      {
                        key: 'movilidad_reducida',
                        label: 'Movilidad reducida',
                        obsLabel: 'Observación de movilidad reducida',
                        options: BASE_ACCESSIBILITY_STATES,
                      },
                      {
                        key: 'senalizacion',
                        label: 'Señalización física e informativa',
                        obsLabel: 'Observación de señalización',
                        options: BASE_ACCESSIBILITY_STATES,
                      },
                      {
                        key: 'material_ingles',
                        label: 'Material escrito o informativo en inglés',
                        obsLabel: 'Observación de material en inglés',
                        options: BASE_ACCESSIBILITY_STATES,
                      },
                      {
                        key: 'atencion_oral_ingles',
                        label: 'Atención oral en inglés',
                        obsLabel: 'Observación de atención oral en inglés',
                        options: LANGUAGE_ACCESSIBILITY_STATES,
                      },
                      {
                        key: 'guianza_ingles',
                        label: 'Guianza en inglés',
                        obsLabel: 'Observación de guianza en inglés',
                        options: LANGUAGE_ACCESSIBILITY_STATES,
                      },
                    ] as const
                  ).map(({ key, label, obsLabel, options }) => (
                    <fieldset key={key} className="space-y-3 py-4">
                      <legend className="text-sm font-semibold text-ink-primary">{label}</legend>
                      <div className="flex flex-wrap gap-2">
                        {options.map((opt) => (
                          <label
                            key={opt.value}
                            htmlFor={`acc-${key}-${opt.value}`}
                            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                              accesibilidad[key].estado === opt.value
                                ? 'border-accent bg-accent-soft text-accent'
                                : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                            }`}
                          >
                            <input
                              id={`acc-${key}-${opt.value}`}
                              type="radio"
                              name={`acc-${key}`}
                              value={opt.value}
                              checked={accesibilidad[key].estado === opt.value}
                              onChange={() =>
                                setAccesibilidad((current) => ({
                                  ...current,
                                  [key]: { ...current[key], estado: opt.value },
                                }))
                              }
                              className="h-4 w-4 accent-accent"
                            />
                            <span>
                              <span className="sr-only">{label} · </span>
                              {opt.label}
                            </span>
                          </label>
                        ))}
                      </div>
                      <div>
                        <label
                          htmlFor={`acc-${key}-obs`}
                          className="mb-1 block text-xs font-medium text-ink-secondary"
                        >
                          {obsLabel} (opcional)
                        </label>
                        <input
                          id={`acc-${key}-obs`}
                          value={accesibilidad[key].observacion}
                          onChange={(event) =>
                            setAccesibilidad((current) => ({
                              ...current,
                              [key]: { ...current[key], observacion: event.target.value },
                            }))
                          }
                          maxLength={500}
                          className={fieldClassName}
                          placeholder="Barreras, apoyos físicos o condiciones de disponibilidad"
                        />
                      </div>
                    </fieldset>
                  ))}
                </div>
              </section>

              {/* BLOQUE 7: Seguridad y sostenibilidad */}
              <section
                id="bloque-7"
                ref={(node) => {
                  sectionRefs.current['bloque-7'] = node;
                }}
                aria-labelledby="inventory-block7-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block7-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    7. Seguridad y sostenibilidad
                  </h2>
                  <p className={hintClassName}>
                    Registra medidas de seguridad observadas, manejo ambiental y restricciones
                    territoriales o patrimoniales.
                  </p>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className={labelClassName} htmlFor="seg-medidas">
                      Medidas de seguridad
                    </label>
                    <textarea
                      id="seg-medidas"
                      value={seguridadSost.medidas_seguridad}
                      onChange={(event) =>
                        setSeguridadSost((current) => ({
                          ...current,
                          medidas_seguridad: event.target.value,
                        }))
                      }
                      rows={3}
                      maxLength={2000}
                      className={`${fieldClassName} min-h-24 resize-y`}
                      placeholder="Botiquín, señalización de emergencia, iluminación o condiciones del entorno"
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="sos-manejo">
                      Manejo ambiental y de residuos
                    </label>
                    <textarea
                      id="sos-manejo"
                      value={seguridadSost.manejo_ambiental_residuos}
                      onChange={(event) =>
                        setSeguridadSost((current) => ({
                          ...current,
                          manejo_ambiental_residuos: event.target.value,
                        }))
                      }
                      rows={3}
                      maxLength={2000}
                      className={`${fieldClassName} min-h-24 resize-y`}
                      placeholder="Puntos ecológicos, uso eficiente de agua/energía o prácticas sostenibles"
                    />
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className={labelClassName} htmlFor="sos-restricciones-aplica">
                        Restricciones territoriales o patrimoniales
                      </label>
                      <select
                        id="sos-restricciones-aplica"
                        value={seguridadSost.restricciones_aplica}
                        onChange={(event) => {
                          const val = event.target.value as InventoryRestriccionesEstado;
                          setSeguridadSost((current) => ({
                            ...current,
                            restricciones_aplica: val,
                            restricciones_detalle:
                              val === 'aplica' ? current.restricciones_detalle : '',
                          }));
                        }}
                        className={fieldClassName}
                      >
                        <option value="por_verificar">Por verificar</option>
                        <option value="aplica">Aplica</option>
                        <option value="no_aplica">No aplica</option>
                      </select>
                    </div>
                    {seguridadSost.restricciones_aplica === 'aplica' && (
                      <div>
                        <label className={labelClassName} htmlFor="sos-restricciones-detalle">
                          Detalle de restricciones rurales o patrimoniales
                        </label>
                        <textarea
                          id="sos-restricciones-detalle"
                          value={seguridadSost.restricciones_detalle}
                          onChange={(event) =>
                            setSeguridadSost((current) => ({
                              ...current,
                              restricciones_detalle: event.target.value,
                            }))
                          }
                          rows={2}
                          maxLength={2000}
                          className={`${fieldClassName} min-h-20 resize-y`}
                          placeholder="Reserva, uso de suelo rural, capacidad de carga o protección patrimonial"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* BLOQUE 8: Acuerdos y autorización */}
              <section
                id="bloque-8"
                ref={(node) => {
                  sectionRefs.current['bloque-8'] = node;
                }}
                aria-labelledby="inventory-block8-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block8-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    8. Acuerdos y autorización
                  </h2>
                  <p className={hintClassName}>
                    Texto provisional pendiente de aprobación jurídica (uso en piloto/pruebas). No se
                    captura firma manuscrita en esta ficha.
                  </p>
                  <button
                    type="button"
                    aria-expanded={termsExpanded}
                    onClick={() => setTermsExpanded((v) => !v)}
                    className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-accent underline underline-offset-2"
                  >
                    {termsExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        Ocultar texto provisional de autorización
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        Consultar texto provisional de autorización
                      </>
                    )}
                  </button>
                  {termsExpanded && (
                    <p className="mt-2 border-l-2 border-border-strong pl-3 text-xs leading-relaxed text-ink-secondary">
                      {CURRENT_CONSENT_TERMS.text}
                    </p>
                  )}
                </div>

                <fieldset className="space-y-2">
                  <legend className={labelClassName}>Disposición a participar en la ruta</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['si', 'Sí'],
                        ['no', 'No'],
                        ['por_confirmar', 'Por confirmar'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <label
                        key={val}
                        htmlFor={`acu-disp-${val}`}
                        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold ${
                          acuerdos.disposicion_participar === val
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                        }`}
                      >
                        <input
                          id={`acu-disp-${val}`}
                          type="radio"
                          name="acuerdos-disposicion"
                          value={val}
                          checked={acuerdos.disposicion_participar === val}
                          onChange={() =>
                            setAcuerdos((current) => ({ ...current, disposicion_participar: val }))
                          }
                          className="h-4 w-4 accent-accent"
                        />
                        <span>
                          <span className="sr-only">Disposición a participar · </span>
                          {lbl}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <label className={labelClassName} htmlFor="acu-notas">
                    Notas de acuerdos o compromisos
                  </label>
                  <textarea
                    id="acu-notas"
                    value={acuerdos.acuerdos_notas}
                    onChange={(event) =>
                      setAcuerdos((current) => ({ ...current, acuerdos_notas: event.target.value }))
                    }
                    rows={2}
                    maxLength={2000}
                    className={`${fieldClassName} min-h-20 resize-y`}
                    placeholder="Acuerdos preliminares o condiciones manifestadas en campo"
                  />
                </div>

                {(
                  [
                    {
                      key: 'autorizacion_datos',
                      title: 'Autorización de datos',
                      prefix: 'auth-datos',
                    },
                    {
                      key: 'autorizacion_imagen',
                      title: 'Autorización de imagen',
                      prefix: 'auth-imagen',
                    },
                  ] as const
                ).map(({ key, title, prefix }) => (
                  <fieldset
                    key={key}
                    className="space-y-3 rounded-xl border border-border-subtle bg-canvas p-3.5"
                  >
                    <legend className="px-1 text-sm font-semibold text-ink-primary">{title}</legend>
                    <div className="flex flex-wrap gap-2">
                      {AUTHORIZATION_STATES.map((opt) => (
                        <label
                          key={opt.value}
                          htmlFor={`${prefix}-${opt.value}`}
                          className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                            acuerdos[key].estado === opt.value
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
                          }`}
                        >
                          <input
                            id={`${prefix}-${opt.value}`}
                            type="radio"
                            name={prefix}
                            value={opt.value}
                            checked={acuerdos[key].estado === opt.value}
                            onChange={() =>
                              setAcuerdos((current) => ({
                                ...current,
                                [key]: { ...current[key], estado: opt.value },
                              }))
                            }
                            className="h-4 w-4 accent-accent"
                          />
                          <span>
                            <span className="sr-only">{title} · </span>
                            {opt.label}
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`${prefix}-alcance`}
                          className="mb-1 block text-xs font-medium text-ink-secondary"
                        >
                          Alcance ({title.toLowerCase()})
                        </label>
                        <input
                          id={`${prefix}-alcance`}
                          value={acuerdos[key].alcance}
                          onChange={(event) =>
                            setAcuerdos((current) => ({
                              ...current,
                              [key]: { ...current[key], alcance: event.target.value },
                            }))
                          }
                          maxLength={500}
                          className={fieldClassName}
                          placeholder="Alcance autorizado o notas"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${prefix}-version`}
                          className="mb-1 block text-xs font-medium text-ink-secondary"
                        >
                          Versión del texto ({title.toLowerCase()})
                        </label>
                        <input
                          id={`${prefix}-version`}
                          value={acuerdos[key].version}
                          onChange={(event) =>
                            setAcuerdos((current) => ({
                              ...current,
                              [key]: { ...current[key], version: event.target.value },
                            }))
                          }
                          maxLength={64}
                          className={fieldClassName}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${prefix}-fecha`}
                          className="mb-1 block text-xs font-medium text-ink-secondary"
                        >
                          Fecha ({title.toLowerCase()})
                        </label>
                        <input
                          id={`${prefix}-fecha`}
                          type="date"
                          value={acuerdos[key].fecha}
                          onChange={(event) =>
                            setAcuerdos((current) => ({
                              ...current,
                              [key]: { ...current[key], fecha: event.target.value },
                            }))
                          }
                          className={fieldClassName}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${prefix}-evidencia`}
                          className="mb-1 block text-xs font-medium text-ink-secondary"
                        >
                          Referencia de evidencia ({title.toLowerCase()})
                        </label>
                        <input
                          id={`${prefix}-evidencia`}
                          value={acuerdos[key].evidencia_ref}
                          onChange={(event) =>
                            setAcuerdos((current) => ({
                              ...current,
                              [key]: { ...current[key], evidencia_ref: event.target.value },
                            }))
                          }
                          maxLength={500}
                          className={fieldClassName}
                          placeholder="Ej. Acta física, correo o registro verbal"
                        />
                      </div>
                    </div>
                  </fieldset>
                ))}
              </section>

              {/* BLOQUE 9: Priorización completa (Anexo C) */}
              <section
                id="bloque-9"
                ref={(node) => {
                  sectionRefs.current['bloque-9'] = node;
                }}
                aria-labelledby="inventory-block9-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block9-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    9. Priorización completa (Anexo C)
                  </h2>
                  <p className={hintClassName}>
                    Puntúa los 7 criterios de 0 a 5 (0 es válido; usa coma o punto decimal). Las
                    observaciones por criterio son opcionales.
                  </p>
                </div>

                <div className="divide-y divide-border-subtle border-y border-border-subtle">
                  {CRITERIA.map(({ key, label, help }) => {
                    const weight = INVENTORY_PRIORITIZATION_WEIGHTS[key];
                    const rawVal = scoreDraft[key];
                    const parsedVal = parseScoreInput(rawVal);
                    const subtotal =
                      parsedVal !== null ? computeCriterionSubtotal(key, parsedVal) : null;
                    const errorId = `inventory-score-error-${key}`;
                    const helpId = `inventory-score-help-${key}`;
                    const hasError = Boolean(errors[`score-${key}`]);

                    return (
                      <div key={key} className="space-y-3 py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`inventory-score-${key}`}
                            className="text-sm font-semibold text-ink-primary"
                          >
                            {label}
                          </label>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold text-ink-secondary">
                              {weight} %
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-ink-primary">
                              {subtotal !== null
                                ? `Subtotal: ${subtotal.toLocaleString('es-CO', {
                                    maximumFractionDigits: 4,
                                  })} / ${weight}`
                                : rawVal.trim()
                                  ? 'Valor fuera de rango'
                                  : 'Sin diligenciar'}
                            </span>
                          </div>
                        </div>

                        <div className="grid gap-3 md:grid-cols-[160px_minmax(0,1fr)]">
                          <div>
                            <input
                              id={`inventory-score-${key}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={rawVal}
                              onChange={(event) => {
                                const val = event.target.value;
                                setScoreDraft((current) => ({ ...current, [key]: val }));
                                clearError(`score-${key}`);
                              }}
                              aria-label={`${label}, de 0 a 5`}
                              aria-required="true"
                              aria-invalid={hasError}
                              aria-describedby={hasError ? `${helpId} ${errorId}` : helpId}
                              className={fieldClassName}
                              placeholder="0–5"
                            />
                            <p id={helpId} className="mt-1 text-xs leading-relaxed text-ink-secondary">
                              {help}
                            </p>
                            {hasError && (
                              <p
                                id={errorId}
                                role="alert"
                                className="mt-1 text-xs font-semibold text-status-error"
                              >
                                {errors[`score-${key}`]}
                              </p>
                            )}
                          </div>
                          <div>
                            <label
                              htmlFor={`inventory-obs-${key}`}
                              className="mb-1 block text-xs font-medium text-ink-secondary"
                            >
                              Observación de {label} (opcional)
                            </label>
                            <textarea
                              id={`inventory-obs-${key}`}
                              value={obsDraft[key]}
                              onChange={(event) =>
                                setObsDraft((current) => ({
                                  ...current,
                                  [key]: event.target.value,
                                }))
                              }
                              rows={2}
                              maxLength={1000}
                              className={`${fieldClassName} min-h-20 resize-y`}
                              placeholder="Justificación o hallazgo de campo (opcional)"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  aria-live="polite"
                  aria-atomic="true"
                  className="rounded-xl border border-accent/30 bg-accent-soft p-4"
                >
                  {result ? (
                    <>
                      <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                        Resultado preliminar en vivo (Anexo C)
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                        {result.puntaje_total.toLocaleString('es-CO', {
                          maximumFractionDigits: 12,
                        })}
                        <span className="ml-1 text-sm font-semibold text-ink-secondary">
                          / 100
                        </span>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">
                        {classificationLabel(result.clasificacion)}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {classificationRecommendation(result.clasificacion)}
                      </p>
                      <p className="mt-2 text-[11px] leading-relaxed text-ink-secondary">
                        Calculado antes de redondear · fórmula {result.version_formula}. Resultado
                        definitivo calculado en el servidor.
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-medium text-ink-secondary">
                      Sin clasificación final hasta completar los 7 criterios.
                    </p>
                  )}
                </div>
              </section>

              {/* BLOQUE 10: Fotos (1-5) y cierre */}
              <section
                id="bloque-10"
                ref={(node) => {
                  sectionRefs.current['bloque-10'] = node;
                }}
                aria-labelledby="inventory-block10-heading"
                className="space-y-4 py-5"
              >
                <div>
                  <h2
                    id="inventory-block10-heading"
                    className="font-display text-base font-semibold text-ink-primary"
                  >
                    10. Fotos y cierre <span aria-hidden="true">*</span>
                  </h2>
                  <p className={hintClassName}>
                    {isFinalizedLocal
                      ? 'Conserva entre 1 y 5 fotos. Puedes agregar, reemplazar, reordenar o definir portada.'
                      : 'Agrega entre 1 y 5 JPG, PNG o WebP de hasta 15 MB. La primera será la portada.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="sr-only"
                    aria-label="Tomar fotografía con la cámara"
                    onChange={(event) => {
                      void appendFiles(event.target.files);
                      event.currentTarget.value = '';
                    }}
                  />
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    aria-label="Seleccionar fotografías de la galería"
                    onChange={(event) => {
                      void appendFiles(event.target.files);
                      event.currentTarget.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={
                      processingPhotos ||
                      loadingPhotos ||
                      savedPhotosLoadFailed ||
                      photos.length >= 5
                    }
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    Tomar foto
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={
                      processingPhotos ||
                      loadingPhotos ||
                      savedPhotosLoadFailed ||
                      photos.length >= 5
                    }
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold text-ink-primary hover:bg-muted disabled:opacity-60"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    Elegir de galería
                  </button>
                  <span className="self-center text-xs font-medium text-ink-secondary">
                    {photos.length} de 5
                  </span>
                </div>

                {(processingPhotos || loadingPhotos) && (
                  <p role="status" className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {loadingPhotos ? 'Cargando fotografías guardadas…' : 'Procesando fotografía…'}
                  </p>
                )}
                {photoError && (
                  <p
                    role="alert"
                    className="rounded-lg bg-status-error-bg px-3 py-2 text-xs font-semibold text-status-error"
                  >
                    {photoError}
                  </p>
                )}
                {photoStatus && (
                  <p role="status" className="text-xs font-semibold text-status-synced">
                    {photoStatus}
                  </p>
                )}
                {errors.fotografias && (
                  <p role="alert" className="text-xs font-semibold text-status-error">
                    {errors.fotografias}
                  </p>
                )}

                {photos.length > 0 && (
                  <ol
                    aria-label="Fotografías de la ficha, orden de portada a última"
                    className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-surface"
                  >
                    {photos.map((photo, index) => (
                      <li
                        key={photo.id}
                        className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={photo.thumbnailDataUrl}
                            alt={`Vista previa de fotografía ${index + 1}`}
                            className="h-16 w-20 shrink-0 rounded-lg border border-border-subtle bg-muted object-cover"
                          />
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-ink-primary">
                              {index === 0 ? 'Portada' : `Fotografía ${index + 1}`}
                            </span>
                            <p className="mt-1 text-xs text-ink-secondary">
                              Orden {index + 1} de {photos.length}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => movePhoto(index, index - 1)}
                            disabled={
                              index === 0 ||
                              processingPhotos ||
                              loadingPhotos ||
                              savedPhotosLoadFailed
                            }
                            aria-label={`Subir fotografía ${index + 1}`}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border-subtle text-ink-primary hover:bg-muted disabled:opacity-40"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePhoto(index, index + 1)}
                            disabled={
                              index === photos.length - 1 ||
                              processingPhotos ||
                              loadingPhotos ||
                              savedPhotosLoadFailed
                            }
                            aria-label={`Bajar fotografía ${index + 1}`}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border-subtle text-ink-primary hover:bg-muted disabled:opacity-40"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {index > 0 && (
                            <button
                              type="button"
                              onClick={() => movePhoto(index, 0)}
                              disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed}
                              aria-label={`Definir fotografía ${index + 1} como portada`}
                              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border-subtle px-2.5 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-40"
                            >
                              <Star className="h-3.5 w-3.5" aria-hidden="true" />
                              Portada
                            </button>
                          )}
                          <input
                            ref={(node) => {
                              replaceInputRefs.current[index] = node;
                            }}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            aria-label={`Seleccionar reemplazo para fotografía ${index + 1}`}
                            onChange={(event) => {
                              void replacePhoto(index, event.target.files?.[0]);
                              event.currentTarget.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => replaceInputRefs.current[index]?.click()}
                            disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed}
                            className="min-h-11 rounded-lg border border-border-subtle px-3 text-xs font-semibold text-ink-primary hover:bg-muted disabled:opacity-50"
                          >
                            Reemplazar
                          </button>
                          <button
                            type="button"
                            onClick={() => removePhoto(index)}
                            disabled={
                              (isFinalizedLocal && photos.length <= 1) ||
                              processingPhotos ||
                              loadingPhotos ||
                              savedPhotosLoadFailed
                            }
                            aria-label={`Eliminar fotografía ${index + 1}`}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-status-error/30 text-status-error hover:bg-status-error-bg disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {/* Metadatos de cierre */}
                <div
                  aria-label="Cierre y trazabilidad"
                  className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs text-ink-secondary"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
                      <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                      Diligenciado por: {displayAuthor}
                    </span>
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${syncStatusClasses}`}>
                      {syncStatusLabel}
                    </span>
                  </div>
                  <p>
                    {displayTimestamp
                      ? `Fecha y hora de registro: ${new Date(displayTimestamp).toLocaleString('es-CO')}`
                      : 'Fecha y hora de registro: pendiente de captura GPS o guardado'}
                  </p>
                  {isEditing && author?.nombre && author.nombre !== displayAuthor && (
                    <p>Sesión editora actual: {author.nombre} (autoría original conservada)</p>
                  )}
                </div>
              </section>

              {!isOnline && (
                <p
                  role="status"
                  className="my-3 flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending-bg p-3 text-xs font-semibold text-status-pending"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  Sin conexión. La ficha y las fotografías se guardarán en este dispositivo para
                  sincronizarlas después.
                </p>
              )}
              {submitError && (
                <p
                  role="alert"
                  className="my-3 rounded-xl bg-status-error-bg px-3 py-2 text-sm font-semibold text-status-error"
                >
                  {submitError}
                </p>
              )}
            </div>

            <footer
              className="flex shrink-0 flex-col-reverse gap-2 border-t border-border-subtle bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-6"
              style={{ paddingBottom: 'max(12px, var(--safe-bottom))' }}
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    disabled={submitting}
                    className="min-h-11 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold text-ink-primary hover:bg-muted disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                </Dialog.Close>
                {onSaveDraft && !isEditing && (
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={
                      submitting ||
                      processingPhotos ||
                      loadingPhotos ||
                      savedPhotosLoadFailed ||
                      Boolean(authorError)
                    }
                    className="min-h-11 rounded-full border border-border-strong bg-canvas px-4 text-sm font-semibold text-ink-secondary hover:text-ink-primary disabled:opacity-60"
                  >
                    {submitting ? 'Guardando…' : 'Guardar borrador'}
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={
                  submitting ||
                  processingPhotos ||
                  loadingPhotos ||
                  savedPhotosLoadFailed ||
                  gpsStatus === 'loading' ||
                  Boolean(authorError) ||
                  (isEditing && !onUpdateRecord)
                }
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {submitting ? 'Guardando…' : isEditing ? 'Guardar cambios' : 'Guardar ficha'}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function classificationLabel(classification: string): string {
  switch (classification) {
    case 'incluida':
      return 'Incluida en la ruta';
    case 'complementaria':
      return 'Complementaria';
    default:
      return 'Solo inventario';
  }
}

function classificationRecommendation(classification: string): string {
  switch (classification) {
    case 'incluida':
      return 'Recomendación técnica: considerar su inclusión en la ruta priorizada.';
    case 'complementaria':
      return 'Recomendación técnica: considerar como complemento de una intervención prioritaria.';
    default:
      return 'Recomendación técnica: conservar en el inventario y revisar antes de programar una intervención.';
  }
}
