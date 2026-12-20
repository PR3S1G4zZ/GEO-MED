import { useEffect, useId, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import {
  INVENTORY_FORMULA_VERSION,
  type InventoryPrioritizationCriterion,
  type InventoryPrioritizationObservations,
  type InventoryPrioritizationScores,
} from '../../types/inventory';
import type { InventoryPrioritizationHistory } from '../../types/sync';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';

const CRITERIA: ReadonlyArray<{ key: InventoryPrioritizationCriterion; label: string; help: string }> = [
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

type Draft = Record<InventoryPrioritizationCriterion, string>;

const inputClass =
  'min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base placeholder:text-ink-muted focus:border-brand-blue';

function parseScore(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!normalized || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 5 ? parsed : null;
}

function emptyDraft(): Draft {
  return Object.fromEntries(CRITERIA.map(({ key }) => [key, ''])) as Draft;
}

function draftFrom(latest: InventoryPrioritizationHistory | null) {
  const scores = emptyDraft();
  const notes = emptyDraft();
  if (latest) {
    for (const { key } of CRITERIA) {
      scores[key] = String(latest[key]);
      notes[key] = latest.observaciones?.[key] ?? '';
    }
  }
  return { scores, notes };
}

function classificationText(classification: string): string {
  switch (classification) {
    case 'incluida':
      return 'Incluida en la ruta';
    case 'complementaria':
      return 'Complementaria';
    default:
      return 'Solo inventario';
  }
}

interface AdminPrioritizationEditorProps {
  establishmentId: string;
  token: string;
  latest: InventoryPrioritizationHistory | null;
  onSaved: () => Promise<void>;
}

/** Anexo C scoring: the admin area is the only place where a ficha gets (or changes) its priorización. */
export function AdminPrioritizationEditor({ establishmentId, token, latest, onSaved }: AdminPrioritizationEditorProps) {
  const formId = useId();
  const initial = useMemo(() => draftFrom(latest), [latest]);
  const [scores, setScores] = useState<Draft>(initial.scores);
  const [notes, setNotes] = useState<Draft>(initial.notes);
  const [errors, setErrors] = useState<Partial<Record<InventoryPrioritizationCriterion, string>>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // After saving, the latest evaluation changes: reload the drafts but keep the confirmation message.
  useEffect(() => {
    setScores(initial.scores);
    setNotes(initial.notes);
    setErrors({});
  }, [initial]);

  const result = useMemo(() => {
    const parsed = {} as InventoryPrioritizationScores;
    for (const { key } of CRITERIA) {
      const value = parseScore(scores[key]);
      if (value === null) return null;
      parsed[key] = value;
    }
    return calculateInventoryPrioritization(parsed);
  }, [scores]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors: typeof errors = {};
    const parsed = {} as InventoryPrioritizationScores;
    for (const { key, label } of CRITERIA) {
      const value = parseScore(scores[key]);
      if (value === null) {
        nextErrors[key] = scores[key].trim()
          ? `${label}: ingresa un número entre 0 y 5. Usa coma o punto decimal.`
          : `${label}: ingresa una puntuación. El valor 0 es válido.`;
      } else {
        parsed[key] = value;
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setMessage({ tone: 'error', text: 'Revisa los criterios marcados antes de guardar.' });
      return;
    }
    const observaciones = Object.fromEntries(
      CRITERIA.map(({ key }) => [key, notes[key].trim() || null])
    ) as InventoryPrioritizationObservations;

    setSaving(true);
    setMessage(null);
    try {
      await apiClient.updateInventory(
        establishmentId,
        { priorizacion: parsed, priorizacion_observaciones: observaciones, version_formula: INVENTORY_FORMULA_VERSION },
        token
      );
      await onSaved();
      setMessage({ tone: 'ok', text: 'Evaluación guardada.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'No se pudo guardar la evaluación.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Matriz de priorización (Anexo C)" className="space-y-3 border-t border-border-subtle pt-3">
      <div>
        <h4 className="text-sm font-semibold text-ink-primary">
          {latest ? 'Registrar nueva evaluación' : 'Evaluar la ficha'}
        </h4>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Puntúa los 7 criterios de 0 a 5 (0 es válido; usa coma o punto decimal). Las observaciones son opcionales.
          Cada guardado agrega una evaluación al historial.
        </p>
      </div>

      <div className="divide-y divide-border-subtle border-y border-border-subtle">
        {CRITERIA.map(({ key, label, help }) => {
          const inputId = `${formId}-score-${key}`;
          const helpId = `${inputId}-help`;
          const errorId = `${inputId}-error`;
          const error = errors[key];
          return (
            <div key={key} className="space-y-2 py-3">
              <label htmlFor={inputId} className="block text-sm font-semibold text-ink-primary">
                {label}
              </label>
              <div className="grid gap-2">
                <div>
                  <input
                    id={inputId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={scores[key]}
                    onChange={(event) => {
                      setScores((current) => ({ ...current, [key]: event.target.value }));
                      setErrors((current) => ({ ...current, [key]: undefined }));
                      setMessage(null);
                    }}
                    aria-label={`${label}, de 0 a 5`}
                    aria-required="true"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${helpId} ${errorId}` : helpId}
                    placeholder="0–5"
                    className={`${inputClass} max-w-40`}
                  />
                  <p id={helpId} className="mt-1 text-xs leading-relaxed text-ink-secondary">{help}</p>
                  {error && (
                    <p id={errorId} role="alert" className="mt-1 text-xs font-semibold text-status-error">{error}</p>
                  )}
                </div>
                <textarea
                  value={notes[key]}
                  onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))}
                  aria-label={`Observación de ${label} (opcional)`}
                  rows={2}
                  maxLength={1000}
                  placeholder="Justificación o hallazgo de campo (opcional)"
                  className={`${inputClass} min-h-16 resize-y py-2 text-sm`}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div aria-live="polite" aria-atomic="true" className="rounded-xl border border-accent/30 bg-accent-soft p-3">
        {result ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">Resultado preliminar (Anexo C)</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
              {result.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 })}
              <span className="ml-1 text-sm font-semibold text-ink-secondary">/ 100</span>
            </p>
            <p className="mt-1 text-sm font-semibold text-ink-primary">{classificationText(result.clasificacion)}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
              Fórmula {result.version_formula}. El resultado definitivo lo calcula el servidor.
            </p>
          </>
        ) : (
          <p className="text-sm font-medium text-ink-secondary">Sin clasificación hasta completar los 7 criterios.</p>
        )}
      </div>

      {message && (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`text-xs font-semibold ${message.tone === 'error' ? 'text-status-error' : 'text-status-synced'}`}
        >
          {message.text}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60"
      >
        <Save aria-hidden="true" className="h-4 w-4" />
        {saving ? 'Guardando…' : 'Guardar evaluación'}
      </button>
    </form>
  );
}
