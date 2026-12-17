import { describe, expect, it } from 'vitest';
import {
  calculateInventoryPrioritization,
  computeCriterionSubtotal,
  inventoryPrioritizationObservationsMatch,
  inventoryPrioritizationResultsMatch,
} from './inventoryPrioritization';
import type { InventoryPrioritizationScores } from '../types/inventory';

function scoresWith(value: number): InventoryPrioritizationScores {
  return {
    pertinencia: value,
    accesibilidad: value,
    sostenibilidad: value,
    calidad_seguridad: value,
    logistica: value,
    articulacion: value,
    promocion: value,
  };
}

describe('priorización local v1', () => {
  it('calcula el promedio ponderado en escala 0–100 sin redondearlo', () => {
    const result = calculateInventoryPrioritization({
      pertinencia: 4.1,
      accesibilidad: 3.25,
      sostenibilidad: 2.5,
      calidad_seguridad: 4,
      logistica: 3.6,
      articulacion: 2.75,
      promocion: 1.5,
    });

    expect(result.version_formula).toBe('v1');
    expect(result.puntaje_total).toBeCloseTo(64.95, 10);
    expect(result.clasificacion).toBe('complementaria');
  });

  it('aplica los límites de inclusión y complemento sin redondeo intermedio', () => {
    expect(calculateInventoryPrioritization(scoresWith(3.5))).toMatchObject({
      puntaje_total: 70,
      clasificacion: 'incluida',
    });
    expect(calculateInventoryPrioritization(scoresWith(3.499999)).clasificacion).toBe(
      'complementaria'
    );
    expect(calculateInventoryPrioritization(scoresWith(2.5))).toMatchObject({
      puntaje_total: 50,
      clasificacion: 'complementaria',
    });
    expect(calculateInventoryPrioritization(scoresWith(2.499999)).clasificacion).toBe(
      'solo_inventario'
    );
  });

  it('rechaza criterios fuera del rango permitido', () => {
    expect(() => calculateInventoryPrioritization(scoresWith(-0.01))).toThrow(RangeError);
    expect(() => calculateInventoryPrioritization(scoresWith(5.01))).toThrow(RangeError);
    expect(() => calculateInventoryPrioritization(scoresWith(Number.NaN))).toThrow(RangeError);
  });

  it('compara el total del servidor con tolerancia a ruido flotante', () => {
    const local = calculateInventoryPrioritization(scoresWith(3.5));
    expect(
      inventoryPrioritizationResultsMatch(local, {
        ...local,
        puntaje_total: local.puntaje_total + 5e-7,
      })
    ).toBe(true);
    expect(
      inventoryPrioritizationResultsMatch(local, {
        ...local,
        puntaje_total: local.puntaje_total + 0.001,
      })
    ).toBe(false);
    expect(
      inventoryPrioritizationResultsMatch(local, {
        ...local,
        clasificacion: 'complementaria',
      })
    ).toBe(false);
  });

  it('calcula subtotales ponderados por criterio y valida límites 49.99, 50, 69.99, 70 y 4.5', () => {
    expect(computeCriterionSubtotal('pertinencia', 4.5)).toBeCloseTo(18, 10);
    expect(computeCriterionSubtotal('accesibilidad', 4.5)).toBeCloseTo(13.5, 10);
    expect(computeCriterionSubtotal('articulacion', 4.5)).toBeCloseTo(9, 10);
    expect(computeCriterionSubtotal('promocion', 0)).toBe(0);
    expect(() => computeCriterionSubtotal('pertinencia', 5.01)).toThrow(RangeError);

    const exact45 = calculateInventoryPrioritization(scoresWith(4.5));
    expect(exact45).toMatchObject({ puntaje_total: 90, clasificacion: 'incluida' });

    const exact4999 = calculateInventoryPrioritization({
      ...scoresWith(2.5),
      pertinencia: 2.4975,
    });
    expect(exact4999.puntaje_total).toBeCloseTo(49.99, 10);
    expect(exact4999.clasificacion).toBe('solo_inventario');

    const exact6999 = calculateInventoryPrioritization({
      ...scoresWith(3.5),
      pertinencia: 3.4975,
    });
    expect(exact6999.puntaje_total).toBeCloseTo(69.99, 10);
    expect(exact6999.clasificacion).toBe('complementaria');
  });

  it('compara observaciones por criterio normalizando vacíos y nulos', () => {
    expect(inventoryPrioritizationObservationsMatch(undefined, null)).toBe(true);
    expect(inventoryPrioritizationObservationsMatch({}, { pertinencia: '   ', promocion: null })).toBe(true);
    expect(
      inventoryPrioritizationObservationsMatch(
        { pertinencia: ' Acceso vial bueno ' },
        { pertinencia: 'Acceso vial bueno', promocion: null }
      )
    ).toBe(true);
    expect(
      inventoryPrioritizationObservationsMatch(
        { pertinencia: 'Acceso vial bueno' },
        { pertinencia: 'Otro texto' }
      )
    ).toBe(false);
  });
});
