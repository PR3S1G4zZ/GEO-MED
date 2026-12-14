import { useEffect, useRef, useState } from 'react';
import * as Checkbox from '@radix-ui/react-checkbox';
import * as Dialog from '@radix-ui/react-dialog';
import * as Select from '@radix-ui/react-select';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileWarning,
  ImagePlus,
  Info,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';
import { CURRENT_CONSENT_TERMS, sha256Hex } from '../../data/consentTerms';
import { processEstablishmentPhoto } from '../../utils/imageProcessing';
import {
  characterizationSchema,
  type CharacterizationFormValues,
} from '../../schemas/characterizationSchema';
import { SignaturePad } from './SignaturePad';
import { GpsCaptureField, type CapturedCoordinates } from './GpsCaptureField';

export interface CharacterizationSubmission {
  id: string;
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
  photoBlob: Blob;
  thumbnailBlob: Blob;
  photoDataUrl: string;
  thumbnailDataUrl: string;
  signatureBlob: Blob;
  signaturePreviewUrl: string;
  consentimiento: {
    nombre_firmante: string;
    aceptado: true;
    version_terminos: string;
    hash_contenido: string;
    fecha_aceptacion: string;
  };
  asDraft: boolean;
}

interface CharacterizationFormDialogProps {
  open: boolean;
  isOnline: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitRecord: (record: CharacterizationSubmission) => Promise<void>;
  onSaveDraft?: (draft: Partial<CharacterizationSubmission> & { id: string; nombre: string }) => Promise<void>;
}

export function CharacterizationFormDialog({
  open,
  isOnline,
  onOpenChange,
  onSubmitRecord,
  onSaveDraft,
}: CharacterizationFormDialogProps) {
  const isMobile = useIsMobile();
  const selectCollisionPadding = isMobile
    ? { top: 92, bottom: 132, left: 16, right: 16 }
    : 16;
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [photoState, setPhotoState] = useState<{
    photoBlob: Blob;
    thumbnailBlob: Blob;
    photoDataUrl: string;
    thumbnailDataUrl: string;
  } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const [signatureState, setSignatureState] = useState<{
    blob: Blob | null;
    previewUrl: string | null;
  }>({ blob: null, previewUrl: null });

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [capturedCoords, setCapturedCoords] = useState<CapturedCoordinates | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [termsExpanded, setTermsExpanded] = useState(false);

  const form = useForm<CharacterizationFormValues>({
    resolver: zodResolver(characterizationSchema),
    defaultValues: {
      nombre: '',
      responsable: '',
      comuna_codigo: '',
      barrio_codigo: null,
      derechos_aceptados: undefined as unknown as true,
      has_foto: undefined as unknown as true,
      has_firma: undefined as unknown as true,
      coordinates: null,
    },
  });

  const selectedComuna = form.watch('comuna_codigo');
  const barriosDisponibles = selectedComuna ? getBarriosByComuna(selectedComuna) : [];
  const selectedTerritorio = selectedComuna ? getTerritorioByCodigo(selectedComuna) : undefined;
  const isCorregimientoSinBarrios = Boolean(
    selectedTerritorio &&
      selectedTerritorio.tipo === 'corregimiento' &&
      barriosDisponibles.length === 0
  );

  const captureGPS = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsError('Tu navegador no dispone de API de geolocalización.');
      return;
    }

    setGpsStatus('loading');
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: CapturedCoordinates = {
          latitud: pos.coords.latitude,
          longitud: pos.coords.longitude,
          precision_gps: pos.coords.accuracy,
          fecha_captura: new Date(pos.timestamp || Date.now()).toISOString(),
        };
        if (coords.latitud === 0 && coords.longitud === 0) {
          setGpsStatus('error');
          setGpsError('El GPS reportó coordenadas (0, 0) inválidas. Reintenta en exterior.');
          return;
        }
        setCapturedCoords(coords);
        setGpsStatus('success');
        form.setValue('coordinates', coords, { shouldValidate: true });
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Acceso a ubicación denegado. Habilita el permiso de ubicación en el navegador e intenta capturar las coordenadas nuevamente.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError('Tiempo de espera agotado al obtener señal GPS. Intenta nuevamente.');
        } else {
          setGpsError('No se pudo determinar la ubicación actual. Verifica tu GPS e intenta de nuevo.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    if (!open) {
      form.reset();
      setPhotoState(null);
      setPhotoError(null);
      setSignatureState({ blob: null, previewUrl: null });
      setCapturedCoords(null);
      setGpsStatus('idle');
      setGpsError(null);
      setSubmitError(null);
    }
  }, [open, form]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setProcessingPhoto(true);
    setPhotoError(null);
    try {
      const processed = await processEstablishmentPhoto(file);
      setPhotoState({
        photoBlob: processed.photoBlob,
        thumbnailBlob: processed.thumbnailBlob,
        photoDataUrl: processed.photoDataUrl,
        thumbnailDataUrl: processed.thumbnailDataUrl,
      });
      form.setValue('has_foto', true, { shouldValidate: true });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Error procesando la fotografía.');
      form.setValue('has_foto', undefined as unknown as true);
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleValidSubmit = async (values: CharacterizationFormValues) => {
    if (!photoState || !signatureState.blob || !signatureState.previewUrl || !capturedCoords) {
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const territorio = getTerritorioByCodigo(values.comuna_codigo);
      const barrio = values.barrio_codigo
        ? barriosDisponibles.find((b) => b.codigo === values.barrio_codigo)
        : undefined;
      const termsHash = await sha256Hex(CURRENT_CONSENT_TERMS.text);

      await onSubmitRecord({
        id: crypto.randomUUID(),
        nombre: values.nombre.trim(),
        responsable: values.responsable.trim(),
        comuna_codigo: values.comuna_codigo,
        comuna_nombre: territorio?.nombre ?? values.comuna_codigo,
        barrio_codigo: barrio ? barrio.codigo : null,
        barrio_nombre: barrio ? barrio.nombre : null,
        latitud: capturedCoords.latitud,
        longitud: capturedCoords.longitud,
        precision_gps: capturedCoords.precision_gps,
        fecha_captura: capturedCoords.fecha_captura,
        photoBlob: photoState.photoBlob,
        thumbnailBlob: photoState.thumbnailBlob,
        photoDataUrl: photoState.photoDataUrl,
        thumbnailDataUrl: photoState.thumbnailDataUrl,
        signatureBlob: signatureState.blob,
        signaturePreviewUrl: signatureState.previewUrl,
        consentimiento: {
          nombre_firmante: values.responsable.trim(),
          aceptado: true,
          version_terminos: CURRENT_CONSENT_TERMS.version,
          hash_contenido: termsHash,
          fecha_aceptacion: new Date().toISOString(),
        },
        asDraft: false,
      });

      onOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar el registro localmente. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1500] bg-ink-primary/45" />
        <Dialog.Content
          aria-describedby="char-form-desc"
          className="fixed inset-0 z-[1520] flex flex-col bg-surface md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[90dvh] md:w-[calc(100%-32px)] md:max-w-5xl md:-translate-x-1/2 md:-translate-y-1/2 md:overflow-hidden md:rounded-2xl md:shadow-float"
        >
          {/* Franja superior corporativa */}

          {/* Header */}
          <div
            className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 md:px-6"
            style={{ paddingTop: 'max(12px, var(--safe-top))' }}
          >
            <div className="min-w-0 flex-1">
              <Dialog.Title className="font-display text-lg font-bold tracking-tight text-ink-primary sm:text-xl">
                Registrar establecimiento
              </Dialog.Title>
              <p id="char-form-desc" className="text-xs text-ink-secondary">
                Medellín y Santa Elena · Captura en campo
              </p>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar formulario"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-surface/80 hover:text-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          {/* Scrollable Form */}
          <form
            onSubmit={form.handleSubmit(handleValidSubmit)}
            className="flex min-h-0 flex-1 flex-col"
            noValidate
          >
            <div className="flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-4 py-4 md:grid md:grid-cols-2 md:items-start md:gap-6 md:space-y-0 md:px-6">
              <section aria-label="Establecimiento" className="min-w-0 space-y-4 md:col-start-1">
                <h3 className="border-b border-border-subtle pb-2 text-base font-semibold text-ink-primary">Establecimiento</h3>
              {/* 1. Código automático del formulario */}
              <div className="border-b border-border-subtle pb-3">
                <span className="block text-xs font-semibold text-ink-secondary">
                  Código automático del formulario
                </span>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-primary">
                    {isOnline
                      ? 'Asignación automática (1001–9999)'
                      : 'Pendiente de asignación (sin conexión)'}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-semibold ${
                      isOnline
                        ? 'text-ink-secondary'
                        : 'text-status-pending'
                    }`}
                  >
                    {isOnline ? 'En línea' : 'Modo local'}
                  </span>
                </div>
              </div>

              {/* 2 & 3. Nombre y Responsable */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="min-w-0">
                  <label
                    htmlFor="est-nombre"
                    className="mb-1.5 block text-sm font-semibold text-ink-primary"
                  >
                    Nombre del establecimiento *
                  </label>
                  <input
                    id="est-nombre"
                    type="text"
                    placeholder="Ej. Café Mirador La Montaña"
                    {...form.register('nombre')}
                    className="min-h-[44px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-ink-primary placeholder:text-ink-muted md:text-sm"
                  />
                  {form.formState.errors.nombre && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {form.formState.errors.nombre.message}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="est-responsable"
                    className="mb-1.5 block text-sm font-semibold text-ink-primary"
                  >
                    Persona responsable *
                  </label>
                  <input
                    id="est-responsable"
                    type="text"
                    placeholder="Nombre completo del responsable"
                    {...form.register('responsable')}
                    className="min-h-[44px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-ink-primary placeholder:text-ink-muted md:text-sm"
                  />
                  {form.formState.errors.responsable && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {form.formState.errors.responsable.message}
                    </p>
                  )}
                </div>
              </div>

              {/* 5 & 6. Comuna/Corregimiento y Barrio dependiente */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="min-w-0">
                  <label className="mb-1.5 block text-sm font-semibold text-ink-primary">
                    Comuna o corregimiento *
                  </label>
                  <Controller
                    control={form.control}
                    name="comuna_codigo"
                    render={({ field }) => (
                      <Select.Root
                        value={field.value}
                        onValueChange={(val) => {
                          field.onChange(val);
                          form.setValue('barrio_codigo', null, { shouldValidate: true });
                        }}
                      >
                        <Select.Trigger
                          aria-label="Seleccionar comuna o corregimiento"
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-border-strong bg-surface px-3 text-left text-sm text-ink-primary"
                        >
                          <span className="min-w-0 truncate">
                            <Select.Value placeholder="Selecciona territorio..." />
                          </span>
                          <Select.Icon>
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                          </Select.Icon>
                        </Select.Trigger>
                        <Select.Portal>
                          <Select.Content
                            position="popper"
                            sideOffset={4}
                            collisionPadding={selectCollisionPadding}
                            className="z-[2000] flex max-h-[min(15rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
                          >
                            <Select.ScrollUpButton className="flex h-6 items-center justify-center border-b border-border-subtle bg-surface text-ink-secondary">
                              <ChevronUp className="h-3.5 w-3.5" />
                            </Select.ScrollUpButton>
                            <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                              {COMUNAS_CORREGIMIENTOS.map((t) => (
                                <Select.Item
                                  key={t.codigo}
                                  value={t.codigo}
                                  className="relative flex cursor-pointer select-none items-center rounded-lg py-2.5 pl-8 pr-3 text-sm text-ink-primary outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent"
                                >
                                  <span className="absolute left-2">
                                    <Select.ItemIndicator>
                                      <Check className="h-3.5 w-3.5 text-accent" />
                                    </Select.ItemIndicator>
                                  </span>
                                  <Select.ItemText>
                                    {t.codigo} · {t.nombre}
                                  </Select.ItemText>
                                </Select.Item>
                              ))}
                            </Select.Viewport>
                            <Select.ScrollDownButton className="flex h-6 items-center justify-center border-t border-border-subtle bg-surface text-ink-secondary">
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Select.ScrollDownButton>
                          </Select.Content>
                        </Select.Portal>
                      </Select.Root>
                    )}
                  />
                  {form.formState.errors.comuna_codigo && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {form.formState.errors.comuna_codigo.message}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label className="mb-1.5 block text-sm font-semibold text-ink-primary">
                    Barrio {isCorregimientoSinBarrios ? '(no aplica)' : '*'}
                  </label>
                  <Controller
                    control={form.control}
                    name="barrio_codigo"
                    render={({ field }) => (
                      <Select.Root
                        value={field.value ?? ''}
                        disabled={!selectedComuna || isCorregimientoSinBarrios}
                        onValueChange={(val) => field.onChange(val || null)}
                      >
                        <Select.Trigger
                          aria-label="Seleccionar barrio"
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-border-strong bg-surface px-3 text-left text-sm text-ink-primary disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted"
                        >
                          <span className="min-w-0 truncate">
                            <Select.Value
                              placeholder={
                                !selectedComuna
                                  ? 'Elige territorio primero'
                                  : isCorregimientoSinBarrios
                                    ? 'Sin barrio oficial en catálogo'
                                    : 'Selecciona barrio...'
                              }
                            />
                          </span>
                          <Select.Icon>
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                          </Select.Icon>
                        </Select.Trigger>
                        <Select.Portal>
                          <Select.Content
                            position="popper"
                            sideOffset={4}
                            collisionPadding={selectCollisionPadding}
                            className="z-[2000] flex max-h-[min(15rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
                          >
                            <Select.ScrollUpButton className="flex h-6 items-center justify-center border-b border-border-subtle bg-surface text-ink-secondary">
                              <ChevronUp className="h-3.5 w-3.5" />
                            </Select.ScrollUpButton>
                            <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                              {barriosDisponibles.map((b) => (
                                <Select.Item
                                  key={b.codigo}
                                  value={b.codigo}
                                  className="relative flex cursor-pointer select-none items-center rounded-lg py-2.5 pl-8 pr-3 text-sm text-ink-primary outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent"
                                >
                                  <span className="absolute left-2">
                                    <Select.ItemIndicator>
                                      <Check className="h-3.5 w-3.5 text-accent" />
                                    </Select.ItemIndicator>
                                  </span>
                                  <Select.ItemText>{b.nombre}</Select.ItemText>
                                </Select.Item>
                              ))}
                            </Select.Viewport>
                            <Select.ScrollDownButton className="flex h-6 items-center justify-center border-t border-border-subtle bg-surface text-ink-secondary">
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Select.ScrollDownButton>
                          </Select.Content>
                        </Select.Portal>
                      </Select.Root>
                    )}
                  />
                  {form.formState.errors.barrio_codigo && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {form.formState.errors.barrio_codigo.message}
                    </p>
                  )}
                </div>
              </div>

              {isCorregimientoSinBarrios && (
                <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-muted p-3 text-xs text-ink-secondary">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>
                    {selectedTerritorio?.nombre} no tiene barrios urbanos oficiales en el catálogo base (su división rural corresponde a veredas, pendiente de habilitación institucional). El registro se guardará sin barrio asignado.
                  </span>
                </div>
              )}

              </section>
              <section aria-label="Foto y ubicación" className="min-w-0 space-y-4 md:col-start-2 md:row-span-2 md:row-start-1">
                <h3 className="border-b border-border-subtle pb-2 text-base font-semibold text-ink-primary">Foto y ubicación</h3>
              {/* 4. Fotografía del establecimiento */}
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-ink-primary">
                  Fotografía del establecimiento *
                </span>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  aria-label="Tomar fotografía con cámara"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Seleccionar fotografía de galería"
                  data-testid="photo-gallery-input"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                  className="hidden"
                />

                {photoState ? (
                  <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
                    <img
                      src={photoState.photoDataUrl}
                      alt="Vista previa del establecimiento"
                      className="max-h-52 w-full rounded-lg object-cover"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-ink-secondary">
                        {(photoState.photoBlob.size / 1024).toFixed(0)} KB · miniatura{' '}
                        {(photoState.thumbnailBlob.size / 1024).toFixed(0)} KB
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:text-accent sm:min-h-[38px]"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-brand-blue" />
                          <span>Cámara</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:text-accent sm:min-h-[38px]"
                        >
                          <ImagePlus className="h-3.5 w-3.5 text-brand-cyan" />
                          <span>Reemplazar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-canvas px-3 py-3 text-xs font-semibold text-ink-primary transition hover:border-brand-blue hover:bg-accent-soft/50"
                    >
                      <Camera className="h-5 w-5 text-brand-blue" />
                      <span>Tomar con cámara</span>
                    </button>
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-canvas px-3 py-3 text-xs font-semibold text-ink-primary transition hover:border-brand-cyan hover:bg-accent-soft/50"
                    >
                      <ImagePlus className="h-5 w-5 text-brand-cyan" />
                      <span>Elegir de galería</span>
                    </button>
                  </div>
                )}

                {(photoError || form.formState.errors.has_foto) && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                    {photoError || form.formState.errors.has_foto?.message}
                  </p>
                )}
              </div>

              {/* Captura Geográfica GPS */}
              <GpsCaptureField
                coordinates={capturedCoords}
                status={gpsStatus}
                errorMessage={gpsError}
                onCapture={captureGPS}
                validationError={form.formState.errors.coordinates?.message}
              />

              </section>
              <section aria-label="Autorización y firma" className="min-w-0 space-y-4 md:col-start-1">
                <h3 className="border-b border-border-subtle pb-2 text-base font-semibold text-ink-primary">Autorización y firma</h3>
              {/* 7. Aceptación de derechos de autor */}
              <div className="rounded-xl border border-border-subtle bg-canvas p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold text-ink-primary">
                    Aceptación de derechos de autor *
                  </span>
                  <span className="text-xs font-semibold text-status-pending">
                    {CURRENT_CONSENT_TERMS.version}
                  </span>
                </div>

                <div>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    {termsExpanded
                      ? CURRENT_CONSENT_TERMS.text
                      : `${CURRENT_CONSENT_TERMS.text.slice(0, 185)}...`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTermsExpanded((v) => !v)}
                    className="mt-1 inline-flex min-h-[32px] items-center text-xs font-semibold text-accent hover:underline"
                  >
                    {termsExpanded ? 'Ocultar texto completo' : 'Leer texto completo'}
                  </button>
                </div>

                <Controller
                  control={form.control}
                  name="derechos_aceptados"
                  render={({ field }) => (
                    <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-border-subtle bg-surface p-2.5">
                      <Checkbox.Root
                        id="derechos-checkbox"
                        checked={field.value === true}
                        onCheckedChange={(checked) =>
                          field.onChange(checked === true ? true : undefined)
                        }
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border-strong bg-surface data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-white"
                      >
                        <Checkbox.Indicator>
                          <Check className="h-3.5 w-3.5" />
                        </Checkbox.Indicator>
                      </Checkbox.Root>
                      <span className="text-xs font-semibold leading-snug text-ink-primary">
                        Acepto la autorización de derechos de uso institucional y tratamiento de imagen del establecimiento.
                      </span>
                    </label>
                  )}
                />
                {form.formState.errors.derechos_aceptados && (
                  <p role="alert" className="text-xs font-semibold text-status-error">
                    {form.formState.errors.derechos_aceptados.message}
                  </p>
                )}
              </div>

              {/* 8. Firma manuscrita electrónica */}
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-ink-primary">
                  Firma manuscrita electrónica *
                </span>
                <SignaturePad
                  onChange={({ hasSignature, blob, previewUrl }) => {
                    setSignatureState({ blob, previewUrl });
                    form.setValue(
                      'has_firma',
                      hasSignature ? true : (undefined as unknown as true),
                      { shouldValidate: true }
                    );
                  }}
                  error={form.formState.errors.has_firma?.message}
                />
              </div>

              </section>
              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-status-error/30 bg-status-error-bg p-3 text-xs font-semibold text-status-error"
                >
                  <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              className="flex flex-col-reverse gap-2 border-t border-border-subtle bg-surface px-4 pt-2.5 sm:flex-row sm:items-center sm:justify-between md:px-6"
              style={{ paddingBottom: 'max(14px, var(--safe-bottom))' }}
            >
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="min-h-[42px] flex-1 rounded-full border border-border-strong px-4 text-sm font-semibold text-ink-primary hover:bg-muted sm:min-h-[44px] sm:flex-initial"
                  >
                    Cancelar
                  </button>
                </Dialog.Close>
                {onSaveDraft && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      const vals = form.getValues();
                      const nombre = vals.nombre.trim();
                      if (nombre.length < 2) {
                        form.setError('nombre', {
                          message: 'Ingresa al menos el nombre para guardar borrador.',
                        });
                        return;
                      }
                      const territorio = getTerritorioByCodigo(vals.comuna_codigo);
                      const barrio = vals.barrio_codigo
                        ? barriosDisponibles.find((b) => b.codigo === vals.barrio_codigo)
                        : undefined;
                      await onSaveDraft({
                        id: crypto.randomUUID(),
                        nombre,
                        responsable: vals.responsable.trim(),
                        comuna_codigo: vals.comuna_codigo || '10',
                        comuna_nombre: territorio?.nombre ?? 'La Candelaria',
                        barrio_codigo: barrio?.codigo ?? null,
                        barrio_nombre: barrio?.nombre ?? null,
                        latitud: capturedCoords?.latitud ?? 6.2442,
                        longitud: capturedCoords?.longitud ?? -75.5812,
                        precision_gps: capturedCoords?.precision_gps ?? 0,
                        fecha_captura: capturedCoords?.fecha_captura ?? new Date().toISOString(),
                        photoBlob: photoState?.photoBlob,
                        thumbnailBlob: photoState?.thumbnailBlob,
                        photoDataUrl: photoState?.photoDataUrl,
                        thumbnailDataUrl: photoState?.thumbnailDataUrl,
                        signatureBlob: signatureState.blob ?? undefined,
                        signaturePreviewUrl: signatureState.previewUrl ?? undefined,
                      });
                      onOpenChange(false);
                    }}
                    className="min-h-[42px] flex-1 rounded-full border border-border-subtle bg-muted px-4 text-sm font-semibold text-ink-secondary hover:text-ink-primary sm:min-h-[44px] sm:flex-initial"
                  >
                    Guardar borrador
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-center text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60 sm:w-auto sm:px-6"
              >
                <Save aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span>
                  {submitting ? 'Guardando...' : 'Guardar registro'}
                </span>
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
