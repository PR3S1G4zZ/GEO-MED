import {
  INVENTORY_FORMULA_VERSION,
  INVENTORY_PRIORITIZATION_WEIGHTS,
  type InventoryPrioritizationCriterion,
  type InventoryPrioritizationObservations,
  type InventoryPrioritizationResult,
  type InventoryPrioritizationScores,
} from '../types/inventory';
import type { InventoryPrioritizationHistory } from '../types/sync';

export const PRIORITIZATION_RESULT_TOLERANCE = 1e-6;

export function selectLatestInventoryPrioritizationEvaluation(
  evaluations: readonly InventoryPrioritizationHistory[] | null | undefined
): InventoryPrioritizationHistory {
  if (!Array.isArray(evaluations) || evaluations.length === 0) {
    throw new Error('La ficha no tiene una evaluación de priorización.');
  }
  const ordered = [...evaluations].sort((left, right) => {
    const leftTime = Date.parse(left.creado_en);
    const rightTime = Date.parse(right.creado_en);
    if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) {
      throw new Error('El historial de priorización contiene una fecha inválida.');
    }
    // Keep server order for equal timestamps; the API guarantees ascending dates only.
    return leftTime - rightTime;
  });
  return ordered[ordered.length - 1]!;
}

export function computeCriterionSubtotal(
  criterion: InventoryPrioritizationCriterion,
  score: number
): number {
  const weight = INVENTORY_PRIORITIZATION_WEIGHTS[criterion];
  if (!Number.isFinite(score) || score < 0 || score > 5) {
    throw new RangeError(`El criterio "${criterion}" debe estar entre 0 y 5.`);
  }
  return (score * weight) / 5;
}

export function calculateInventoryPrioritization(
  scores: InventoryPrioritizationScores
): InventoryPrioritizationResult {
  let weightedScore = 0;

  for (const [criterion, weight] of Object.entries(INVENTORY_PRIORITIZATION_WEIGHTS)) {
    const score = scores[criterion as keyof InventoryPrioritizationScores];
    if (!Number.isFinite(score) || score < 0 || score > 5) {
      throw new RangeError(`El criterio "${criterion}" debe estar entre 0 y 5.`);
    }
    weightedScore += score * weight;
  }

  const puntaje_total = weightedScore / 5;
  const clasificacion =
    puntaje_total >= 70
      ? 'incluida'
      : puntaje_total >= 50
        ? 'complementaria'
        : 'solo_inventario';

  return {
    version_formula: INVENTORY_FORMULA_VERSION,
    puntaje_total,
    clasificacion,
  };
}

export function inventoryPrioritizationResultsMatch(
  local: InventoryPrioritizationResult,
  server: InventoryPrioritizationResult,
  tolerance = PRIORITIZATION_RESULT_TOLERANCE
): boolean {
  return (
    local.version_formula === server.version_formula &&
    local.clasificacion === server.clasificacion &&
    Number.isFinite(server.puntaje_total) &&
    Math.abs(local.puntaje_total - server.puntaje_total) <= tolerance
  );
}

export function inventoryPrioritizationObservationsMatch(
  local?: InventoryPrioritizationObservations | null,
  server?: InventoryPrioritizationObservations | null
): boolean {
  const criteria = Object.keys(
    INVENTORY_PRIORITIZATION_WEIGHTS
  ) as InventoryPrioritizationCriterion[];
  const normalize = (value: string | null | undefined) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  };
  return criteria.every(
    (criterion) => normalize(local?.[criterion]) === normalize(server?.[criterion])
  );
}
