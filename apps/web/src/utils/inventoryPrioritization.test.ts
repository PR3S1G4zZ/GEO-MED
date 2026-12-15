import { describe, expect, it } from 'vitest';
import {
  calculateInventoryPrioritization,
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
});
