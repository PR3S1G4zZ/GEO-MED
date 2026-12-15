import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InventoryExplorer, toInventoryViewerItem, type InventoryViewerItem } from './InventoryExplorer';
import { InventoryDetailPanel } from './InventoryDetailPanel';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';

const scores = {
  pertinencia: 4,
  accesibilidad: 4,
  sostenibilidad: 4,
  calidad_seguridad: 4,
  logistica: 4,
  articulacion: 4,
  promocion: 4,
};

const records: InventoryViewerItem[] = [
  {
    id: 'inv-1',
    sector_codigo: 'SEC-CUL',
    ruta: 'Ruta sintética A',
    subruta: 'Subruta sintética A1',
    tipo: 'Escenario de prueba',
    nombre: 'Equipamiento ficticio alfa',
    categoria: 'Categoría de prueba',
    direccion_autorizada: 'Dirección autorizada sintética 1',
    comuna_nombre: 'Corregimiento de prueba',
    priorizacion_resultado: calculateInventoryPrioritization(scores),
  },
  {
    id: 'inv-2',
    sector_codigo: 'DEP',
    ruta: 'Ruta sintética B',
    tipo: 'Espacio de prueba',
    nombre: 'Equipamiento ficticio beta',
    comuna_nombre: 'Comuna de prueba',
    priorizacion_resultado: calculateInventoryPrioritization({
      pertinencia: 2,
      accesibilidad: 2,
      sostenibilidad: 2,
      calidad_seguridad: 2,
      logistica: 2,
      articulacion: 2,
      promocion: 2,
    }),
  },
];

describe('InventoryExplorer', () => {
  it('filtra por ruta y puntaje mínimo exacto, mostrando portada/dirección permitida', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<InventoryExplorer records={records} onSelect={onSelect} />);

    expect(screen.getByText('Equipamiento ficticio alfa')).toBeInTheDocument();
    expect(screen.getByText('Dirección autorizada sintética 1')).toBeInTheDocument();
    expect(screen.queryByText(/contacto privado|recolector|consentimiento|firma/i)).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Ruta'), 'Ruta sintética A');
    expect(screen.getByText('Equipamiento ficticio alfa')).toBeInTheDocument();
    expect(screen.queryByText('Equipamiento ficticio beta')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Puntaje mínimo de priorización'));
    await user.type(screen.getByLabelText('Puntaje mínimo de priorización'), '80,0001');
    expect(screen.getByText('Sin fichas en esta vista')).toBeInTheDocument();
    expect(screen.queryByText('Equipamiento ficticio alfa')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await user.click(screen.getByRole('button', { name: /Equipamiento ficticio beta/ }));
    expect(onSelect).toHaveBeenCalledWith(records[1]);
  });

  it('envía al mapa exactamente las fichas visibles tras aplicar filtros de ruta', async () => {
    const user = userEvent.setup();
    const onFilteredRecordsChange = vi.fn();
    render(<InventoryExplorer records={records} onFilteredRecordsChange={onFilteredRecordsChange} />);

    await waitFor(() => expect(onFilteredRecordsChange).toHaveBeenLastCalledWith(records));
    await user.selectOptions(screen.getByLabelText('Ruta'), 'Ruta sintética A');
    await waitFor(() => expect(onFilteredRecordsChange).toHaveBeenLastCalledWith([records[0]]));
  });

  it('no copia la dirección privada al modelo del visor sin autorización explícita', () => {
    const localRecord = {
      id: 'inv-3',
      codigo: 'INV-0003',
      sync_state: 'synced' as const,
      sector_codigo: 'SEC-CUL' as const,
      tipo: 'Escenario',
      nombre: 'Salón de prueba',
      ruta: null,
      subruta: null,
      categoria: null,
      direccion: 'Dirección privada de prueba',
      descripcion: null,
      comuna_codigo: '90',
      comuna_nombre: 'Corregimiento de Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      barrio_vereda_texto: null,
      gps: null,
      fecha_captura: null,
      priorizacion: null,
      priorizacion_resultado: null,
      fotografias: [],
    };
    const viewerRecord = toInventoryViewerItem(localRecord, null);

    expect(viewerRecord.direccion_autorizada).toBeNull();
    expect(viewerRecord).not.toHaveProperty('direccion');
    expect(viewerRecord).not.toHaveProperty('contacto_privado');
  });

  it('explica qué está disponible si una ficha remota no tiene una foto local autorizada', () => {
    render(<InventoryExplorer records={[records[0]!]} />);
    expect(screen.getByText('Sin portada local')).toBeInTheDocument();
  });

  it('muestra detalle seguro con dirección autorizada y sin evidencia de captura privada', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCenterMap = vi.fn();
    const onEdit = vi.fn();
    const record: InventoryViewerItem = {
      ...records[0]!,
      direccion_autorizada: 'Dirección autorizada sintética 1',
      gps: {
        latitud: 6.234567,
        longitud: -75.56789,
        precision_gps: 9.25,
        metodo: 'web_geolocation',
        fecha_captura: '2026-12-11T11:40:00.000Z',
      },
      priorizacion: scores,
    };
    render(<InventoryDetailPanel record={record} onClose={onClose} onCenterMap={onCenterMap} onEdit={onEdit} />);

    expect(screen.getByRole('heading', { name: 'Equipamiento ficticio alfa' })).toBeInTheDocument();
    expect(screen.getByText('Dirección autorizada')).toBeInTheDocument();
    expect(screen.getByText('Dirección autorizada sintética 1')).toBeInTheDocument();
    expect(screen.getByText('6.234567°')).toBeInTheDocument();
    expect(screen.queryByText(/contacto privado|recolector|consentimiento|firma/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Centrar en el mapa' }));
    expect(onCenterMap).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Volver al inventario' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});
