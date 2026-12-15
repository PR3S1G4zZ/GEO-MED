import {
  INVENTORY_FORMULA_VERSION,
  INVENTORY_PRIORITIZATION_WEIGHTS,
  type InventoryPrioritizationResult,
  type InventoryPrioritizationScores,
} from '../types/inventory';

export const PRIORITIZATION_RESULT_TOLERANCE = 1e-6;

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
