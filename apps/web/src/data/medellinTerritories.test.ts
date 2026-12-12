import { describe, expect, it } from 'vitest';
import {
  BARRIOS_OFICIALES,
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from './medellinTerritories';

describe('Catálogo territorial oficial de Medellín', () => {
  it('incluye exactamente 16 comunas urbanas y 5 corregimientos oficiales', () => {
    const comunas = COMUNAS_CORREGIMIENTOS.filter((t) => t.tipo === 'comuna');
    const corregimientos = COMUNAS_CORREGIMIENTOS.filter((t) => t.tipo === 'corregimiento');

    expect(comunas).toHaveLength(16);
    expect(corregimientos).toHaveLength(5);
    expect(getTerritorioByCodigo('90')?.nombre).toBe('Corregimiento de Santa Elena');
  });

  it('incluye los 249 barrios urbanos oficiales y ninguno inventado en Santa Elena', () => {
    expect(BARRIOS_OFICIALES).toHaveLength(249);
    expect(getBarriosByComuna('14').length).toBe(22);
    expect(getBarriosByComuna('90')).toHaveLength(0);
  });
});
