import { describe, expect, it } from 'vitest';
import type { InventoryViewerItem } from '../components/inventory/InventoryExplorer';
import type { InventoryPrivateEstablishment } from '../types/sync';
import { mergePrivateInventoryDetail } from './inventoryPrivateView';

const publicRecord: InventoryViewerItem = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  codigo: 'SEC-CUL-001',
  sector_codigo: 'SEC-CUL',
  tipo: 'Escenario',
  nombre: 'Casa Cultural',
  gps: null,
};

function detail(overrides: Partial<InventoryPrivateEstablishment>): InventoryPrivateEstablishment {
  return {
    id: publicRecord.id,
    codigo: 'SEC-CUL-001',
    nombre: 'Casa Cultural',
    comuna_codigo: '90',
    comuna_nombre: 'Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    latitud: 6.2,
    longitud: -75.5,
    precision_gps: 8,
    fecha_captura: '2026-12-20T10:00:00Z',
    sector_codigo: 'SEC-CUL',
    gps: null,
    ficha: null,
    priorizaciones: [],
    fotografias: [],
    ...overrides,
  };
}

describe('mergePrivateInventoryDetail', () => {
  it('usa la evaluación más reciente para la priorización', () => {
    const scores = { pertinencia: 4, accesibilidad: 3.5, sostenibilidad: 4, calidad_seguridad: 4.5, logistica: 3, articulacion: 5, promocion: 4 };
    const merged = mergePrivateInventoryDetail(
      publicRecord,
      detail({
        priorizaciones: [
          { ...scores, pertinencia: 1, version_formula: 'v1', puntaje_total: 40, clasificacion: 'solo_inventario', creado_en: '2026-12-19T10:00:00Z' },
          { ...scores, version_formula: 'v1', puntaje_total: 79, clasificacion: 'incluida', creado_en: '2026-12-20T10:00:00Z' },
        ],
      })
    );
    expect(merged.priorizacion_resultado).toEqual({ version_formula: 'v1', puntaje_total: 79, clasificacion: 'incluida' });
    expect(merged.priorizacion?.pertinencia).toBe(4);
  });

  it('deja la ficha pública intacta si el servidor no trae priorización ni ficha', () => {
    expect(mergePrivateInventoryDetail(publicRecord, detail({}))).toEqual(publicRecord);
  });

  it('completa los datos privados de la ficha', () => {
    const merged = mergePrivateInventoryDetail(
      publicRecord,
      detail({ ficha: { tipo: 'Escenario', descripcion: 'Teatro comunitario', direccion: 'Calle 1 # 2-3' } as InventoryPrivateEstablishment['ficha'] })
    );
    expect(merged.descripcion).toBe('Teatro comunitario');
    expect(merged.direccion_autorizada).toBe('Calle 1 # 2-3');
  });
});
