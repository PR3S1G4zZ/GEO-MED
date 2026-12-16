import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminDashboard } from './AdminDashboard';
import { useAppStore } from '../../store/useAppStore';
import { apiClient } from '../../services/apiClient';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('AdminDashboard (F6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.setState({ authSession: null, viewMode: 'admin' });
  });

  it('bloquea el acceso administrativo a usuarios sin rol administrador', () => {
    useAppStore.setState({
      authSession: {
        token: 'rec-jwt',
        user: {
          id: 'u1',
          email: 'rec@medellin.local',
          nombre: 'Recolector',
          rol: 'recolector',
        },
      },
    });

    renderWithQuery(<AdminDashboard />);
    expect(screen.getByText(/Módulo administrativo restringido/i)).toBeInTheDocument();
  });

  it('muestra indicadores operativos y tabla administrativa para administrador', async () => {
    vi.spyOn(apiClient, 'fetchAdminMetrics').mockResolvedValue({
      total_activos: 4,
      total_inactivos: 1,
      recientes_7_dias: 3,
      pendientes_arcgis: 4,
      errores_sync: 0,
      por_territorio: [{ comuna_codigo: '90', comuna_nombre: 'Corregimiento de Santa Elena', cantidad: 2 }],
    });
    vi.spyOn(apiClient, 'fetchAdminEstablishments').mockResolvedValue({
      total: 1,
      items: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          codigo: '1001',
          nombre: 'Vivero Santa Elena',
          responsable: 'María Pérez',
          comuna_codigo: '90',
          comuna_nombre: 'Corregimiento de Santa Elena',
          barrio_codigo: null,
          barrio_nombre: null,
          latitud: 6.2089,
          longitud: -75.4995,
          precision_gps: 8,
          fecha_captura: '2026-12-12T10:00:00Z',
          estado: 'activo',
          fotografia_url: null,
          miniatura_url: null,
          firma_url: null,
          sync_state: 'synced',
          actualizado_en: '2026-12-12T10:01:00Z',
        },
      ],
    });
    vi.spyOn(apiClient, 'fetchSyncJobs').mockResolvedValue({ items: [] });

    useAppStore.setState({
      authSession: {
        token: 'adm-jwt',
        user: {
          id: 'u2',
          email: 'admin@medellin.local',
          nombre: 'Admin Piloto',
          rol: 'administrador',
        },
      },
    });

    renderWithQuery(<AdminDashboard />);

    expect(await screen.findByText('Vivero Santa Elena')).toBeInTheDocument();
    expect(screen.getByText('María Pérez')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar GeoJSON/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar Esri JSON/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar inventario autorizado/i })).toBeInTheDocument();
  });

  it('distingue la última evaluación de cero de una ficha sin evaluación', async () => {
    const basic = {
      codigo: 'DEP-100', responsable: 'Responsable', comuna_codigo: '10', comuna_nombre: 'La Candelaria',
      barrio_codigo: null, barrio_nombre: null, latitud: 6.2, longitud: -75.5, precision_gps: 8,
      fecha_captura: '2026-12-12T10:00:00Z', estado: 'activo' as const, fotografia_url: null,
      miniatura_url: null, firma_url: null, sync_state: 'synced' as const, actualizado_en: '2026-12-12T10:01:00Z',
    };
    const scores = { pertinencia: 0, accesibilidad: 0, sostenibilidad: 0, calidad_seguridad: 0, logistica: 0, articulacion: 0, promocion: 0, version_formula: 'f1' };
    const evaluated = { ...basic, id: 'row-1', nombre: 'Ficha evaluada', priorizaciones: [
      { ...scores, puntaje_total: 88, clasificacion: 'incluida' as const, creado_en: '2026-12-10T12:00:00Z' },
      { ...scores, puntaje_total: 0, clasificacion: 'solo_inventario' as const, creado_en: '2026-12-12T12:00:00Z' },
    ]};
    vi.spyOn(apiClient, 'fetchAdminEstablishments').mockResolvedValue({ total: 2, items: [
      evaluated, { ...basic, id: 'row-2', codigo: 'DEP-101', nombre: 'Ficha sin evaluar' },
    ]});
    vi.spyOn(apiClient, 'fetchSyncJobs').mockResolvedValue({ items: [] });
    useAppStore.setState({ authSession: { token: 'adm-jwt', user: { id: 'u2', email: 'admin@medellin.local', nombre: 'Admin', rol: 'administrador' } } });
    renderWithQuery(<AdminDashboard />);
    const row = await screen.findByRole('row', { name: /Ficha evaluada/i });
    expect(within(row).getByText(/0 \/ 100 · Solo inventario/i)).toBeVisible();
    expect(within(row).queryByText(/88 \/ 100/)).not.toBeInTheDocument();
    const unscored = screen.getByRole('row', { name: /Ficha sin evaluar/i });
    expect(within(unscored).getByText('Sin evaluación')).toBeVisible();
  });

  it('descarga inventario-autorizado-medellin.geojson con Exportar inventario autorizado, maneja errores y mantiene GeoJSON/Esri JSON', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'fetchAdminMetrics').mockResolvedValue({
      total_activos: 1,
      total_inactivos: 0,
      recientes_7_dias: 1,
      pendientes_arcgis: 0,
      errores_sync: 0,
      por_territorio: [],
    });
    vi.spyOn(apiClient, 'fetchAdminEstablishments').mockResolvedValue({ total: 0, items: [] });
    vi.spyOn(apiClient, 'fetchSyncJobs').mockResolvedValue({ items: [] });

    const authExportSpy = vi
      .spyOn(apiClient, 'exportAuthorizedInventory')
      .mockResolvedValueOnce(new Blob(['{"type":"FeatureCollection","features":[]}'], { type: 'application/geo+json' }))
      .mockRejectedValueOnce(new Error('Fallo de red en exportación'));
    const geoExportSpy = vi
      .spyOn(apiClient, 'exportGeoJSON')
      .mockResolvedValue(new Blob(['{}'], { type: 'application/geo+json' }));
    const esriExportSpy = vi
      .spyOn(apiClient, 'exportEsriJSON')
      .mockResolvedValue(new Blob(['{}'], { type: 'application/json' }));

    const createUrlSpy = vi.fn(() => 'blob:mock-url');
    const revokeUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { writable: true, value: createUrlSpy });
    Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: revokeUrlSpy });
    const downloadedNames: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedNames.push(this.download);
    });

    useAppStore.setState({
      authSession: {
        token: 'adm-jwt',
        user: {
          id: 'u2',
          email: 'admin@medellin.local',
          nombre: 'Admin Piloto',
          rol: 'administrador',
        },
      },
    });

    renderWithQuery(<AdminDashboard />);

    await user.type(screen.getByPlaceholderText('Ej. 1001 o Café...'), 'museo');
    await user.click(await screen.findByRole('button', { name: /Exportar inventario autorizado/i }));

    await waitFor(() =>
      expect(authExportSpy).toHaveBeenCalledWith('adm-jwt', {
        q: 'museo',
        comuna: undefined,
        barrio: undefined,
        estado: undefined,
      })
    );
    expect(downloadedNames).toContain('inventario-autorizado-medellin.geojson');

    await user.click(screen.getByRole('button', { name: /Exportar GeoJSON/i }));
    await waitFor(() => expect(geoExportSpy).toHaveBeenCalledTimes(1));
    expect(downloadedNames).toContain('establecimientos-medellin.geojson');

    await user.click(screen.getByRole('button', { name: /Exportar Esri JSON/i }));
    await waitFor(() => expect(esriExportSpy).toHaveBeenCalledTimes(1));
    expect(downloadedNames).toContain('establecimientos-medellin.esri.json');

    await user.click(screen.getByRole('button', { name: /Exportar inventario autorizado/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo de red en exportación');
  });

  it('muestra responsable de ficha o legado, No capturado, Sin ruta asignada y autoría original en la tabla', async () => {
    vi.spyOn(apiClient, 'fetchAdminMetrics').mockResolvedValue({
      total_activos: 2,
      total_inactivos: 0,
      recientes_7_dias: 1,
      pendientes_arcgis: 0,
      errores_sync: 0,
      por_territorio: [],
    });
    vi.spyOn(apiClient, 'fetchAdminEstablishments').mockResolvedValue({
      total: 2,
      items: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          codigo: 'SEC-CUL-001',
          nombre: 'Casa Cultural Piloto',
          responsable: '',
          comuna_codigo: '90',
          comuna_nombre: 'Corregimiento de Santa Elena',
          barrio_codigo: null,
          barrio_nombre: null,
          latitud: 6.2089,
          longitud: -75.4995,
          precision_gps: 8,
          fecha_captura: '2026-12-14T10:00:00Z',
          estado: 'activo',
          fotografia_url: null,
          miniatura_url: null,
          firma_url: null,
          sync_state: 'synced',
          actualizado_en: '2026-12-14T10:01:00Z',
          sector_codigo: 'SEC-CUL',
          creado_por_nombre: 'Ana Recolectora',
          ficha: {
            tipo: 'Atractivo',
            responsable_nombre: 'Carlos Ficha',
          },
        } as never,
        {
          id: '22222222-2222-4222-8222-222222222222',
          codigo: '1005',
          nombre: 'Punto Histórico Sin Sector',
          responsable: '',
          comuna_codigo: '11',
          comuna_nombre: 'Laureles Estadio',
          barrio_codigo: '1108',
          barrio_nombre: 'Laureles',
          latitud: 6.2458,
          longitud: -75.5956,
          precision_gps: 8,
          fecha_captura: '2026-12-10T10:00:00Z',
          estado: 'activo',
          fotografia_url: null,
          miniatura_url: null,
          firma_url: null,
          sync_state: 'synced',
          actualizado_en: '2026-12-10T10:01:00Z',
        },
      ],
    });
    vi.spyOn(apiClient, 'fetchSyncJobs').mockResolvedValue({ items: [] });

    useAppStore.setState({
      authSession: {
        token: 'adm-jwt',
        user: {
          id: 'u2',
          email: 'admin@medellin.local',
          nombre: 'Admin Piloto',
          rol: 'administrador',
        },
      },
    });

    renderWithQuery(<AdminDashboard />);

    const invRow = (await screen.findByText('Casa Cultural Piloto')).closest('tr')!;
    expect(within(invRow).getByText('Carlos Ficha')).toBeInTheDocument();
    expect(within(invRow).getByText('Ana Recolectora')).toBeInTheDocument();
    expect(within(invRow).getByText(/Santa Elena · Cultura/i)).toBeInTheDocument();

    const histRow = screen.getByText('Punto Histórico Sin Sector').closest('tr')!;
    expect(within(histRow).getByText('Sin ruta asignada')).toBeInTheDocument();
    expect(within(histRow).getAllByText('No capturado').length).toBeGreaterThanOrEqual(1);
  });
});
