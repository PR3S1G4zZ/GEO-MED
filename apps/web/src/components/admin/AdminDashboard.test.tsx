import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
  });
});
