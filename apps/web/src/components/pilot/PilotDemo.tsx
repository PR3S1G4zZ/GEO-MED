import { useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw, TriangleAlert } from 'lucide-react';

const PILOT_ROUTES = [
  { value: 'deporte', label: 'Deporte' },
  { value: 'santa-elena-cultura', label: 'Santa Elena · Cultura' },
  { value: 'santa-elena-social', label: 'Santa Elena · Social' },
  { value: 'santa-elena-deporte', label: 'Santa Elena · Deporte' },
];

const ACTOR_TYPES = [
  { value: 'deportista', label: 'Deportista' },
  { value: 'entrenador', label: 'Entrenador/a' },
  { value: 'liderazgo-comunitario', label: 'Liderazgo comunitario' },
  { value: 'actor-institucional', label: 'Actor institucional' },
  { value: 'otro', label: 'Otro tipo de actor' },
];

const DIMENSIONS = Array.from({ length: 8 }, (_, index) => index + 1);
const SCALE = [1, 2, 3, 4, 5];
const EMPTY_SCORES: Record<number, number | null> = Object.fromEntries(
  DIMENSIONS.map((dimension) => [dimension, null])
);

interface PilotDemoProps {
  onClose: () => void;
}

export function PilotDemo({ onClose }: PilotDemoProps) {
  const [pilotRoute, setPilotRoute] = useState('');
  const [actorName, setActorName] = useState('');
  const [actorType, setActorType] = useState('');
  const [scores, setScores] = useState(EMPTY_SCORES);
  const [comments, setComments] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [reviewRequested, setReviewRequested] = useState(false);

  const answeredCount = useMemo(
    () => Object.values(scores).filter((score) => score !== null).length,
    [scores]
  );
  const average = useMemo(() => {
    if (answeredCount === 0) return null;
    const total = Object.values(scores).reduce<number>(
      (sum, score) => sum + (score ?? 0),
      0
    );
    return total / answeredCount;
  }, [answeredCount, scores]);
  const allDimensionsAnswered = answeredCount === DIMENSIONS.length;
  const reviewRequired = allDimensionsAnswered && average !== null && average < 4;
  const canReview = Boolean(pilotRoute && actorName.trim() && actorType && allDimensionsAnswered);

  const formattedAverage = average === null
    ? '—'
    : new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(average);

  const resetDemo = () => {
    setPilotRoute('');
    setActorName('');
    setActorType('');
    setScores({ ...EMPTY_SCORES });
    setComments('');
    setSuggestions('');
    setReviewRequested(false);
  };

  return (
    <div className="min-h-[100dvh] overflow-y-auto bg-canvas text-ink-primary">
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-tight sm:text-base">GEO-MED</p>
            <p className="truncate text-xs text-ink-secondary">Recorrido piloto · evaluación participativa</p>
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

      <main aria-label="Demostración de recorrido piloto" className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-end">
          <div className="space-y-3">
            <span className="inline-flex rounded-full border border-status-pending/30 bg-status-pending-bg px-3 py-1 text-xs font-bold text-status-pending">
              Demo · reglas de participación por confirmar
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">Demostración sintética</p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Evaluación del recorrido piloto
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                Prueba el flujo de selección, valoración y comentarios con datos ficticios. Esta pantalla no registra ni sincroniza respuestas.
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-status-pending/30 bg-status-pending-bg p-4 text-sm leading-relaxed text-ink-primary">
            <div className="flex items-start gap-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-status-pending" />
              <p>
                Usa un nombre ficticio. No ingreses datos reales, documentos, contactos, fotos, firmas ni autorizaciones.
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
          <div className="min-w-0 space-y-5">
            <section aria-labelledby="pilot-context-heading" className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5">
              <div className="mb-4">
                <h2 id="pilot-context-heading" className="font-display text-lg font-semibold">Contexto de la demostración</h2>
                <p className="mt-1 text-sm text-ink-secondary">Opciones y categorías provisionales, pendientes de validación.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block min-w-0 sm:col-span-1">
                  <span className="mb-1.5 block text-sm font-semibold">Línea del recorrido</span>
                  <select
                    aria-label="Línea del recorrido"
                    value={pilotRoute}
                    onChange={(event) => {
                      setPilotRoute(event.target.value);
                      setReviewRequested(false);
                    }}
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base focus:border-brand-blue"
                  >
                    <option value="">Selecciona una línea</option>
                    {PILOT_ROUTES.map((route) => (
                      <option key={route.value} value={route.value}>{route.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block min-w-0 sm:col-span-1">
                  <span className="mb-1.5 block text-sm font-semibold">Nombre ficticio del actor</span>
                  <input
                    aria-label="Nombre ficticio del actor"
                    autoComplete="off"
                    maxLength={80}
                    placeholder="Ej. Persona A"
                    value={actorName}
                    onChange={(event) => {
                      setActorName(event.target.value);
                      setReviewRequested(false);
                    }}
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                  <span className="mt-1 block text-xs text-ink-muted">Solo se acepta un alias inventado para probar esta pantalla.</span>
                </label>
                <label className="block min-w-0 sm:col-span-1">
                  <span className="mb-1.5 block text-sm font-semibold">Tipo de actor</span>
                  <select
                    aria-label="Tipo de actor"
                    value={actorType}
                    onChange={(event) => {
                      setActorType(event.target.value);
                      setReviewRequested(false);
                    }}
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base focus:border-brand-blue"
                  >
                    <option value="">Selecciona un tipo</option>
                    {ACTOR_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs text-ink-muted">Categorías de ejemplo, no catálogo oficial.</span>
                </label>
              </div>
            </section>

            <section aria-labelledby="pilot-dimensions-heading" className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 id="pilot-dimensions-heading" className="font-display text-lg font-semibold">Ocho dimensiones de evaluación</h2>
                  <p className="mt-1 text-sm text-ink-secondary">Asigna un valor de 1 a 5 en cada dimensión.</p>
                </div>
                <p className="text-xs font-medium text-ink-muted">Escala provisional · 1 bajo · 5 alto</p>
              </div>

              <div className="space-y-2.5">
                {DIMENSIONS.map((dimension) => (
                  <fieldset key={dimension} className="grid gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-4">
                    <legend className="sr-only">Dimensión {dimension}</legend>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">Dimensión {dimension}</h3>
                      <p className="mt-0.5 text-xs text-ink-secondary">Nombre y definición por confirmar con el equipo piloto.</p>
                    </div>
                    <div role="radiogroup" aria-label={`Calificación de dimensión ${dimension}`} className="flex items-center justify-between gap-2 sm:justify-end">
                      {SCALE.map((point) => (
                        <label key={point} className="group flex cursor-pointer flex-col items-center gap-1">
                          <input
                            type="radio"
                            name={`dimension-${dimension}`}
                            value={point}
                            aria-label={`Dimensión ${dimension}: ${point} de 5`}
                            checked={scores[dimension] === point}
                            onChange={() => {
                              setScores((current) => ({ ...current, [dimension]: point }));
                              setReviewRequested(false);
                            }}
                            className="peer sr-only"
                          />
                          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full border border-border-strong bg-surface text-sm font-semibold text-ink-secondary transition group-hover:border-brand-blue peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-blue peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white sm:h-11 sm:w-11">
                            {point}
                          </span>
                          <span className="text-[10px] text-ink-muted">{point === 1 ? 'Bajo' : point === 5 ? 'Alto' : '\u00a0'}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            </section>

            <section aria-labelledby="pilot-feedback-heading" className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-sm sm:p-5">
              <div className="mb-4">
                <h2 id="pilot-feedback-heading" className="font-display text-lg font-semibold">Comentarios de la demostración</h2>
                <p className="mt-1 text-sm text-ink-secondary">Prueba con texto ficticio; no escribas información de personas reales.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Comentarios</span>
                  <textarea
                    aria-label="Comentarios"
                    rows={4}
                    value={comments}
                    onChange={(event) => setComments(event.target.value)}
                    placeholder="¿Qué observación sintética dejarías sobre el recorrido?"
                    className="w-full resize-y rounded-xl border border-border-strong bg-surface p-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Sugerencias</span>
                  <textarea
                    aria-label="Sugerencias"
                    rows={4}
                    value={suggestions}
                    onChange={(event) => setSuggestions(event.target.value)}
                    placeholder="¿Qué cambio ficticio sugerirías?"
                    className="w-full resize-y rounded-xl border border-border-strong bg-surface p-3 text-base placeholder:text-ink-muted focus:border-brand-blue"
                  />
                </label>
              </div>
            </section>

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
                disabled={!canReview}
                onClick={() => setReviewRequested(true)}
                className="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-border-strong disabled:text-ink-muted"
              >
                Revisar resultado de la demo
              </button>
            </div>

            {reviewRequested && (
              <div role="status" aria-live="polite" className={`rounded-xl border p-4 text-sm leading-relaxed ${reviewRequired ? 'border-status-pending/30 bg-status-pending-bg text-ink-primary' : 'border-status-synced/30 bg-status-synced-bg text-ink-primary'}`}>
                {reviewRequired
                  ? `Promedio ${formattedAverage}: requiere revisión del equipo piloto porque es menor que 4.`
                  : `Promedio ${formattedAverage}: no activa la revisión por umbral (menor que 4).`}
                <span className="mt-1 block text-xs text-ink-secondary">Resultado local de demostración. No se guardó ni se envió.</span>
              </div>
            )}
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <section aria-label="Resumen del puntaje" className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-secondary">Promedio provisional</p>
              <div className="mt-2 flex items-end justify-between gap-3">
                <span data-testid="pilot-average" className="font-display text-4xl font-bold tabular-nums text-ink-primary">{formattedAverage}</span>
                <span className="pb-1 text-sm text-ink-secondary">{answeredCount}/8 respondidas</span>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="h-full rounded-full bg-gradient-to-r from-brand-blue to-brand-cyan transition-all" style={{ width: `${(answeredCount / DIMENSIONS.length) * 100}%` }} />
              </div>
              <div className="mt-4 rounded-xl border border-border-subtle bg-canvas p-3 text-sm leading-relaxed" aria-live="polite">
                {!allDimensionsAnswered
                  ? 'Completa las ocho dimensiones para habilitar la revisión del promedio.'
                  : reviewRequired
                    ? 'Señal de revisión: el promedio es menor que 4.'
                    : 'El promedio completo no activa la revisión por debajo de 4.'}
              </div>
            </section>

            <section aria-label="Límites de la demostración" className="rounded-2xl border border-border-subtle bg-surface p-4 text-sm leading-relaxed shadow-sm">
              <h2 className="font-semibold">Límites de esta pantalla</h2>
              <ul className="mt-2 space-y-1.5 text-ink-secondary">
                <li>• Las respuestas viven solo en memoria y se borran al salir.</li>
                <li>• No se crea una cuenta ni se solicita identificación.</li>
                <li>• No hay fotos, firmas, consentimiento ni envío real.</li>
                <li>• Las reglas del recorrido y dimensiones están pendientes de aprobación.</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
