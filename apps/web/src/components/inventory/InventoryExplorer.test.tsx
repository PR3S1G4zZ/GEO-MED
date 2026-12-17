import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InventoryExplorer, toInventoryViewerItem, toPublicInventoryViewerItem, type InventoryViewerItem } from './InventoryExplorer';
import { InventoryDetailPanel } from './InventoryDetailPanel';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';
import type { PublicEstablishment } from '../../types/establishment';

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
    await user.selectOptions(screen.getByLabelText('Subruta'), 'Subruta sintética A1');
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
    expect(screen.getByText('Sin portada disponible')).toBeInTheDocument();
    const cover = screen.getByText('Sin portada disponible').parentElement?.parentElement;
    expect(cover).toHaveClass('w-full', 'max-w-full', 'self-start');
    expect(cover).not.toHaveClass('h-full');
  });

  it('proyecta el inventario público solo con campos permitidos y conserva su foto remota', () => {
    const remote = {
      id: 'A4CB2990-B337-47D2-9F45-4539D6BCC012',
      codigo: 'INV-001',
      nombre: 'Cancha pública sintética',
      comuna_codigo: '90',
      comuna_nombre: 'Santa Elena',
      barrio_codigo: null,
      barrio_nombre: 'Vereda sintética',
      latitud: 6.235,
      longitud: -75.565,
      precision_gps: 10,
      fecha_captura: '2026-12-15T12:00:00.000Z',
      estado: 'activo',
      fotografia_url: '/api/v1/files/public/photo-public-test',
      miniatura_url: null,
      sync_state: 'synced',
      sector_codigo: 'DEP',
      tipo: 'Equipamiento público',
      ruta: 'Ruta pública sintética',
      subruta: 'Subruta pública alfa',
      direccion: 'Dirección privada enviada por error',
      contacto_privado: 'Contacto privado enviado por error',
      creado_por_nombre: 'Autoría privada enviada por error',
    } as PublicEstablishment;
    const item = toPublicInventoryViewerItem(remote);

    expect(item).toMatchObject({
      id: remote.id.toLowerCase(),
      sector_codigo: 'DEP',
      nombre: 'Cancha pública sintética',
      tipo: 'Equipamiento público',
      ruta: 'Ruta pública sintética',
      subruta: 'Subruta pública alfa',
      foto_portada_url: '/api/v1/files/public/photo-public-test',
    });
    expect(item).not.toHaveProperty('direccion');
    expect(item).not.toHaveProperty('contacto_privado');
    expect(item).not.toHaveProperty('creado_por_nombre');

    const unknownSectorItem = toPublicInventoryViewerItem({ ...remote, sector_codigo: 'UNKNOWN' } as PublicEstablishment);
    expect(unknownSectorItem).not.toBeNull();
    expect(unknownSectorItem?.sector_codigo).toBeNull();
    expect(unknownSectorItem?.codigo).toBe('INV-001');

    render(<InventoryExplorer records={[item!]} />);
    expect(screen.getByRole('img', { name: 'Foto de portada de Cancha pública sintética' })).toHaveAttribute(
      'src',
      '/api/v1/files/public/photo-public-test'
    );
    expect(screen.queryByText('INV-001')).not.toBeInTheDocument();
  });

  it('conserva registros históricos sin sector_codigo en toPublicInventoryViewerItem sin inventar sector ni exponer privados', () => {
    const historical = {
      id: 'B4CB2990-B337-47D2-9F45-4539D6BCC999',
      codigo: '1005',
      nombre: 'Café Histórico Laureles',
      comuna_codigo: '11',
      comuna_nombre: 'Laureles Estadio',
      barrio_codigo: '1108',
      barrio_nombre: 'Laureles',
      latitud: 6.2458,
      longitud: -75.5956,
      precision_gps: 8.2,
      fecha_captura: '2026-12-10T16:05:00Z',
      estado: 'activo',
      fotografia_url: '/api/v1/files/public/hist-photo',
      miniatura_url: null,
      sync_state: 'synced',
      responsable: 'Privado Histórico',
      contacto_privado: '3000000000',
      creado_por_nombre: 'Autor Privado',
      firma_url: '/api/v1/files/private/hist-firma',
    } as PublicEstablishment;

    const item = toPublicInventoryViewerItem(historical);
    expect(item).toMatchObject({
      id: historical.id.toLowerCase(),
      codigo: '1005',
      sector_codigo: null,
      nombre: 'Café Histórico Laureles',
      comuna_nombre: 'Laureles Estadio',
      barrio_nombre: 'Laureles',
      foto_portada_url: '/api/v1/files/public/hist-photo',
      gps: {
        latitud: 6.2458,
        longitud: -75.5956,
        precision_gps: 8.2,
        metodo: 'web_geolocation',
        fecha_captura: '2026-12-10T16:05:00Z',
      },
    });
    expect(item).not.toHaveProperty('responsable');
    expect(item).not.toHaveProperty('contacto_privado');
    expect(item).not.toHaveProperty('creado_por_nombre');
    expect(item).not.toHaveProperty('firma_url');

    const withPreferredPhoto = toPublicInventoryViewerItem({
      ...historical,
      foto_portada_url: '/api/v1/files/public/cover-override',
      thumbnail_url: '/api/v1/files/public/thumb-override',
    } as PublicEstablishment);
    expect(withPreferredPhoto?.foto_portada_url).toBe('/api/v1/files/public/cover-override');

    const withThumbnailUrl = toPublicInventoryViewerItem({
      ...historical,
      thumbnail_url: '/api/v1/files/public/thumb-override',
    } as PublicEstablishment);
    expect(withThumbnailUrl?.foto_portada_url).toBe('/api/v1/files/public/thumb-override');
  });

  it('muestra puntos históricos con badge Sin ruta asignada cuando no hay filtro y los excluye al filtrar por sector, ruta, comuna o puntaje', async () => {
    const user = userEvent.setup();
    const onFilteredRecordsChange = vi.fn();
    const historicalItem: InventoryViewerItem = {
      id: 'hist-1005',
      codigo: '1005',
      sector_codigo: null,
      tipo: 'Establecimiento',
      nombre: 'Tienda Histórica Sin Sector',
      comuna_nombre: 'Belén',
      barrio_nombre: 'Rosales',
      priorizacion_resultado: null,
    };
    const combined = [...records, historicalItem];
    render(<InventoryExplorer records={combined} onFilteredRecordsChange={onFilteredRecordsChange} />);

    expect(screen.getByText('Tienda Histórica Sin Sector')).toBeInTheDocument();
    expect(screen.getByText('Sin ruta asignada')).toBeInTheDocument();
    expect(screen.getByText('1005')).toBeInTheDocument();
    await waitFor(() => expect(onFilteredRecordsChange).toHaveBeenLastCalledWith(combined));

    await user.selectOptions(screen.getByLabelText('Sector'), 'DEP');
    expect(screen.getByText('Equipamiento ficticio beta')).toBeInTheDocument();
    expect(screen.queryByText('Tienda Histórica Sin Sector')).not.toBeInTheDocument();
    await waitFor(() => expect(onFilteredRecordsChange).toHaveBeenLastCalledWith([records[1]]));

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByText('Tienda Histórica Sin Sector')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Buscar fichas por nombre, ruta o dirección'), '1005');
    expect(screen.getByText('Tienda Histórica Sin Sector')).toBeInTheDocument();
    expect(screen.queryByText('Equipamiento ficticio alfa')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await user.selectOptions(screen.getByLabelText('Comuna'), 'Belén');
    expect(screen.getByText('Tienda Histórica Sin Sector')).toBeInTheDocument();
    expect(screen.queryByText('Equipamiento ficticio alfa')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await user.type(screen.getByLabelText('Puntaje mínimo de priorización'), '0');
    expect(screen.getByText('Equipamiento ficticio alfa')).toBeInTheDocument();
    expect(screen.queryByText('Tienda Histórica Sin Sector')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await user.selectOptions(screen.getByLabelText('Ordenar por'), 'score_desc');
    expect(screen.getByText('Tienda Histórica Sin Sector')).toBeInTheDocument();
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
