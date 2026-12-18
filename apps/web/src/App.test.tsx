import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { useAppStore } from './store/useAppStore';
import { localDb } from './db/localDb';
import { apiClient } from './services/apiClient';
import { saveLocalInventoryDraft } from './services/syncEngine';
import type { CartographicMapProps } from './components/map/CartographicMap';
import type { PublicEstablishment } from './types/establishment';

const capturedMapProps: CartographicMapProps[] = [];

vi.mock('./components/map/CartographicMap', async () => {
  const actual = await vi.importActual<typeof import('./components/map/CartographicMap')>(
    './components/map/CartographicMap'
  );
  return {
    ...actual,
    CartographicMap: (props: CartographicMapProps) => {
      capturedMapProps.push(props);
      return <actual.CartographicMap {...props} />;
    },
  };
});

const author = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'campo@example.invalid',
  nombre: 'Persona de Campo',
  rol: 'recolector' as const,
};

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );
}

describe('App navegación unificada A+C y compatibilidad de borradores', () => {
  beforeEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    capturedMapProps.length = 0;

    await localDb.establishments.clear();
    await localDb.fileBlobs.clear();
    await localDb.syncQueue.clear();

    useAppStore.setState({
      viewMode: 'explore',
      selectedId: null,
      hoveredId: null,
      searchQuery: '',
      comunaFilter: '',
      barrioFilter: '',
      sidebarOpen: true,
      mobileSheetSnap: 'peek',
      createModalOpen: false,
      syncDrawerOpen: false,
      loginModalOpen: false,
      isOnline: false,
      mapCenterTarget: null,
      userLocation: null,
      authSession: null,
      demoModeEnabled: false,
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ type: 'FeatureCollection', features: [] }),
    } as Response);

    vi.spyOn(apiClient, 'fetchPublicEstablishments').mockResolvedValue({ items: [], total: 0 });

    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      setTransform: vi.fn(),
      fillStyle: '',
      fillRect: vi.fn(),
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,iVBORw0KGgo=');
  });

  it('unifica "Registrar punto" en mapa e inventario, abre InventoryFormDialog aun sin sesión y enruta createModalOpen', async () => {
    const user = userEvent.setup();
    renderApp();

    // No legacy create CTAs anywhere
    expect(screen.queryByRole('button', { name: /Registrar establecimiento/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nueva ficha/i })).not.toBeInTheDocument();

    // Map primary CTA (desktop and mobile FAB) share "Registrar punto"
    const mapRegisterButtons = screen.getAllByRole('button', { name: 'Registrar punto' });
    expect(mapRegisterButtons.length).toBeGreaterThanOrEqual(1);

    await user.click(mapRegisterButtons[0]!);

    // Opens InventoryFormDialog even while logged out with inline Iniciar sesión prompt
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Nueva ficha de inventario' })).toBeInTheDocument();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/Inicia sesión institucional/i);
    expect(within(dialog).getByRole('button', { name: 'Guardar ficha' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Cerrar ficha de inventario/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Opening via store createModalOpen immediately resets createModalOpen and opens InventoryFormDialog
    act(() => {
      useAppStore.getState().setCreateModalOpen(true);
    });
    await waitFor(() => expect(useAppStore.getState().createModalOpen).toBe(false));
    expect(await screen.findByRole('heading', { name: 'Nueva ficha de inventario' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Cerrar ficha de inventario/i }));

    // Inventory workspace also uses "Registrar punto"
    await user.click(screen.getByRole('button', { name: /Inventario \(0\)/i }));
    const workspaceRegister = screen.getAllByRole('button', { name: 'Registrar punto' });
    expect(workspaceRegister.length).toBeGreaterThanOrEqual(1);
    await user.click(workspaceRegister[workspaceRegister.length - 1]!);
    expect(await screen.findByRole('heading', { name: 'Nueva ficha de inventario' })).toBeInTheDocument();
  });

  it('permite iniciar sesión desde el diálogo de ficha sin descartar lo diligenciado', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'login').mockResolvedValue({
      token: 'jwt-ok',
      user: author,
    });
    renderApp();

    await user.click(screen.getAllByRole('button', { name: 'Registrar punto' })[0]!);
    const nombreInput = await screen.findByRole('textbox', { name: 'Nombre' });
    await user.type(nombreInput, 'Punto antes de login');

    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    const loginHeading = await screen.findByRole('heading', { name: 'Acceso institucional' });
    expect(loginHeading).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Correo electrónico institucional/i), author.email);
    await user.type(screen.getByLabelText(/Contraseña/i), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Acceso institucional' })).not.toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Punto antes de login');
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled();
  }, 20_000);

  it('retoma un borrador A+C desde Mis registros conservando todos los campos estructurados', async () => {
    const user = userEvent.setup();
    useAppStore.setState({ authSession: { token: 'jwt-ok', user: author } });

    const draftId = '40000000-0000-4000-8000-000000000001';
    await saveLocalInventoryDraft({
      id: draftId,
      nombre: 'Mirador A+C Borrador',
      sector_codigo: 'SEC-CUL',
      ruta: 'Santa Elena',
      subruta: 'Cultura',
      tipo: 'Atractivo',
      comuna_codigo: '90',
      responsable_nombre: 'Lucía Gómez',
      responsable_cargo: 'Líder',
      responsable_telefono: '3009998877',
      responsable_correo: 'lucia@example.invalid',
      formalidad_estado: 'organizacion_comunitaria',
      rnt_estado: 'otra_habilitacion',
      rnt: 'HAB-09',
      operacion_detalle: {
        modalidad_atencion: 'solo_con_cita',
        reserva_canal: 'WhatsApp 3009998877',
        disponibilidad_cita: 'Fines de semana',
        tarifa_tipo: 'con_costo',
        tarifa_detalle: '$20.000',
      },
      servicios_detalle: {
        alimentacion: 'ofrece',
        banos: 'no_ofrece',
        parqueadero: 'sin_verificar',
        guianza: 'ofrece',
        transporte: 'sin_verificar',
        otros: 'sin_verificar',
      },
      accesibilidad_detalle: {
        movilidad_reducida: { estado: 'parcial', observacion: 'Escalón en entrada' },
        senalizacion: { estado: 'si' },
        material_ingles: { estado: 'no' },
        atencion_oral_ingles: { estado: 'por_verificar' },
        guianza_ingles: { estado: 'bajo_reserva', observacion: 'Con cita' },
      },
      seguridad_detalle: { medidas_seguridad: 'Sendero señalizado' },
      sostenibilidad_detalle: {
        manejo_ambiental_residuos: 'Separación en fuente',
        restricciones_aplica: 'aplica',
        restricciones_detalle: 'Zona protegida',
      },
      acuerdos_autorizacion_detalle: {
        disposicion_participar: 'si',
        acuerdos_notas: 'Interés en piloto',
        autorizacion_datos: { estado: 'aceptada', alcance: 'Uso institucional' },
        autorizacion_imagen: { estado: 'pendiente' },
      },
      priorizacion: { pertinencia: 4 },
      priorizacion_observaciones: { pertinencia: 'Alto potencial cultural' },
      capturado_por_id: author.id,
      capturado_por_nombre: author.nombre,
    });

    renderApp();
    await user.click(screen.getByRole('button', { name: 'Mis registros' }));
    expect(await screen.findByText('Mirador A+C Borrador')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar cola de sincronización' }));
    for (const session of [null, {
      token: 'other-session',
      user: { ...author, id: '00000000-0000-4000-8000-000000000002' },
    }]) {
      act(() => useAppStore.setState({ authSession: session }));
      await user.click(screen.getByRole('button', { name: 'Mis registros' }));
      expect(screen.queryByText('Mirador A+C Borrador')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Retomar borrador' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cerrar cola de sincronización' }));
    }
    act(() => useAppStore.setState({ authSession: { token: 'jwt-ok', user: author } }));
    await user.click(screen.getByRole('button', { name: 'Mis registros' }));
    const resumeBtn = await screen.findByRole('button', { name: 'Retomar borrador' });
    await user.click(resumeBtn);

    expect(await screen.findByRole('heading', { name: 'Completar borrador de inventario' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Mirador A+C Borrador');
    expect(screen.getByLabelText(/Nombre del responsable o contacto/i)).toHaveValue('Lucía Gómez');
    expect(screen.getByLabelText(/Correo electrónico/i)).toHaveValue('lucia@example.invalid');
    expect(screen.getByLabelText(/Estado de formalidad/i)).toHaveValue('organizacion_comunitaria');
    expect(screen.getByLabelText(/Número de habilitación/i)).toHaveValue('HAB-09');
    expect(screen.getByLabelText(/Canal o instrucciones de reserva/i)).toHaveValue('WhatsApp 3009998877');
    expect(screen.getByLabelText('Alimentación · Aplica')).toBeChecked();
    expect(screen.getByLabelText(/Observación de movilidad reducida/i)).toHaveValue('Escalón en entrada');
    expect(screen.getByLabelText('Medidas de seguridad: otro')).toHaveValue('Sendero señalizado');
    expect(screen.getByLabelText('Restricciones territoriales o patrimoniales: otro')).toHaveValue('Zona protegida');
    expect(screen.queryByLabelText(/Autorización de datos/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Autorización de imagen/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Observación de Pertinencia con el eje de entretenimiento/i)).toHaveValue(
      'Alto potencial cultural'
    );
    expect(screen.getByText(/Diligenciado por: Persona de Campo/i)).toBeInTheDocument();
    act(() => useAppStore.setState({ authSession: null }));
    expect(screen.queryByDisplayValue('Lucía Gómez')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Completar borrador de inventario' })).not.toBeInTheDocument();

  });

  it('permite al administrador recuperar un borrador heredado sin autor', async () => {
    useAppStore.setState({ authSession: { token: 'admin-token', user: { ...author, rol: 'administrador' } } });
    const user = userEvent.setup();
    const legacyId = '50000000-0000-4000-8000-000000000001';
    await localDb.establishments.put({
      id: legacyId,
      codigo: 'BORR',
      nombre: 'Tienda Heredada Borrador',
      responsable: 'Pedro Gómez',
      comuna_codigo: '14',
      comuna_nombre: 'El Poblado',
      barrio_codigo: '1418',
      barrio_nombre: 'El Poblado',
      latitud: null,
      longitud: null,
      precision_gps: null,
      fecha_captura: null,
      fecha_sincronizacion: null,
      estado: 'activo',
      sync_state: 'draft',
      consentimiento: null,
      sync_error: null,
      retry_count: 0,
      next_retry_at: null,
      created_at: '2026-12-15T10:00:00.000Z',
      updated_at: '2026-12-15T10:00:00.000Z',
    });

    renderApp();
    await user.click(screen.getByRole('button', { name: 'Mis registros' }));
    const resumeBtn = await screen.findByRole('button', { name: 'Retomar borrador' });
    await user.click(resumeBtn);

    expect(await screen.findByRole('heading', { name: 'Registrar establecimiento' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Tienda Heredada Borrador')).toBeInTheDocument();
  });

  it('deduplica en CartographicMap los IDs ya presentes en filteredEstablishments', async () => {
    const sharedId = '60000000-0000-4000-8000-000000000001';
    const uniqueInventoryId = '60000000-0000-4000-8000-000000000002';

    const legacyItem: PublicEstablishment = {
      id: sharedId,
      codigo: '1001',
      nombre: 'Punto Histórico',
      comuna_codigo: '14',
      comuna_nombre: 'El Poblado',
      barrio_codigo: '1418',
      barrio_nombre: 'El Poblado',
      latitud: 6.21,
      longitud: -75.57,
      precision_gps: 10,
      fecha_captura: '2026-12-15T10:00:00.000Z',
      estado: 'activo',
      fotografia_url: null,
      miniatura_url: null,
      sync_state: 'synced',
    };
    const invItem: PublicEstablishment = {
      id: uniqueInventoryId,
      codigo: 'DEP-001',
      nombre: 'Escenario Deportivo',
      comuna_codigo: '90',
      comuna_nombre: 'Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.22,
      longitud: -75.5,
      precision_gps: 8,
      fecha_captura: '2026-12-15T11:00:00.000Z',
      estado: 'activo',
      fotografia_url: null,
      miniatura_url: null,
      sector_codigo: 'DEP',
      tipo: 'Escenario',
      sync_state: 'synced',
    };

    vi.spyOn(apiClient, 'fetchPublicEstablishments').mockResolvedValue({
      items: [legacyItem, invItem],
      total: 2,
    });

    // Also store sharedId locally as es_inventario without sector_codigo (simulating historical point in inventory explorer)
    await localDb.establishments.put({
      id: sharedId,
      codigo: '1001',
      nombre: 'Punto Histórico',
      responsable: null,
      comuna_codigo: '14',
      comuna_nombre: 'El Poblado',
      barrio_codigo: '1418',
      barrio_nombre: 'El Poblado',
      latitud: 6.21,
      longitud: -75.57,
      precision_gps: 10,
      fecha_captura: '2026-12-15T10:00:00.000Z',
      fecha_sincronizacion: '2026-12-15T10:05:00.000Z',
      estado: 'activo',
      sync_state: 'synced',
      consentimiento: null,
      sync_error: null,
      retry_count: 0,
      next_retry_at: null,
      created_at: '2026-12-15T10:00:00.000Z',
      updated_at: '2026-12-15T10:05:00.000Z',
      es_inventario: true,
      operacion: 'Lunes a viernes',
      servicios: 'Guianza',
      capturado_por_id: author.id,
      capturado_por_nombre: author.nombre,
    });
    useAppStore.setState({ authSession: { token: 'jwt-ok', user: author } });

    renderApp();

    await waitFor(() => {
      const latest = capturedMapProps[capturedMapProps.length - 1];
      expect(latest?.establishments.map((e) => e.id)).toContain(sharedId);
      expect(latest?.inventoryRecords?.map((r) => r.id)).toContain(uniqueInventoryId);
      expect(latest?.inventoryRecords?.map((r) => r.id)).not.toContain(sharedId);
    });

    act(() => useAppStore.setState({ searchQuery: 'sin coincidencias' }));
    await waitFor(() => {
      const latest = capturedMapProps[capturedMapProps.length - 1]!;
      expect(latest.establishments.map((e) => e.id)).not.toContain(sharedId);
      expect(latest.inventoryRecords?.map((r) => r.id)).not.toContain(sharedId);
    });
    // The inventory workspace still includes historical records and authorized local summaries.
    await userEvent.setup().click(screen.getByRole('button', { name: /Inventario \(2\)/i }));
    await waitFor(() => {
      const latest = capturedMapProps[capturedMapProps.length - 1]!;
      expect(latest.inventoryRecords?.find((record) => record.id === sharedId))
        .toMatchObject({ operacion: 'Lunes a viernes', servicios: 'Guianza' });
    });
  });
});
