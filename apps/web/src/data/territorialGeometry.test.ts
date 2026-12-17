import { describe, expect, it } from 'vitest';
import { isInsideTerritory } from './territorialGeometry';

describe('pertenencia territorial por GPS', () => {
  const geometry = {
    type: 'MultiPolygon' as const,
    coordinates: [
      [[[0, 0], [8, 0], [8, 8], [0, 8], [0, 0]], [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]],
      [[[10, 10], [12, 10], [12, 12], [10, 12], [10, 10]]],
    ],
  };

  it('incluye el límite exterior y los sectores separados, no el hueco ni los puntos externos', () => {
    expect(isInsideTerritory(geometry, 1, 1)).toBe(true);
    expect(isInsideTerritory(geometry, 8, 5)).toBe(true);
    expect(isInsideTerritory(geometry, 3, 3)).toBe(false);
    expect(isInsideTerritory(geometry, 11, 11)).toBe(true);
    expect(isInsideTerritory(geometry, 9, 9)).toBe(false);
    expect(isInsideTerritory(geometry, Number.NaN, 1)).toBe(false);
  });
});
