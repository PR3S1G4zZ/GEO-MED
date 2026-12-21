import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminPrioritizationEditor } from './AdminPrioritizationEditor';
import { apiClient } from '../../services/apiClient';
import type { InventoryPrioritizationHistory } from '../../types/sync';

const LABELS = [
  'Pertinencia con el eje de entretenimiento',
  'Accesibilidad física y comunicacional',
  'Sostenibilidad y protección del patrimonio',
  'Calidad y seguridad del servicio',
  'Conectividad y viabilidad logística',
  'Articulación con actores y comunidad',
  'Potencial de promoción y comercialización',
];

const latest = {
  id: 'eval-1', version_formula: 'v1', pertinencia: 4, accesibilidad: 3, sostenibilidad: 3,
  calidad_seguridad: 3, logistica: 3, articulacion: 3, promocion: 3, puntaje_total: 64,
  clasificacion: 'complementaria', observaciones: { pertinencia: 'Nota previa' }, creado_en: '2026-12-13T09:00:00Z',
} as unknown as InventoryPrioritizationHistory;

describe('AdminPrioritizationEditor', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('exige los siete criterios, calcula el resultado y guarda una evaluación nueva', async () => {
    const user = userEvent.setup({ delay: null });
    const update = vi.spyOn(apiClient, 'updateInventory').mockResolvedValue({} as never);
    const onSaved = vi.fn(async () => {});
    render(<AdminPrioritizationEditor establishmentId="ficha-1" token="adm" latest={null} onSaved={onSaved} />);

    expect(screen.getByText('Evaluar la ficha')).toBeVisible();
    expect(screen.getByText(/Sin clasificación hasta completar los 7 criterios/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(7);

    for (const label of LABELS) await user.type(screen.getByLabelText(`${label}, de 0 a 5`), '5');
    expect(screen.getByText('Incluida en la ruta')).toBeVisible();
    await user.type(screen.getByLabelText(/Observación de Pertinencia/), 'Muy pertinente');
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const [id, payload, token] = update.mock.calls[0]!;
    expect([id, token]).toEqual(['ficha-1', 'adm']);
    expect(payload.priorizacion).toEqual({
      pertinencia: 5, accesibilidad: 5, sostenibilidad: 5, calidad_seguridad: 5, logistica: 5, articulacion: 5, promocion: 5,
    });
    expect(payload.priorizacion_observaciones?.pertinencia).toBe('Muy pertinente');
    expect(payload.priorizacion_observaciones?.promocion).toBeNull();
    expect(payload.version_formula).toBe('v1');
    expect(onSaved).toHaveBeenCalled();
  }, 30_000);

  it('precarga la evaluación vigente y rechaza puntajes mayores a cinco', async () => {
    const user = userEvent.setup({ delay: null });
    const update = vi.spyOn(apiClient, 'updateInventory').mockResolvedValue({} as never);
    render(<AdminPrioritizationEditor establishmentId="ficha-1" token="adm" latest={latest} onSaved={vi.fn(async () => {})} />);

    expect(screen.getByText('Registrar nueva evaluación')).toBeVisible();
    const first = screen.getByLabelText(`${LABELS[0]}, de 0 a 5`);
    expect(first).toHaveValue('4');
    expect(screen.getByLabelText(/Observación de Pertinencia/)).toHaveValue('Nota previa');
    await user.clear(first);
    await user.type(first, '5,1');
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));
    expect(await screen.findByText(/ingresa un número entre 0 y 5/)).toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });
});
