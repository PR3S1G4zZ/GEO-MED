import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Crosshair,
  ImagePlus,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';
import { processEstablishmentPhoto } from '../../utils/imageProcessing';
import {
  calculateInventoryPrioritization,
} from '../../utils/inventoryPrioritization';
import {
  INVENTORY_FORMULA_VERSION,
  INVENTORY_PRIORITIZATION_WEIGHTS,
  INVENTORY_SECTOR_CODES,
  INVENTORY_SECTOR_LABELS,
  type InventoryCaptureDraft,
  type InventoryCaptureSubmission,
  type InventoryEditPhotoInput,
  type InventoryEditSubmission,
  type InventoryPhotoInput,
  type InventoryPrioritizationCriterion,
  type InventoryPrioritizationScores,
  type InventorySectorCode,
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
}

export interface InventoryEditablePhoto extends InventoryEditPhotoInput {
  thumbnailDataUrl?: string;
}

/** Private edit response mapped by the parent after owner/admin GET and authenticated photo download. */
export interface InventoryEditableRecord extends Omit<InventoryEditSubmission, 'fotografias'> {
  fotografias: InventoryEditablePhoto[];
}

/** Local-only draft passed back in to resume capture; photos remain device blobs. */
export interface InventoryResumableDraft extends Omit<InventoryCaptureDraft, 'fotografias'> {
  id: string;
  nombre: string;
  fotografias?: Array<InventoryPhotoInput & { thumbnailDataUrl?: string }>;
}

interface InventoryFormValues {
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
  rnt: string;
  operacion: string;
  servicios: string;
  accesibilidad: string;
  seguridad: string;
  sostenibilidad: string;
  acuerdos: string;
}

interface PhotoPreview extends InventoryEditPhotoInput {
  thumbnailDataUrl: string;
}

type PrioritizationDraft = Record<InventoryPrioritizationCriterion, string>;

const EMPTY_VALUES: InventoryFormValues = {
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
  rnt: '',
  operacion: '',
  servicios: '',
  accesibilidad: '',
  seguridad: '',
  sostenibilidad: '',
  acuerdos: '',
};

const CRITERIA: Array<{
  key: InventoryPrioritizationCriterion;
  label: string;
  help: string;
}> = [
  { key: 'pertinencia', label: 'Pertinencia', help: 'Relación con la necesidad identificada.' },
  { key: 'accesibilidad', label: 'Accesibilidad', help: 'Acceso para las personas y conectividad del lugar.' },
  { key: 'sostenibilidad', label: 'Sostenibilidad', help: 'Viabilidad de mantener el servicio en el tiempo.' },
  { key: 'calidad_seguridad', label: 'Calidad y seguridad', help: 'Condición del servicio, infraestructura y entorno.' },
  { key: 'logistica', label: 'Logística', help: 'Facilidad para operar, abastecer y mantener.' },
  { key: 'articulacion', label: 'Articulación', help: 'Coordinación con organizaciones y servicios del sector.' },
  { key: 'promocion', label: 'Promoción', help: 'Oportunidad de difusión y participación comunitaria.' },
];

const EMPTY_SCORES: PrioritizationDraft = {
  pertinencia: '',
  accesibilidad: '',
  sostenibilidad: '',
  calidad_seguridad: '',
  logistica: '',
  articulacion: '',
  promocion: '',
};

function parseScoreInput(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!normalized || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 5 ? parsed : null;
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

function toInputText(value: string | undefined): string {
  return value ?? '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo preparar la vista previa de la fotografía.'));
    reader.readAsDataURL(blob);
  });
}

function valuesFromRecord(record: InventoryRecordTextFieldsLike): InventoryFormValues {
  return {
    sector_codigo: record.sector_codigo ?? '',
    ruta: record.ruta ?? '',
    subruta: record.subruta ?? '',
    tipo: record.tipo ?? '',
    nombre: record.nombre ?? '',
    descripcion: record.descripcion ?? '',
    categoria: record.categoria ?? '',
    direccion: record.direccion ?? '',
    comuna_codigo: record.comuna_codigo ?? '',
    barrio_codigo: record.barrio_codigo ?? '',
    barrio_vereda_texto: record.barrio_vereda_texto ?? '',
    contacto_privado: record.contacto_privado ?? '',
    rnt: record.rnt ?? '',
    operacion: record.operacion ?? '',
    servicios: record.servicios ?? '',
    accesibilidad: record.accesibilidad ?? '',
    seguridad: record.seguridad ?? '',
    sostenibilidad: record.sostenibilidad ?? '',
    acuerdos: record.acuerdos ?? '',
  };
}

interface InventoryRecordTextFieldsLike {
  sector_codigo?: InventorySectorCode;
  ruta?: string | null;
  subruta?: string | null;
  tipo?: string | null;
  nombre?: string | null;
  descripcion?: string | null;
  categoria?: string | null;
  direccion?: string | null;
  comuna_codigo?: string | null;
  barrio_codigo?: string | null;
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

function scoresToDraft(scores: Partial<InventoryPrioritizationScores> | null | undefined): PrioritizationDraft {
  return Object.fromEntries(CRITERIA.map(({ key }) => [key, scores?.[key] === undefined ? '' : String(scores[key])])) as PrioritizationDraft;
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
}: InventoryFormDialogProps) {
  const author = useAppStore((state) => state.authSession?.user);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [values, setValues] = useState<InventoryFormValues>(EMPTY_VALUES);
  const [scoreDraft, setScoreDraft] = useState<PrioritizationDraft>(EMPTY_SCORES);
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

  const barrios = values.comuna_codigo ? getBarriosByComuna(values.comuna_codigo) : [];
  const territorio = values.comuna_codigo ? getTerritorioByCodigo(values.comuna_codigo) : undefined;
  const result = (() => {
    const parsed = {} as InventoryPrioritizationScores;
    for (const { key } of CRITERIA) {
      const score = parseScoreInput(scoreDraft[key]);
      if (score === null) return null;
      parsed[key] = score;
    }
    return calculateInventoryPrioritization(parsed);
  })();

  const isEditing = Boolean(initialRecord);
  const captureOwner = initialRecord ?? initialDraft;
  const hasCurrentAuthor = Boolean(author?.id && author.nombre.trim());
  const canEditRecord = !initialRecord || author?.rol === 'administrador' || author?.id === initialRecord.capturado_por_id;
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
      setValues(EMPTY_VALUES);
      setScoreDraft(EMPTY_SCORES);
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
      return undefined;
    }

    const source = initialRecord ?? initialDraft;
    setValues(source ? valuesFromRecord(source) : EMPTY_VALUES);
    setScoreDraft(scoresToDraft(source?.priorizacion));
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
      return () => { cancelled = true; };
    }
    void Promise.all(incomingPhotos.map(async (photo) => ({
      ...photo,
      isNew: false,
      thumbnailDataUrl: 'thumbnailDataUrl' in photo && photo.thumbnailDataUrl
        ? photo.thumbnailDataUrl
        : await blobToDataUrl(photo.blob),
    }))).then((prepared) => {
      if (!cancelled) {
        setPhotos(prepared);
        setLoadingPhotos(false);
      }
    }).catch((error) => {
      if (!cancelled) {
        setPhotoError(error instanceof Error ? error.message : 'No se pudieron cargar las fotos guardadas.');
        setLoadingPhotos(false);
        setSavedPhotosLoadFailed(true);
      }
    });

    return () => { cancelled = true; };
  }, [open, initialRecord?.id, initialDraft?.id]);

  const setValue = <K extends keyof InventoryFormValues,>(key: K, value: InventoryFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const captureGps = () => {
    setGps(null);
    setGpsStatus('loading');
    setGpsError(null);
    setErrors((current) => {
      if (!current.gps) return current;
      const next = { ...current };
      delete next.gps;
      return next;
    });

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
            latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
            accuracy < 0 || (latitude === 0 && longitude === 0)
          ) {
            setGpsStatus('error');
            setGpsError('La lectura GPS no es válida. No se guardaron coordenadas. Intenta de nuevo.');
            return;
          }
          const readingTime = Number.isFinite(position.timestamp) && position.timestamp > 0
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
      setGpsError('No se pudo iniciar la lectura GPS. No se asignaron coordenadas. Verifica el permiso y reintenta.');
    }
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
          firstFailure ??= error instanceof Error ? error.message : 'No se pudo procesar la fotografía.';
        }
      }
      if (additions.length) {
        setPhotos((current) => [...current, ...additions].map((photo, index) => ({ ...photo, orden: index + 1 })));
        setPhotoStatus(`${additions.length} ${additions.length === 1 ? 'fotografía agregada' : 'fotografías agregadas'}.`);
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
      setPhotos((current) => current.map((photo, photoIndex) => {
        if (photoIndex !== index) return photo;
        const replacesPhotoId = photo.replaces_photo_id ?? (isEditing && !photo.isNew ? photo.id : undefined);
        return {
          id: createUuid(),
          orden: photoIndex + 1,
          blob: processed.photoBlob,
          thumbnailDataUrl: processed.thumbnailDataUrl,
          isNew: true,
          ...(replacesPhotoId ? { replaces_photo_id: replacesPhotoId } : {}),
        };
      }));
      setPhotoStatus(`Fotografía ${index + 1} reemplazada.`);
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'No se pudo procesar la fotografía.');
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
    setPhotoStatus(`Orden de fotografías actualizado. La primera será la portada.`);
  };

  const removePhoto = (index: number) => {
    setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index)
      .map((photo, photoIndex) => ({ ...photo, orden: photoIndex + 1 })));
    setPhotoError(null);
    setPhotoStatus('Fotografía eliminada de esta ficha.');
  };

  const readScores = (): InventoryPrioritizationScores | null => {
    const parsed = {} as InventoryPrioritizationScores;
    let valid = true;
    for (const { key, label } of CRITERIA) {
      const score = parseScoreInput(scoreDraft[key]);
      if (score === null) {
        setErrors((current) => ({
          ...current,
          [`score-${key}`]: scoreDraft[key].trim()
            ? `${label}: ingresa un número entre 0 y 5. Usa coma o punto decimal.`
            : `${label}: ingresa una puntuación. El valor 0 es válido.`,
        }));
        valid = false;
      } else {
        parsed[key] = score;
      }
    }
    return valid ? parsed : null;
  };

  const validate = (): InventoryPrioritizationScores | null => {
    const nextErrors: Record<string, string> = {};
    if (!values.sector_codigo) nextErrors.sector_codigo = 'Selecciona el sector de la ficha.';
    if (!values.tipo.trim()) nextErrors.tipo = 'Ingresa el tipo de activo o servicio.';
    if (values.nombre.trim().length < 2) nextErrors.nombre = 'Ingresa un nombre de al menos 2 caracteres.';
    if (values.nombre.trim().length > 255) nextErrors.nombre = 'El nombre no puede superar 255 caracteres.';
    if (!values.comuna_codigo) nextErrors.comuna_codigo = 'Selecciona una comuna o corregimiento oficial.';
    if (!gps) nextErrors.gps = 'Lee una ubicación GPS actual antes de guardar la ficha.';
    if (photos.length < 1 || photos.length > 5) nextErrors.fotografias = 'Agrega entre 1 y 5 fotografías.';

    for (const { key, label } of CRITERIA) {
      const score = parseScoreInput(scoreDraft[key]);
      if (score === null) {
        nextErrors[`score-${key}`] = scoreDraft[key].trim()
          ? `${label}: ingresa un número entre 0 y 5. Usa coma o punto decimal.`
          : `${label}: ingresa una puntuación. El valor 0 es válido.`;
      }
    }

    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length) return null;
    return readScores();
  };

  const buildTextSubmission = () => {
    const selectedTerritory = getTerritorioByCodigo(values.comuna_codigo);
    const selectedNeighborhood = barrios.find((barrio) => barrio.codigo === values.barrio_codigo);
    return {
      ruta: toInputText(values.ruta).trim() || undefined,
      subruta: toInputText(values.subruta).trim() || undefined,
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
      rnt: values.rnt.trim() || undefined,
      operacion: values.operacion.trim() || undefined,
      servicios: values.servicios.trim() || undefined,
      accesibilidad: values.accesibilidad.trim() || undefined,
      seguridad: values.seguridad.trim() || undefined,
      sostenibilidad: values.sostenibilidad.trim() || undefined,
      acuerdos: values.acuerdos.trim() || undefined,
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
      if (initialRecord) {
        const replacedPhotoIds = new Set(photos.flatMap((photo) => photo.replaces_photo_id ? [photo.replaces_photo_id] : []));
        const currentPhotoIds = new Set(photos.map((photo) => photo.id));
        const deletedPhotoIds = initialRecord.fotografias
          .map((photo) => photo.id)
          .filter((id) => !currentPhotoIds.has(id) && !replacedPhotoIds.has(id));
        await onUpdateRecord!({
          id: initialRecord.id,
          codigo: initialRecord.codigo,
          ...buildTextSubmission(),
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
          ...buildTextSubmission(),
          sector_codigo: values.sector_codigo as InventorySectorCode,
          gps,
          priorizacion: scores,
          version_formula: INVENTORY_FORMULA_VERSION,
          capturado_por_id: capturadoPorId,
          capturado_por_nombre: capturadoPorNombre,
          fotografias: photos.map((photo, index) => ({ id: photo.id, orden: index + 1, blob: photo.blob })),
        });
      }
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No pudimos guardar la ficha en este dispositivo. Intenta de nuevo.');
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
      setErrors((current) => ({ ...current, nombre: 'Ingresa al menos 2 caracteres para guardar el borrador.' }));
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
      await onSaveDraft({
        id: initialDraft?.id ?? createUuid(),
        ...buildTextSubmission(),
        ...(values.sector_codigo ? { sector_codigo: values.sector_codigo } : {}),
        ...(gps ? { gps } : {}),
        ...(Object.keys(scores).length ? { priorizacion: scores } : {}),
        version_formula: INVENTORY_FORMULA_VERSION,
        capturado_por_id: capturadoPorId,
        capturado_por_nombre: capturadoPorNombre,
        fotografias: photos.map((photo, index) => ({ id: photo.id, orden: index + 1, blob: photo.blob })),
      });
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No pudimos guardar el borrador en este dispositivo. Intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClassName = 'min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted focus:border-brand-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 md:text-sm';
  const labelClassName = 'mb-1.5 block text-sm font-semibold text-ink-primary';
  const hintClassName = 'mt-1 text-xs leading-relaxed text-ink-secondary';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1500] bg-ink-primary/45" />
        <Dialog.Content
          aria-describedby="inventory-form-description"
          className="fixed inset-0 z-[1520] flex flex-col bg-surface md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[92dvh] md:w-[calc(100%-32px)] md:max-w-5xl md:-translate-x-1/2 md:-translate-y-1/2 md:overflow-hidden md:rounded-2xl md:shadow-float"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 md:px-6" style={{ paddingTop: 'max(12px, var(--safe-top))' }}>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="font-display text-lg font-bold tracking-tight text-ink-primary sm:text-xl">
                {isEditing ? 'Editar ficha de inventario' : initialDraft ? 'Completar borrador de inventario' : 'Nueva ficha de inventario'}
              </Dialog.Title>
              <Dialog.Description id="inventory-form-description" className="text-xs text-ink-secondary">
                {isEditing ? `Ficha ${initialRecord?.codigo} · ${INVENTORY_SECTOR_LABELS[initialRecord!.sector_codigo]} (sector y código inmutables)` : 'Captura territorial y priorización técnica · Medellín y Santa Elena'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Cerrar ficha de inventario" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
              <section aria-labelledby="inventory-general-heading" className="space-y-4">
                <div>
                  <h2 id="inventory-general-heading" className="border-b border-border-subtle pb-2 font-display text-base font-semibold text-ink-primary">Identificación</h2>
                  <p className={hintClassName}>{isEditing ? 'Conserva el código y el sector asignados a esta ficha.' : 'El identificador lo asigna el sistema. No ingreses códigos manuales.'}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-sector">Sector <span aria-hidden="true">*</span></label>
                    <select id="inventory-sector" value={values.sector_codigo} onChange={(event) => setValue('sector_codigo', event.target.value as InventorySectorCode | '')} disabled={isEditing} className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`} aria-required="true" aria-invalid={Boolean(errors.sector_codigo)}>
                      <option value="">Selecciona un sector</option>
                      {INVENTORY_SECTOR_CODES.map((sector) => <option key={sector} value={sector}>{INVENTORY_SECTOR_LABELS[sector]} ({sector})</option>)}
                    </select>
                    {errors.sector_codigo && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.sector_codigo}</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-route">Ruta</label>
                    <input id="inventory-route" value={values.ruta} onChange={(event) => setValue('ruta', event.target.value)} maxLength={255} disabled={isEditing} className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`} placeholder="Nombre de ruta" />
                    {isEditing && <p className={hintClassName}>La ruta de una ficha numerada no se puede cambiar.</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-subroute">Subruta</label>
                    <input id="inventory-subroute" value={values.subruta} onChange={(event) => setValue('subruta', event.target.value)} maxLength={255} disabled={isEditing} className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`} placeholder="Nombre de subruta" />
                    {isEditing && <p className={hintClassName}>La subruta de una ficha numerada no se puede cambiar.</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-type">Tipo <span aria-hidden="true">*</span></label>
                    <input id="inventory-type" value={values.tipo} onChange={(event) => setValue('tipo', event.target.value)} maxLength={120} className={fieldClassName} placeholder="Ej. escenario, servicio o equipamiento" aria-required="true" aria-invalid={Boolean(errors.tipo)} />
                    {errors.tipo && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.tipo}</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-name">Nombre <span aria-hidden="true">*</span></label>
                    <input id="inventory-name" value={values.nombre} onChange={(event) => setValue('nombre', event.target.value)} maxLength={255} className={fieldClassName} placeholder="Nombre del activo o servicio" aria-required="true" aria-invalid={Boolean(errors.nombre)} />
                    {errors.nombre && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.nombre}</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-category">Categoría</label>
                    <input id="inventory-category" value={values.categoria} onChange={(event) => setValue('categoria', event.target.value)} maxLength={120} className={fieldClassName} placeholder="Categoría del inventario" />
                  </div>
                </div>
                <div>
                  <label className={labelClassName} htmlFor="inventory-description">Descripción</label>
                  <textarea id="inventory-description" value={values.descripcion} onChange={(event) => setValue('descripcion', event.target.value)} rows={3} maxLength={2000} className={`${fieldClassName} min-h-24 resize-y`} placeholder="Describe el activo o servicio y su estado actual." />
                </div>
              </section>

              <section aria-labelledby="inventory-location-heading" className="space-y-4">
                <div>
                  <h2 id="inventory-location-heading" className="border-b border-border-subtle pb-2 font-display text-base font-semibold text-ink-primary">Ubicación</h2>
                  <p className={hintClassName}>La dirección se registra aparte del GPS. La coordenada solo se agrega después de leer la ubicación del dispositivo.</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-territory">Comuna o corregimiento <span aria-hidden="true">*</span></label>
                    <select id="inventory-territory" value={values.comuna_codigo} onChange={(event) => { setValue('comuna_codigo', event.target.value); setValue('barrio_codigo', ''); }} className={fieldClassName} aria-required="true" aria-invalid={Boolean(errors.comuna_codigo)}>
                      <option value="">Selecciona territorio</option>
                      {COMUNAS_CORREGIMIENTOS.map((item) => <option key={item.codigo} value={item.codigo}>{item.identifica} · {item.nombre}</option>)}
                    </select>
                    {errors.comuna_codigo && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.comuna_codigo}</p>}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-neighborhood">Barrio oficial</label>
                    <select id="inventory-neighborhood" value={values.barrio_codigo} onChange={(event) => setValue('barrio_codigo', event.target.value)} disabled={!values.comuna_codigo || barrios.length === 0} className={`${fieldClassName} disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted`}>
                      <option value="">{barrios.length ? 'Sin seleccionar' : territorio?.tipo === 'corregimiento' ? 'No aplica barrio urbano' : 'Selecciona territorio primero'}</option>
                      {barrios.map((item) => <option key={item.codigo} value={item.codigo}>{item.nombre}</option>)}
                    </select>
                    {territorio?.tipo === 'corregimiento' && barrios.length === 0 && <p className={hintClassName}>Los corregimientos no tienen barrios urbanos en este catálogo. El campo es opcional y no asignamos veredas ficticias.</p>}
                  </div>
                  {territorio?.tipo === 'corregimiento' && (
                    <div className="md:col-span-2">
                      <label className={labelClassName} htmlFor="inventory-rural-reference">Vereda reportada en campo <span className="font-normal text-ink-secondary">(opcional)</span></label>
                      <input id="inventory-rural-reference" value={values.barrio_vereda_texto} onChange={(event) => setValue('barrio_vereda_texto', event.target.value)} maxLength={255} className={fieldClassName} placeholder="Nombre reportado, si se conoce" />
                      <p className={hintClassName}>Se conserva como texto reportado; no crea ni valida una división rural oficial.</p>
                    </div>
                  )}
                  <div className="md:col-span-2">
                    <label className={labelClassName} htmlFor="inventory-address">Dirección o referencia de acceso</label>
                    <input id="inventory-address" value={values.direccion} onChange={(event) => setValue('direccion', event.target.value)} maxLength={500} className={fieldClassName} placeholder="Escribe la dirección o referencia observada" />
                  </div>
                  <div className="md:col-span-2 rounded-2xl border border-border-subtle bg-canvas p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary"><MapPin className="h-4 w-4 text-brand-cyan" aria-hidden="true" />Ubicación GPS actual <span aria-hidden="true">*</span></h3>
                        <p className={hintClassName}>WGS84 · lectura del dispositivo · requiere permiso de ubicación</p>
                      </div>
                      <button type="button" onClick={captureGps} disabled={gpsStatus === 'loading'} aria-required="true" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-soft px-4 text-sm font-semibold text-accent hover:bg-accent-soft/75 disabled:opacity-60">
                        {gpsStatus === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : gps ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <Crosshair className="h-4 w-4" aria-hidden="true" />}
                        {gpsStatus === 'loading' ? 'Leyendo GPS…' : gps ? 'Volver a leer GPS' : 'Leer ubicación GPS'}
                      </button>
                    </div>
                    {gps && (
                      <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-xs tabular-nums">
                        <dt className="text-ink-secondary">Latitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{gps.latitud.toFixed(6)}°</dd>
                        <dt className="text-ink-secondary">Longitud WGS84</dt><dd className="text-right font-semibold text-ink-primary">{gps.longitud.toFixed(6)}°</dd>
                        <dt className="text-ink-secondary">Precisión leída</dt><dd className="text-right font-semibold text-ink-primary">±{gps.precision_gps} m</dd>
                        <dt className="text-ink-secondary">Método</dt><dd className="text-right font-semibold text-ink-primary">Web Geolocation API</dd>
                        <dt className="text-ink-secondary">Hora de lectura</dt><dd className="text-right font-semibold text-ink-primary">{new Date(gps.fecha_captura).toLocaleString('es-CO')}</dd>
                      </dl>
                    )}
                    {(gpsError || errors.gps) && <p role="alert" className="mt-3 text-xs font-semibold text-status-error">{gpsError || errors.gps}</p>}
                    {gpsStatus === 'success' && gps && <p role="status" className="mt-3 text-xs font-semibold text-status-synced">Ubicación actual leída desde el dispositivo.</p>}
                  </div>
                </div>
              </section>

              <section aria-labelledby="inventory-operation-heading" className="space-y-4">
                <div>
                  <h2 id="inventory-operation-heading" className="border-b border-border-subtle pb-2 font-display text-base font-semibold text-ink-primary">Operación y características</h2>
                  <p className={hintClassName}>Los detalles adicionales son opcionales. Registra lo observado o lo informado.</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <TextAreaField id="inventory-operation" label="Operación" value={values.operacion} onChange={(value) => setValue('operacion', value)} placeholder="Horarios, responsables operativos o condición de uso" />
                  <TextAreaField id="inventory-services" label="Servicios" value={values.servicios} onChange={(value) => setValue('servicios', value)} placeholder="Servicios que ofrece el activo o espacio" />
                  <TextAreaField id="inventory-accessibility" label="Accesibilidad" value={values.accesibilidad} onChange={(value) => setValue('accesibilidad', value)} placeholder="Acceso peatonal, transporte y condiciones de inclusión" />
                  <TextAreaField id="inventory-security" label="Seguridad" value={values.seguridad} onChange={(value) => setValue('seguridad', value)} placeholder="Condiciones observadas del entorno y del espacio" />
                  <TextAreaField id="inventory-sustainability" label="Sostenibilidad" value={values.sostenibilidad} onChange={(value) => setValue('sostenibilidad', value)} placeholder="Condiciones que ayudan a mantener su operación" />
                  <TextAreaField id="inventory-agreements" label="Acuerdos" value={values.acuerdos} onChange={(value) => setValue('acuerdos', value)} placeholder="Acuerdos o compromisos reportados en campo" />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClassName} htmlFor="inventory-rnt">Registro Nacional de Turismo (RNT)</label>
                    <input id="inventory-rnt" value={values.rnt} onChange={(event) => setValue('rnt', event.target.value)} maxLength={80} className={fieldClassName} placeholder="Número, si aplica" />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="inventory-private-contact">Contacto privado</label>
                    <input id="inventory-private-contact" value={values.contacto_privado} onChange={(event) => setValue('contacto_privado', event.target.value)} maxLength={255} className={fieldClassName} placeholder="Dato de contacto, si fue autorizado" />
                    <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-ink-secondary"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-purple" aria-hidden="true" />Dato privado de uso institucional. No se muestra en el visor público.</p>
                  </div>
                </div>
              </section>

              <section aria-labelledby="inventory-prioritization-heading" className="space-y-4">
                <div>
                  <h2 id="inventory-prioritization-heading" className="border-b border-border-subtle pb-2 font-display text-base font-semibold text-ink-primary">Priorización técnica</h2>
                  <p className={hintClassName}>Puntúa de 0 a 5. El valor 0 es válido; puedes usar coma o punto para decimales.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {CRITERIA.map(({ key, label, help }) => (
                    <div key={key} className="rounded-xl border border-border-subtle p-3">
                      <label htmlFor={`inventory-score-${key}`} className="mb-1.5 flex items-center justify-between gap-2 text-sm font-semibold text-ink-primary">
                        <span>{label}</span><span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-ink-secondary">{INVENTORY_PRIORITIZATION_WEIGHTS[key]} %</span>
                      </label>
                      <input
                        id={`inventory-score-${key}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={scoreDraft[key]}
                        onChange={(event) => {
                          const value = event.target.value;
                          setScoreDraft((current) => ({ ...current, [key]: value }));
                          setErrors((current) => {
                            if (!current[`score-${key}`]) return current;
                            const next = { ...current };
                            delete next[`score-${key}`];
                            return next;
                          });
                        }}
                        aria-label={`${label}, de 0 a 5`}
                        aria-required="true"
                        aria-invalid={Boolean(errors[`score-${key}`])}
                        aria-describedby={`inventory-score-help-${key}`}
                        className={fieldClassName}
                        placeholder="0–5"
                      />
                      <p id={`inventory-score-help-${key}`} className="mt-1 text-xs leading-relaxed text-ink-secondary">{help}</p>
                      {errors[`score-${key}`] && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors[`score-${key}`]}</p>}
                    </div>
                  ))}
                </div>
                <div aria-live="polite" aria-atomic="true" className="rounded-2xl border border-accent/30 bg-accent-soft p-4">
                  {result ? (
                    <>
                      <p className="text-xs font-semibold uppercase tracking-wide text-accent">Resultado en vivo</p>
                      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">{result.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 })}<span className="ml-1 text-sm font-semibold text-ink-secondary">/ 100</span></p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">{classificationLabel(result.clasificacion)}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{classificationRecommendation(result.clasificacion)}</p>
                      <p className="mt-2 text-[11px] leading-relaxed text-ink-secondary">La categoría se calcula con el valor sin redondear, con fórmula {result.version_formula}.</p>
                    </>
                  ) : (
                    <p className="text-sm text-ink-secondary">Completa los siete criterios para ver el resultado técnico y la recomendación.</p>
                  )}
                </div>
              </section>

              <section aria-labelledby="inventory-photos-heading" className="space-y-4">
                <div>
                  <h2 id="inventory-photos-heading" className="border-b border-border-subtle pb-2 font-display text-base font-semibold text-ink-primary">Fotografías <span aria-hidden="true">*</span></h2>
                  <p className={hintClassName}>{isEditing ? 'Conserva entre 1 y 5 fotos. Puedes agregar, reemplazar, quitar o reordenar; la primera será la portada.' : 'Agrega entre 1 y 5 JPG, PNG o WebP de hasta 15 MB. La primera foto será la portada y el orden se conservará sin conexión.'}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input ref={cameraInputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Tomar fotografía con la cámara" onChange={(event) => { void appendFiles(event.target.files); event.currentTarget.value = ''; }} />
                  <input ref={galleryInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" aria-label="Seleccionar fotografías de la galería" onChange={(event) => { void appendFiles(event.target.files); event.currentTarget.value = ''; }} />
                  <button type="button" onClick={() => cameraInputRef.current?.click()} disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed || photos.length >= 5} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"><Camera className="h-4 w-4" aria-hidden="true" />Tomar foto</button>
                  <button type="button" onClick={() => galleryInputRef.current?.click()} disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed || photos.length >= 5} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold text-ink-primary hover:bg-muted disabled:opacity-60"><ImagePlus className="h-4 w-4" aria-hidden="true" />Elegir de galería</button>
                  <span className="self-center text-xs font-medium text-ink-secondary">{photos.length} de 5</span>
                </div>
                {(processingPhotos || loadingPhotos) && <p role="status" className="flex items-center gap-2 text-xs font-semibold text-ink-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{loadingPhotos ? 'Cargando fotografías guardadas…' : 'Procesando fotografía…'}</p>}
                {photoError && <p role="alert" className="rounded-lg bg-status-error-bg px-3 py-2 text-xs font-semibold text-status-error">{photoError}</p>}
                {photoStatus && <p role="status" className="text-xs font-semibold text-status-synced">{photoStatus}</p>}
                {errors.fotografias && <p role="alert" className="text-xs font-semibold text-status-error">{errors.fotografias}</p>}
                {photos.length > 0 && (
                  <ol aria-label="Fotografías de la ficha, orden de portada a última" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {photos.map((photo, index) => (
                      <li key={photo.id} className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
                        <figure className="relative aspect-[4/3] bg-muted">
                          <img src={photo.thumbnailDataUrl} alt={`Vista previa de fotografía ${index + 1}`} className="h-full w-full object-cover" />
                          <figcaption className="absolute bottom-2 left-2 rounded-full bg-ink-primary/85 px-2.5 py-1 text-xs font-semibold text-white">{index === 0 ? 'Portada' : `Fotografía ${index + 1}`}</figcaption>
                        </figure>
                        <div className="grid grid-cols-4 gap-1 p-2">
                          <button type="button" onClick={() => movePhoto(index, index - 1)} disabled={index === 0 || processingPhotos || loadingPhotos || savedPhotosLoadFailed} aria-label={`Subir fotografía ${index + 1}`} className="flex min-h-11 items-center justify-center rounded-lg border border-border-subtle text-ink-primary disabled:opacity-40"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
                          <button type="button" onClick={() => movePhoto(index, index + 1)} disabled={index === photos.length - 1 || processingPhotos || loadingPhotos || savedPhotosLoadFailed} aria-label={`Bajar fotografía ${index + 1}`} className="flex min-h-11 items-center justify-center rounded-lg border border-border-subtle text-ink-primary disabled:opacity-40"><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
                          <input ref={(node) => { replaceInputRefs.current[index] = node; }} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Seleccionar reemplazo para fotografía ${index + 1}`} onChange={(event) => { void replacePhoto(index, event.target.files?.[0]); event.currentTarget.value = ''; }} />
                          <button type="button" onClick={() => replaceInputRefs.current[index]?.click()} disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed} className="min-h-11 rounded-lg border border-border-subtle px-1 text-xs font-semibold text-ink-primary disabled:opacity-50">Reemplazar</button>
                          <button type="button" onClick={() => removePhoto(index)} disabled={processingPhotos || loadingPhotos || savedPhotosLoadFailed} aria-label={`Eliminar fotografía ${index + 1}`} className="flex min-h-11 items-center justify-center rounded-lg border border-status-error/30 text-status-error disabled:opacity-50"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section aria-label="Autoría" className="rounded-xl border border-border-subtle bg-canvas p-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary"><ShieldCheck className="h-4 w-4 text-brand-purple" aria-hidden="true" />Autoría de la captura</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{isEditing ? `Autoría original: ${initialRecord!.capturado_por_nombre}. Sesión editora: ${author?.nombre ?? 'sin iniciar sesión'}; el servidor conservará la trazabilidad.` : author?.nombre ? `Sesión institucional: ${author.nombre}.` : 'Inicia sesión institucional para guardar y asociar la autoría.'} No se solicita firma ni consentimiento en esta ficha; el nombre de la persona que captura no se muestra en el visor público.</p>
                {authorError && <p role="alert" className="mt-2 text-xs font-semibold text-status-error">{authorError}</p>}
              </section>

              {!isOnline && <p role="status" className="flex items-start gap-2 rounded-xl border border-status-pending/30 bg-status-pending-bg p-3 text-xs font-semibold text-status-pending"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Sin conexión. La ficha y las fotografías se guardarán en este dispositivo para sincronizarlas después.</p>}
              {submitError && <p role="alert" className="rounded-xl bg-status-error-bg px-3 py-2 text-sm font-semibold text-status-error">{submitError}</p>}
            </div>

            <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-border-subtle bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-6" style={{ paddingBottom: 'max(12px, var(--safe-bottom))' }}>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Dialog.Close asChild><button type="button" disabled={submitting} className="min-h-11 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold text-ink-primary hover:bg-muted disabled:opacity-60">Cancelar</button></Dialog.Close>
                {onSaveDraft && !isEditing && <button type="button" onClick={() => void handleSaveDraft()} disabled={submitting || processingPhotos || loadingPhotos || savedPhotosLoadFailed || Boolean(authorError)} className="min-h-11 rounded-full border border-border-strong bg-canvas px-4 text-sm font-semibold text-ink-secondary hover:text-ink-primary disabled:opacity-60">{submitting ? 'Guardando…' : 'Guardar borrador'}</button>}
              </div>
              <button type="submit" disabled={submitting || processingPhotos || loadingPhotos || savedPhotosLoadFailed || gpsStatus === 'loading' || Boolean(authorError) || (isEditing && !onUpdateRecord)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {submitting ? 'Guardando ficha…' : isEditing ? 'Guardar cambios' : initialDraft ? 'Guardar ficha de inventario' : 'Guardar ficha de inventario'}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function TextAreaField({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-primary">{label}</label>
      <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} rows={3} maxLength={1500} className="min-h-24 w-full resize-y rounded-xl border border-border-strong bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted focus:border-brand-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 md:text-sm" placeholder={placeholder} />
    </div>
  );
}

function classificationLabel(classification: string): string {
  switch (classification) {
    case 'incluida': return 'Incluida en priorización';
    case 'complementaria': return 'Intervención complementaria';
    default: return 'Solo inventario';
  }
}

function classificationRecommendation(classification: string): string {
  switch (classification) {
    case 'incluida': return 'Recomendación técnica: considerar su inclusión en la ruta priorizada.';
    case 'complementaria': return 'Recomendación técnica: considerar como complemento de una intervención prioritaria.';
    default: return 'Recomendación técnica: conservar en el inventario y revisar antes de programar una intervención.';
  }
}
