import { useEffect, useId, useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { SignaturePad } from '../form/SignaturePad';
import { ACTOR_DOCUMENT_TYPES, type ActorDocumentType, type InventoryActorSurvey } from '../../types/inventory';

const ACTOR_TYPES = [
  'Operador',
  'Prestador',
  'Institución',
  'Administrador de escenario deportivo',
  'Asociación',
  'Familia silletera',
  'Organización social',
  'Guía',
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
  actorType?: string;
  documentType?: string;
  fictitiousId?: string;
  fictitiousName?: string;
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
    validationErrors.documentType ||
    validationErrors.fictitiousName ||
      validationErrors.actorType ||
      validationErrors.fictitiousId ||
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
      className={`min-w-0 border-t px-0 py-2 sm:px-1 sm:py-2.5 ${
        error ? 'border-status-error bg-status-error-bg/30' : 'border-border-subtle'
      }`}
    >
      <legend className="sr-only">{title}</legend>
      <div className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
          {description && <p className="mt-0.5 text-xs leading-snug text-ink-secondary sm:leading-relaxed">{description}</p>}
        </div>
        <div
          role="radiogroup"
          aria-label={groupAriaLabel}
          className="grid grid-cols-5 items-center gap-1 sm:w-64 sm:gap-1.5"
        >
          {SCALE.map((point) => (
            <label key={point} className="group flex min-h-11 min-w-0 cursor-pointer items-center">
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
                className="flex min-h-11 w-full items-center justify-center rounded-lg border border-border-strong bg-surface text-sm font-semibold text-ink-secondary transition group-hover:border-brand-blue peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-blue peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white"
              >
                {point}
              </span>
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

export function ActorSurveyConsentExample() {
  return (
    <details className="my-2 rounded-lg border border-border-subtle px-3 py-2 text-xs text-ink-secondary">
      <summary className="cursor-pointer py-1 font-semibold text-ink-primary">Plantilla de ejemplo · No vigente</summary>
      <p className="mt-2">Este modelo no autoriza el uso de datos ni imágenes y no se puede firmar.</p>
      <p className="mt-2">
        [Entidad responsable] solicita autorización para [finalidad del tratamiento]. Consulta tus derechos en
        [canal institucional]. Para el uso de imagen se debe indicar por separado [qué imagen, propósito y medios].
      </p>
    </details>
  );
}

interface ActorSurveyPreviewProps {
  capture?: boolean;
  saved?: InventoryActorSurvey | null;
  onCompleted?: (survey: InventoryActorSurvey | null) => void;
}

export function ActorSurveyPreview({ capture = false, saved, onCompleted }: ActorSurveyPreviewProps = {}) {
  const [started, setStarted] = useState(false);
  const [replaceSaved, setReplaceSaved] = useState(false);
  return (
    <section aria-labelledby="actor-survey-title" className="my-4 border-t border-border-subtle pt-4">
      <h2 id="actor-survey-title" className="font-display text-lg font-semibold">Encuesta del actor del punto</h2>
      <p className="mt-1 text-sm text-ink-secondary">
        Para la persona que atendió al recolector y explicó los datos del punto.
      </p>
      {capture && saved && !replaceSaved ? (
        <div className="mt-3 rounded-lg border border-border-subtle p-3">
          <p role="status" className="text-sm font-semibold">Encuesta de prueba completa: {(saved.respuestas.reduce((sum, item) => sum + item, 0) / 8).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 5</p>
          <button type="button" className="min-h-11 text-sm text-accent" onClick={() => {
            onCompleted?.(null);
            setReplaceSaved(true);
          }}>Volver a diligenciar</button>
        </div>
      ) : <details className="mt-3" onToggle={(event) => { if (event.currentTarget.open) setStarted(true); }}>
        <summary className="min-h-11 cursor-pointer rounded-lg py-2 text-sm font-semibold text-accent">{capture ? 'Diligenciar encuesta de prueba' : 'Probar encuesta'}</summary>
        {started && <ActorSurvey capture={capture} onCompleted={onCompleted} />}
      </details>}
    </section>
  );
}

function ActorSurvey({ capture, onCompleted }: { capture: boolean; onCompleted?: ActorSurveyPreviewProps['onCompleted'] }) {
  const documentHelpId = useId();
  const [actorType, setActorType] = useState('');
  const [documentType, setDocumentType] = useState<ActorDocumentType | ''>('');
  const [fictitiousId, setFictitiousId] = useState('');
  const [fictitiousName, setFictitiousName] = useState('');
  const [scores, setScores] = useState<DimensionScores>(createEmptyScores);
  const [globalValuation, setGlobalValuation] = useState<number | null>(null);
  const [recommendation, setRecommendation] = useState<number | null>(null);
  const [bestPart, setBestPart] = useState('');
  const [whatToImprove, setWhatToImprove] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [dataAuthAccepted, setDataAuthAccepted] = useState(false);
  const [imageAuthAccepted, setImageAuthAccepted] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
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

  useEffect(() => {
    if (capture && !reviewRequested) onCompleted?.(null);
  }, [capture, reviewRequested, onCompleted]);

  const resetDemo = () => {
    setDocumentType('');
    setActorType('');
    setFictitiousId('');
    setFictitiousName('');
    setScores(createEmptyScores());
    setGlobalValuation(null);
    setRecommendation(null);
    setBestPart('');
    setWhatToImprove('');
    setSuggestions('');
    setDataAuthAccepted(false);
    setImageAuthAccepted(false);
    setSignatureUrl(null);
    setSignatureResetCount((count) => count + 1);
    setErrors(EMPTY_ERRORS);
    setValidationAttempted(false);
    setReviewRequested(false);
  };

  const handleReview = () => {
    const nextErrors: ValidationErrors = { dimensions: {} };

    if (!actorType) {
      nextErrors.actorType = 'Selecciona un tipo de actor.';
    }
    if (!documentType) nextErrors.documentType = 'Selecciona un tipo de documento.';
    if (!fictitiousId.trim()) {
      nextErrors.fictitiousId = 'Ingresa un número de documento ficticio.';
    } else if (capture && !/^QA-[0-9]{3,12}$/.test(fictitiousId.trim())) {
      nextErrors.fictitiousId = 'El número debe empezar por QA- y tener entre 3 y 12 dígitos después del guion.';
    }
    if (Array.from(fictitiousName.trim()).length < 2) {
      nextErrors.fictitiousName = 'Ingresa un nombre ficticio.';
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
    if (dataAuthAccepted && !signatureUrl) {
      nextErrors.signature = 'Dibuja una firma ficticia de prueba antes de revisar la respuesta simulada.';
    }

    setErrors(nextErrors);
    setValidationAttempted(true);

    if (hasValidationErrors(nextErrors)) {
      setReviewRequested(false);
      return;
    }

    if (capture && documentType && signatureUrl && globalValuation !== null && recommendation !== null) {
      onCompleted?.({
        tipo_actor: actorType,
        tipo_documento: documentType,
        numero_documento: fictitiousId.trim(),
        nombre: fictitiousName.trim(),
        respuestas: DIMENSIONS.map(({ id }) => scores[id]!),
        valoracion_global: globalValuation,
        recomendacion: recommendation,
        mejor_parte: bestPart.trim() || undefined,
        mejoraria: whatToImprove.trim() || undefined,
        sugerencias: suggestions.trim() || undefined,
        autoriza_datos: dataAuthAccepted,
        autoriza_imagen: imageAuthAccepted,
        firma_data_url: signatureUrl,
      });
    }
    setReviewRequested(true);
  };

  return (
    <div
      className="mt-2 space-y-4"
      onKeyDown={(event) => {
        // Preview text fields must not implicitly submit the parent inventory form.
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'text') {
          event.preventDefault();
        }
      }}
    >
      <p className="flex items-start gap-2 rounded-lg border border-status-pending/30 bg-status-pending-bg px-3 py-2.5 text-xs leading-relaxed">
        <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-status-pending" />
        <span>{capture ? 'Solo datos y firmas ficticios. La encuesta de prueba se guarda con la ficha.' : 'Usa solo datos y firmas ficticios. Nada se guarda ni se envía.'}</span>
      </p>
      <div className="space-y-5">
          <div className="min-w-0 space-y-5">
            <section
              aria-labelledby="pilot-context-heading"
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5"
            >
              <div className="mb-4">
                <h2 id="pilot-context-heading" className="font-display text-lg font-semibold">
                  Persona que respondió
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Datos ficticios para probar la encuesta en esta ficha.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Tipo de actor *</span>
                    <select
                      aria-label="Tipo de actor"
                      aria-invalid={Boolean(errors.actorType)}
                      value={actorType}
                      onChange={(event) => {
                        setActorType(event.target.value);
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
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
                    <span className="mb-1.5 block text-sm font-semibold">Tipo de documento *</span>
                    <select
                      aria-label="Tipo de documento"
                      aria-invalid={Boolean(errors.documentType)}
                      value={documentType}
                      onChange={(event) => {
                        setDocumentType(event.target.value as ActorDocumentType | '');
                        setReviewRequested(false);
                        clearFieldError('documentType');
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
                      }}
                      className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base focus:border-brand-blue"
                    >
                      <option value="">Selecciona un documento</option>
                      {ACTOR_DOCUMENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  {errors.documentType && <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.documentType}</p>}
                </div>

                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Número de documento *</span>
                    <input
                      type="text"
                      aria-label="Número de documento"
                      aria-invalid={Boolean(errors.fictitiousId)}
                      aria-describedby={capture || errors.fictitiousId ? documentHelpId : undefined}
                      autoComplete="off"
                      maxLength={64}
                      value={fictitiousId}
                      onChange={(event) => {
                        setFictitiousId(event.target.value);
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
                        setReviewRequested(false);
                        if (event.target.value.trim()) {
                          clearFieldError('fictitiousId');
                        }
                      }}
                      className={`min-h-11 w-full rounded-xl border bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue ${
                        errors.fictitiousId ? 'border-status-error' : 'border-border-strong'
                      }`}
                    />
                  </label>
                  {errors.fictitiousId ? (
                    <p id={documentHelpId} role="alert" className="mt-1 text-xs font-semibold text-status-error">
                      {errors.fictitiousId}
                    </p>
                  ) : capture ? (
                    <p id={documentHelpId} className="mt-1 text-xs text-ink-secondary">
                      Escribe QA- seguido de 3 a 12 dígitos. No uses un documento real.
                    </p>
                  ) : null}
                </div>

                <div className="min-w-0">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold">Nombre completo *</span>
                    <input
                      type="text"
                      aria-label="Nombre completo"
                      aria-invalid={Boolean(errors.fictitiousName)}
                      autoComplete="off"
                      maxLength={80}
                      placeholder="Ej. Participante ficticio A"
                      value={fictitiousName}
                      onChange={(event) => {
                        setFictitiousName(event.target.value);
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
                        if (event.target.value.trim()) clearFieldError('fictitiousName');
                        setReviewRequested(false);
                      }}
                      className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                    />
                  </label>
                  {errors.fictitiousName && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-status-error">{errors.fictitiousName}</p>
                  )}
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
                    1 = bajo, 5 = alto. El promedio no incluye la valoración global.
                  </p>
                </div>
              </div>

              <div>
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
                  {capture ? 'No uses datos ni firma reales. La firma acompaña la autorización de prueba.'
                    : 'Casillas sin premarcar y firma en memoria exclusivamente para validar la pantalla. No se envía ni se guarda.'}
                </p>
              </div>

              <div className="space-y-4">
                <ActorSurveyConsentExample />
                <div>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3">
                    <input
                      type="checkbox"
                      checked={dataAuthAccepted}
                      aria-invalid={Boolean(errors.dataAuth)}
                      onChange={(event) => {
                        setDataAuthAccepted(event.target.checked);
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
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
                        {capture ? 'Esta casilla no autoriza el tratamiento de datos reales.'
                          : 'No autoriza tratamiento real ni genera un registro persistente.'}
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
                        setSignatureResetCount((count) => count + 1);
                        setSignatureUrl(null);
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
                  {dataAuthAccepted ? <SignaturePad
                    ariaLabel="Área de firma simulada de demostración"
                    clearLabel="Borrar firma"
                    helperText={capture ? 'Dibuja una firma ficticia. Se guarda con la ficha de prueba.' : 'Firma simulada en memoria. No se guarda ni se envía.'}
                    resetTrigger={signatureResetCount}
                    error={errors.signature}
                    onChange={({ hasSignature: signed, previewUrl }) => {
                      setSignatureUrl(signed ? previewUrl : null);
                      setReviewRequested(false);
                      if (signed) {
                        clearFieldError('signature');
                      }
                    }}
                  /> : (
                    <p className="rounded-lg bg-muted p-3 text-xs text-ink-secondary">
                      Firma bloqueada. La casilla de tratamiento de datos habilita el recuadro.
                    </p>
                  )}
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
                {capture ? 'Terminar encuesta de prueba' : 'Revisar respuesta simulada'}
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
                      Tipo de actor: {actorType} · Autorización de imagen simulada: {imageAuthAccepted ? 'marcada' : 'no marcada'}.
                    </p>
                    <p className="text-xs font-semibold text-ink-secondary">
                      {capture ? 'Encuesta de prueba completa. Guarda la ficha para sincronizarla.'
                        : 'Resultado simulado en memoria. No se guardó ni se envió.'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-4 ">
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


          </aside>
        </div>
    </div>
  );
}
