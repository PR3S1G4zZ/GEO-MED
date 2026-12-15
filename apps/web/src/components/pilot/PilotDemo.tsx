import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { SignaturePad } from '../form/SignaturePad';

const PILOT_ROUTES = [
  'Ruta Deporte',
  'Santa Elena · Cultura',
  'Santa Elena · Social',
  'Santa Elena · Deporte',
] as const;

const ACTOR_TYPES = [
  'Operador',
  'Prestador',
  'Institución',
  'Medio',
  'Comunidad',
  'Otro',
] as const;

interface PilotDimension {
  id: string;
  name: string;
  description: string;
}

const DIMENSIONS: readonly PilotDimension[] = [
  {
    id: 'organizacion',
    name: 'Organización',
    description: 'Convocatoria, puntualidad, claridad de la información previa y atención del equipo.',
  },
  {
    id: 'guianza_narrativa',
    name: 'Guianza y narrativa',
    description: 'Calidad del guion, conocimiento del guía, interés de los contenidos y claridad del mensaje.',
  },
  {
    id: 'itinerario_tiempos',
    name: 'Itinerario y tiempos',
    description: 'Duración de las paradas, ritmo del recorrido y orden de los puntos.',
  },
  {
    id: 'experiencias',
    name: 'Experiencias',
    description: 'Calidad, originalidad y diferenciación de cada experiencia incluida.',
  },
  {
    id: 'accesibilidad_inclusion',
    name: 'Accesibilidad e inclusión',
    description: 'Facilidad de acceso, señalización, información y condiciones para personas con movilidad reducida.',
  },
  {
    id: 'seguridad',
    name: 'Seguridad',
    description: 'Sensación de seguridad, medidas de cuidado y señalización.',
  },
  {
    id: 'sostenibilidad',
    name: 'Sostenibilidad',
    description: 'Cuidado del entorno, respeto por la comunidad y manejo de residuos.',
  },
  {
    id: 'servicios',
    name: 'Servicios',
    description: 'Transporte, refrigerios, baños y servicios complementarios.',
  },
];

const SCALE = [1, 2, 3, 4, 5] as const;

type DimensionScores = Record<string, number | null>;

function createEmptyScores(): DimensionScores {
  return Object.fromEntries(DIMENSIONS.map((dimension) => [dimension.id, null]));
}

interface ValidationErrors {
  pilotRoute?: string;
  actorType?: string;
  fictitiousOrigin?: string;
  dimensions: Record<string, string>;
  globalValuation?: string;
  recommendation?: string;
  dataAuth?: string;
  signature?: string;
}

const EMPTY_ERRORS: ValidationErrors = {
  dimensions: {},
};

function hasValidationErrors(validationErrors: ValidationErrors): boolean {
  return Boolean(
    validationErrors.pilotRoute ||
      validationErrors.actorType ||
      validationErrors.fictitiousOrigin ||
      Object.keys(validationErrors.dimensions).length > 0 ||
      validationErrors.globalValuation ||
      validationErrors.recommendation ||
      validationErrors.dataAuth ||
      validationErrors.signature
  );
}

interface ScaleRadioGroupProps {
  name: string;
  title: string;
  description?: string;
  groupAriaLabel: string;
  optionLabelPrefix: string;
  value: number | null;
  error?: string;
  onChange: (point: number) => void;
}

function ScaleRadioGroup({
  name,
  title,
  description,
  groupAriaLabel,
  optionLabelPrefix,
  value,
  error,
  onChange,
}: ScaleRadioGroupProps) {
  return (
    <fieldset
      className={`rounded-xl border p-3 sm:px-4 ${
        error ? 'border-status-error bg-status-error-bg/30' : 'border-border-subtle bg-canvas/60'
      }`}
    >
      <legend className="sr-only">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">{description}</p>}
        </div>
        <div
          role="radiogroup"
          aria-label={groupAriaLabel}
          className="flex items-center justify-between gap-2 sm:justify-end"
        >
          {SCALE.map((point) => (
            <label key={point} className="group flex min-h-11 min-w-11 cursor-pointer flex-col items-center gap-1">
              <input
                type="radio"
                name={name}
                value={point}
                aria-label={`${optionLabelPrefix}: ${point} de 5`}
                checked={value === point}
                onChange={() => onChange(point)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-surface text-sm font-semibold text-ink-secondary transition group-hover:border-brand-blue peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-blue peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white"
              >
                {point}
              </span>
              <span className="text-[10px] text-ink-muted">{point === 1 ? 'Bajo' : point === 5 ? 'Alto' : '\u00a0'}</span>
            </label>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-status-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}

interface PilotDemoProps {
  onClose: () => void;
}

export function PilotDemo({ onClose }: PilotDemoProps) {
  const [pilotRoute, setPilotRoute] = useState('');
  const [actorType, setActorType] = useState('');
  const [fictitiousOrigin, setFictitiousOrigin] = useState('');
  const [fictitiousAlias, setFictitiousAlias] = useState('');
  const [scores, setScores] = useState<DimensionScores>(createEmptyScores);
  const [globalValuation, setGlobalValuation] = useState<number | null>(null);
  const [recommendation, setRecommendation] = useState<number | null>(null);
  const [bestPart, setBestPart] = useState('');
  const [whatToImprove, setWhatToImprove] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [dataAuthAccepted, setDataAuthAccepted] = useState(false);
  const [imageAuthAccepted, setImageAuthAccepted] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [signatureResetCount, setSignatureResetCount] = useState(0);
  const [errors, setErrors] = useState<ValidationErrors>(EMPTY_ERRORS);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [reviewRequested, setReviewRequested] = useState(false);

  const answeredCount = useMemo(
    () => Object.values(scores).filter((score) => score !== null).length,
    [scores]
  );

  const average = useMemo(() => {
    if (answeredCount === 0) return null;
    const total = Object.values(scores).reduce<number>((sum, score) => sum + (score ?? 0), 0);
    return total / answeredCount;
  }, [answeredCount, scores]);

  const allDimensionsAnswered = answeredCount === DIMENSIONS.length;
  const adjustmentAlert = allDimensionsAnswered && average !== null && average < 4;

  const formattedAverage = average === null
    ? '—'
    : new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(average);

  const hasAnyError = hasValidationErrors(errors);

  const clearFieldError = (field: Exclude<keyof ValidationErrors, 'dimensions'>) => {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const resetDemo = () => {
    setPilotRoute('');
    setActorType('');
    setFictitiousOrigin('');
    setFictitiousAlias('');
    setScores(createEmptyScores());
    setGlobalValuation(null);
    setRecommendation(null);
    setBestPart('');
    setWhatToImprove('');
    setSuggestions('');
    setDataAuthAccepted(false);
    setImageAuthAccepted(false);
    setHasSignature(false);
    setSignatureResetCount((count) => count + 1);
    setErrors(EMPTY_ERRORS);
    setValidationAttempted(false);
    setReviewRequested(false);
  };

  const handleReview = () => {
    const nextErrors: ValidationErrors = { dimensions: {} };

    if (!pilotRoute) {
      nextErrors.pilotRoute = 'Selecciona un recorrido piloto.';
    }
    if (!actorType) {
      nextErrors.actorType = 'Selecciona un tipo de actor.';
    }
    if (!fictitiousOrigin.trim()) {
      nextErrors.fictitiousOrigin = 'Ingresa una procedencia ficticia para revisar la respuesta.';
    }
    for (const dim of DIMENSIONS) {
      if (scores[dim.id] === null) {
        nextErrors.dimensions[dim.id] = `Selecciona una calificación para ${dim.name}.`;
      }
    }
    if (globalValuation === null) {
      nextErrors.globalValuation = 'Selecciona la valoración global del recorrido.';
    }
    if (recommendation === null) {
      nextErrors.recommendation = 'Selecciona la probabilidad de recomendar la ruta.';
    }
    if (!dataAuthAccepted) {
      nextErrors.dataAuth = 'Marca la autorización de datos de prueba para continuar.';
    }
    if (!hasSignature) {
      nextErrors.signature = 'Dibuja una firma ficticia de prueba antes de revisar la respuesta simulada.';
    }

    setErrors(nextErrors);
    setValidationAttempted(true);

    if (hasValidationErrors(nextErrors)) {
      setReviewRequested(false);
      return;
    }

    setReviewRequested(true);
  };

  return (
    <div className="min-h-[100dvh] overflow-y-auto bg-canvas text-ink-primary">
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-tight sm:text-base">GEO-MED</p>
            <p className="truncate text-xs text-ink-secondary">Recorrido piloto · Anexo B (demostración)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink-primary hover:border-brand-blue hover:bg-accent-soft hover:text-accent sm:px-4 sm:text-sm"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Volver al mapa
          </button>
        </div>
      </header>

      <main aria-label="Formulario demostrativo del Anexo B" className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-status-pending/40 bg-status-pending-bg px-3.5 py-1.5 text-xs font-bold text-status-pending">
              Demo: usa solo datos y firmas ficticios
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
                Anexo B · Evaluación simulada
              </p>
              <h1 id="pilot-demo-title" className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Evaluación del recorrido piloto
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                Demostración independiente para validar el flujo del Anexo B. No aplica a cada punto del inventario,
                no bloquea el guardado ni la sincronización de la ficha A+C, y nunca guarda, sube ni transmite datos o
                firmas reales.
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-status-pending/30 bg-status-pending-bg p-4 text-sm leading-relaxed text-ink-primary">
            <div className="flex items-start gap-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-status-pending" />
              <p>
                Ingresa únicamente datos ficticios y trazos de prueba. Todo vive solo en memoria de esta pantalla y se
                descarta al salir o restablecer.
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
          <div className="min-w-0 space-y-5">
            <section
              aria-labelledby="pilot-context-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4">
                <h2 id="pilot-context-heading" className="font-display text-lg font-semibold">
                  Contexto de la demostración
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Identificación sintética del recorrido y perfil del actor evaluador.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Recorrido piloto *</span>
                    <select
                      aria-label="Recorrido piloto"
                      aria-invalid={Boolean(errors.pilotRoute)}
                      value={pilotRoute}
                      onChange={(event) => {
                        setPilotRoute(event.target.value);
                        setReviewRequested(false);
                        clearFieldError('pilotRoute');
                      }}
                      className={`min-h-11 w-full rounded-xl border bg-surface px-3 text-base focus:border-brand-blue ${
                        errors.pilotRoute ? 'border-status-error' : 'border-border-strong'
                      }`}
                    >
                      <option value="">Selecciona un recorrido</option>
                      {PILOT_ROUTES.map((route) => (
                        <option key={route} value={route}>
                          {route}
                        </option>
                      ))}
                    </select>
                  </label>
                  {errors.pilotRoute && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {errors.pilotRoute}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Tipo de actor *</span>
                    <select
                      aria-label="Tipo de actor"
                      aria-invalid={Boolean(errors.actorType)}
                      value={actorType}
                      onChange={(event) => {
                        setActorType(event.target.value);
                        setReviewRequested(false);
                        clearFieldError('actorType');
                      }}
                      className={`min-h-11 w-full rounded-xl border bg-surface px-3 text-base focus:border-brand-blue ${
                        errors.actorType ? 'border-status-error' : 'border-border-strong'
                      }`}
                    >
                      <option value="">Selecciona un tipo</option>
                      {ACTOR_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </label>
                  {errors.actorType && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {errors.actorType}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Procedencia ficticia *</span>
                    <input
                      type="text"
                      aria-label="Procedencia ficticia"
                      aria-invalid={Boolean(errors.fictitiousOrigin)}
                      autoComplete="off"
                      maxLength={120}
                      placeholder="Ej. Comuna 11 / Visitante ficticio"
                      value={fictitiousOrigin}
                      onChange={(event) => {
                        setFictitiousOrigin(event.target.value);
                        setReviewRequested(false);
                        if (event.target.value.trim()) {
                          clearFieldError('fictitiousOrigin');
                        }
                      }}
                      className={`min-h-11 w-full rounded-xl border bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue ${
                        errors.fictitiousOrigin ? 'border-status-error' : 'border-border-strong'
                      }`}
                    />
                  </label>
                  <span className="mt-1 block text-xs text-ink-muted">
                    Usa un lugar o perfil inventado; no ingreses direcciones ni datos reales.
                  </span>
                  {errors.fictitiousOrigin && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {errors.fictitiousOrigin}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Nombre o alias ficticio (opcional)</span>
                    <input
                      type="text"
                      aria-label="Nombre o alias ficticio"
                      autoComplete="off"
                      maxLength={80}
                      placeholder="Ej. Participante ficticio A"
                      value={fictitiousAlias}
                      onChange={(event) => {
                        setFictitiousAlias(event.target.value);
                        setReviewRequested(false);
                      }}
                      className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                    />
                  </label>
                  <span className="mt-1 block text-xs text-ink-muted">
                    Opcional; solo alias inventado para la demostración.
                  </span>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="pilot-dimensions-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 id="pilot-dimensions-heading" className="font-display text-lg font-semibold">
                    Ocho dimensiones de evaluación (Anexo B)
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Califica cada dimensión de 1 a 5. Su promedio se calcula aparte de la valoración global.
                  </p>
                </div>
                <p className="text-xs font-medium text-ink-muted">Escala 1 (bajo) a 5 (alto)</p>
              </div>

              <div className="space-y-3">
                {DIMENSIONS.map((dimension) => (
                  <ScaleRadioGroup
                    key={dimension.id}
                    name={`dimension-${dimension.id}`}
                    title={dimension.name}
                    description={dimension.description}
                    groupAriaLabel={`Calificación de ${dimension.name}`}
                    optionLabelPrefix={dimension.name}
                    value={scores[dimension.id] ?? null}
                    error={errors.dimensions[dimension.id]}
                    onChange={(point) => {
                      setScores((current) => ({ ...current, [dimension.id]: point }));
                      setReviewRequested(false);
                      setErrors((current) => {
                        if (!current.dimensions[dimension.id]) return current;
                        const nextDimensions = { ...current.dimensions };
                        delete nextDimensions[dimension.id];
                        return { ...current, dimensions: nextDimensions };
                      });
                    }}
                  />
                ))}
              </div>
            </section>

            <section
              aria-labelledby="pilot-global-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4">
                <h2 id="pilot-global-heading" className="font-display text-lg font-semibold">
                  Valoración global y recomendación
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Escalas independientes del Anexo B. No se mezclan con el promedio de las ocho dimensiones.
                </p>
              </div>
              <div className="space-y-3">
                <ScaleRadioGroup
                  name="valoracion-global"
                  title="Valoración global del recorrido (1 a 5)"
                  description="Calificación general de la experiencia completa del recorrido piloto."
                  groupAriaLabel="Valoración global del recorrido (1 a 5)"
                  optionLabelPrefix="Valoración global del recorrido"
                  value={globalValuation}
                  error={errors.globalValuation}
                  onChange={(point) => {
                    setGlobalValuation(point);
                    setReviewRequested(false);
                    clearFieldError('globalValuation');
                  }}
                />
                <ScaleRadioGroup
                  name="probabilidad-recomendar"
                  title="Probabilidad de recomendar la ruta (1 a 5)"
                  description="Disposición para recomendar este recorrido piloto a otras personas."
                  groupAriaLabel="Probabilidad de recomendar la ruta (1 a 5)"
                  optionLabelPrefix="Probabilidad de recomendar la ruta"
                  value={recommendation}
                  error={errors.recommendation}
                  onChange={(point) => {
                    setRecommendation(point);
                    setReviewRequested(false);
                    clearFieldError('recommendation');
                  }}
                />
              </div>
            </section>

            <section
              aria-labelledby="pilot-feedback-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4">
                <h2 id="pilot-feedback-heading" className="font-display text-lg font-semibold">
                  Preguntas abiertas (Anexo B)
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Campos opcionales para texto ficticio; no escribas nombres, teléfonos ni datos reales.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">¿Qué fue lo mejor del recorrido?</span>
                  <textarea
                    aria-label="¿Qué fue lo mejor del recorrido?"
                    rows={4}
                    maxLength={1000}
                    value={bestPart}
                    onChange={(event) => {
                      setBestPart(event.target.value);
                      setReviewRequested(false);
                    }}
                    placeholder="Texto ficticio sobre fortalezas del recorrido..."
                    className="w-full resize-y rounded-xl border border-border-strong bg-surface p-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">¿Qué mejoraría?</span>
                  <textarea
                    aria-label="¿Qué mejoraría?"
                    rows={4}
                    maxLength={1000}
                    value={whatToImprove}
                    onChange={(event) => {
                      setWhatToImprove(event.target.value);
                      setReviewRequested(false);
                    }}
                    placeholder="Texto ficticio sobre oportunidades de mejora..."
                    className="w-full resize-y rounded-xl border border-border-strong bg-surface p-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Sugerencias</span>
                  <textarea
                    aria-label="Sugerencias"
                    rows={4}
                    maxLength={1000}
                    value={suggestions}
                    onChange={(event) => {
                      setSuggestions(event.target.value);
                      setReviewRequested(false);
                    }}
                    placeholder="Sugerencia ficticia adicional..."
                    className="w-full resize-y rounded-xl border border-border-strong bg-surface p-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                </label>
              </div>
            </section>

            <section
              aria-labelledby="pilot-consent-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4">
                <h2 id="pilot-consent-heading" className="font-display text-lg font-semibold">
                  Autorizaciones simuladas y firma de prueba
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Casillas sin premarcar y firma en memoria exclusivamente para validar la experiencia de pantalla. No
                  guarda, sube ni transmite nada.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3">
                    <input
                      type="checkbox"
                      checked={dataAuthAccepted}
                      aria-invalid={Boolean(errors.dataAuth)}
                      onChange={(event) => {
                        setDataAuthAccepted(event.target.checked);
                        setReviewRequested(false);
                        if (event.target.checked) {
                          clearFieldError('dataAuth');
                        }
                      }}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-border-strong accent-accent"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-semibold text-ink-primary">
                        Autorización de tratamiento de datos de prueba (demo) *
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-secondary">
                        Obligatoria solo para simular el cierre en esta demo. No autoriza tratamiento real de datos ni
                        genera registro en servidor o dispositivo.
                      </span>
                    </span>
                  </label>
                  {errors.dataAuth && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {errors.dataAuth}
                    </p>
                  )}
                </div>

                <div>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3">
                    <input
                      type="checkbox"
                      checked={imageAuthAccepted}
                      onChange={(event) => {
                        setImageAuthAccepted(event.target.checked);
                        setReviewRequested(false);
                      }}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-border-strong accent-accent"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-semibold text-ink-primary">
                        Autorización simulada de uso de imagen (solo prueba, opcional)
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-secondary">
                        Casilla independiente y opcional. Esta demo no captura, almacena ni envía fotografías.
                      </span>
                    </span>
                  </label>
                </div>

                <div>
                  <span className="mb-1.5 block text-sm font-semibold text-ink-primary">
                    Firma ficticia de demostración *
                  </span>
                  <SignaturePad
                    ariaLabel="Área de firma simulada de demostración"
                    clearLabel="Borrar firma"
                    helperText="Firma simulada solo para demostración en memoria. Nunca se guarda, sube ni transmite."
                    resetTrigger={signatureResetCount}
                    error={errors.signature}
                    onChange={({ hasSignature: signed }) => {
                      setHasSignature(signed);
                      setReviewRequested(false);
                      if (signed) {
                        clearFieldError('signature');
                      }
                    }}
                  />
                </div>
              </div>
            </section>

            {validationAttempted && hasAnyError && !reviewRequested && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-status-error/30 bg-status-error-bg p-3 text-sm font-semibold text-status-error"
              >
                <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Completa los campos marcados arriba antes de revisar la respuesta simulada.</span>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <button
                type="button"
                onClick={resetDemo}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold text-ink-primary hover:bg-muted"
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                Restablecer demo
              </button>
              <button
                type="button"
                onClick={handleReview}
                className="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover"
              >
                Revisar respuesta simulada
              </button>
            </div>

            {reviewRequested && (
              <div
                role="status"
                aria-label="Resultado simulado"
                aria-live="polite"
                className={`rounded-2xl border p-4 text-sm leading-relaxed ${
                  adjustmentAlert
                    ? 'border-status-pending/30 bg-status-pending-bg text-ink-primary'
                    : 'border-status-synced/30 bg-status-synced-bg text-ink-primary'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      Promedio de las ocho dimensiones: {formattedAverage} / 5{' '}
                      {adjustmentAlert
                        ? '(menor que 4,0: activa alerta de ajuste del equipo piloto).'
                        : '(mayor o igual a 4,0: no activa alerta de ajuste).'}
                    </p>
                    <p>
                      Valoración global: {globalValuation} / 5 · Recomendación: {recommendation} / 5
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Contexto: {pilotRoute} · {actorType} · {fictitiousOrigin.trim()}
                      {fictitiousAlias.trim() ? ` · Alias: ${fictitiousAlias.trim()}` : ''} · Autorización imagen
                      simulada: {imageAuthAccepted ? 'marcada' : 'no marcada'}.
                    </p>
                    <p className="text-xs font-semibold text-ink-secondary">
                      Resultado simulado en memoria. No se guardó ni se envió.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <section aria-label="Resumen del puntaje" className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                Promedio de las ocho dimensiones
              </p>
              <div className="mt-2 flex items-end justify-between gap-3">
                <span data-testid="pilot-average" className="font-display text-3xl font-bold tabular-nums text-ink-primary">
                  {average === null ? '—' : `${formattedAverage} / 5`}
                </span>
                <span className="pb-1 text-sm text-ink-secondary">{answeredCount}/8 respondidas</span>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${(answeredCount / DIMENSIONS.length) * 100}%` }}
                />
              </div>
              <div className="mt-4 rounded-xl border border-border-subtle bg-canvas p-3 text-sm leading-relaxed" aria-live="polite">
                {!allDimensionsAnswered
                  ? 'Completa las ocho dimensiones para evaluar el promedio frente al umbral 4,0.'
                  : adjustmentAlert
                    ? 'Alerta de ajuste: el promedio de las ocho dimensiones es menor que 4,0.'
                    : 'El promedio de las ocho dimensiones es mayor o igual a 4,0 y no activa alerta de ajuste.'}
              </div>

              <div className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                  Escalas separadas
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Valoración global</span>
                  <span className="font-semibold tabular-nums">
                    {globalValuation === null ? 'Sin responder' : `${globalValuation} / 5`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Recomendación</span>
                  <span className="font-semibold tabular-nums">
                    {recommendation === null ? 'Sin responder' : `${recommendation} / 5`}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">No alteran el promedio de las ocho dimensiones.</p>
              </div>
            </section>

            <section
              aria-label="Límites de la demostración"
              className="rounded-2xl border border-border-subtle bg-surface p-4 text-sm leading-relaxed shadow-sm"
            >
              <h2 className="font-semibold">Límites de esta pantalla</h2>
              <ul className="mt-2 space-y-1.5 text-ink-secondary">
                <li>• Demo independiente: no aplica a cada punto del inventario.</li>
                <li>• No bloquea el guardado ni la sincronización de la ficha A+C.</li>
                <li>• Las respuestas y la firma viven solo en memoria y se descartan al salir.</li>
                <li>• Cero escrituras en IndexedDB o localStorage y cero envíos al servidor.</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
