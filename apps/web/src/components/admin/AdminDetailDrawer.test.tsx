import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminDetailDrawer } from './AdminDetailDrawer';
import { apiClient } from '../../services/apiClient';
import type { AdminEstablishment } from '../../types/establishment';

describe('AdminDetailDrawer (Ficha A+C y registros históricos)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('separa Datos, Evidencias e Historial y protege el cambio de visibilidad', async () => {
    const user = userEvent.setup();
    const detail = {
      id: 'ficha-detalle', nombre: 'Archivo territorial', codigo: 'DEP-005',
      estado: 'inactivo', comuna_codigo: '90',
      firma_url: '/api/v1/files/private/example?exp=1',
    } as unknown as AdminEstablishment;
    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({ establishment: detail, audit: [] });
    const edit = vi.spyOn(apiClient, 'updateAdminEstablishment');
    const onClose = vi.fn();
    render(<AdminDetailDrawer establishmentId={detail.id} token="adm-jwt" onClose={onClose} onUpdated={vi.fn(async () => {})} />);
    expect(await screen.findByRole('heading', { name: 'Archivo territorial' })).toBeVisible();
    expect(screen.getByText('Inactivo')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Datos' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Datos' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ver firma histórica' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Evidencias' }));
    expect(screen.getByRole('tabpanel', { name: 'Evidencias' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver firma histórica' })).toBeVisible();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tabpanel', { name: 'Historial' })).toBeVisible();
    expect(screen.getByText('Aún no hay movimientos registrados.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /activar|desactivar|eliminar/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Datos' }));
    await user.click(screen.getByText('Visibilidad en el mapa'));
    await user.click(screen.getByRole('button', { name: 'Reactivar registro' }));
    expect(screen.getByRole('button', { name: 'Confirmar reactivación' })).toBeVisible();
    expect(edit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Volver al listado' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(edit).not.toHaveBeenCalled();
  });

  it('muestra inspección completa A+C (autoría, contacto responsable, formalidad/RNT, estructurados, acuerdos pendiente vs aceptada, 7 notas/subtotales/observaciones e historial) sin repetir campos opcionales vacíos', async () => {
    const detail = {
      id: '11111111-1111-4111-8111-111111111111',
      codigo: 'SEC-CUL-001',
      nombre: 'Casa Museo Santa Elena',
      responsable: '',
      comuna_codigo: '90',
      comuna_nombre: 'Corregimiento de Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.2089,
      longitud: -75.4995,
      precision_gps: 7.5,
      fecha_captura: '2026-12-14T10:00:00Z',
      estado: 'activo',
      fotografia_url: null,
      miniatura_url: null,
      firma_url: null,
      sync_state: 'synced',
      actualizado_en: '2026-12-14T11:00:00Z',
      sector_codigo: 'SEC-CUL',
      ruta: 'Santa Elena',
      subruta: 'Cultura',
      tipo: 'Atractivo',
      creado_por: 'rec-1',
      creado_por_nombre: 'Lucía Recolectora',
      ficha: {
        tipo: 'Atractivo',
        ruta: 'Santa Elena',
        subruta: 'Cultura',
        responsable_nombre: 'Don Ernesto Gómez',
        responsable_cargo: 'Director cultural',
        responsable_telefono: '3001234567',
        responsable_correo: 'ernesto@museo.test',
        contacto_privado: 'Extensión portería 104',
        formalidad_estado: 'organizacion_comunitaria',
        rnt_estado: 'no_aplica',
        rnt: '',
        operacion_detalle: {
          modalidad_atencion: 'horario_fijo',
          dias: [
            { dia: 'lunes', activo: true, turnos: [{ inicio: '08:00', fin: '12:00' }, { inicio: '14:00', fin: '17:00' }] },
            { dia: 'domingo', activo: false },
          ],
          reserva_previa: 'si',
          reserva_canal: 'WhatsApp institucional',
          capacidad: '30 personas',
          tarifa_tipo: 'con_costo',
          tarifa_detalle: '$10.000 COP',
          duracion_recorrido: '60 min',
        },
        servicios_detalle: {
          alimentacion: 'no_ofrece',
          banos: 'ofrece',
          parqueadero: 'sin_verificar',
          guianza: 'ofrece',
          transporte: 'no_ofrece',
          otros: 'ofrece',
          otros_detalle: 'Tienda de artesanías',
        },
        accesibilidad_detalle: {
          movilidad_reducida: { estado: 'parcial', observacion: 'Acceso primer piso' },
          senalizacion: { estado: 'si' },
          material_ingles: { estado: 'no' },
          atencion_oral_ingles: { estado: 'bajo_reserva', observacion: 'Con cita de 48 h' },
          guianza_ingles: { estado: 'por_verificar' },
        },
        seguridad_detalle: {
          medidas_seguridad: 'Botiquín y extintor vigente',
        },
        sostenibilidad_detalle: {
          manejo_ambiental_residuos: 'Separación en tres puntos',
          restricciones_aplica: 'aplica',
          restricciones_detalle: 'Zona de reserva forestal',
        },
        acuerdos_autorizacion_detalle: {
          disposicion_participar: 'si',
          acuerdos_notas: 'Interesado en ruta cultural fin de semana',
          autorizacion_datos: {
            estado: 'aceptada',
            alcance: 'Uso institucional alcaldía',
            version: 'v2026.1',
            fecha: '2026-12-14',
            evidencia_ref: 'ACTA-001',
          },
          autorizacion_imagen: {
            estado: 'pendiente',
            alcance: 'Pendiente validación junta',
          },
        },
      },
      priorizaciones: [
        {
          id: 'eval-old',
          version_formula: 'v1',
          pertinencia: 3,
          accesibilidad: 3,
          sostenibilidad: 3,
          calidad_seguridad: 3,
          logistica: 3,
          articulacion: 3,
          promocion: 3,
          puntaje_total: 60,
          clasificacion: 'complementaria',
          observaciones: {
            pertinencia: 'Observación histórica previa',
          },
          creado_en: '2026-12-13T09:00:00Z',
        },
        {
          id: 'eval-latest',
          version_formula: 'v1',
          pertinencia: 4,
          accesibilidad: 3,
          sostenibilidad: 5,
          calidad_seguridad: 4,
          logistica: 4,
          articulacion: 5,
          promocion: 4,
          puntaje_total: 82,
          clasificacion: 'incluida',
          observaciones: {
            pertinencia: 'Obs pertinencia final',
            accesibilidad: 'Obs accesibilidad final',
            sostenibilidad: 'Obs sostenibilidad final',
            calidad_seguridad: 'Obs calidad final',
            logistica: 'Obs logística final',
            articulacion: 'Obs articulación final',
            promocion: 'Obs promoción final',
          },
          creado_en: '2026-12-14T11:00:00Z',
        },
      ],
    } as unknown as AdminEstablishment;

    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({
      establishment: detail,
      audit: [],
    });

    render(
      <AdminDetailDrawer
        establishmentId={detail.id}
        token="adm-jwt"
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
      />
    );

    expect(await screen.findByText('Lucía Recolectora')).toBeInTheDocument();
    expect(screen.getByText('Don Ernesto Gómez')).toBeInTheDocument();
    expect(screen.getByText('Director cultural')).toBeInTheDocument();
    expect(screen.getByText('3001234567')).toBeInTheDocument();
    expect(screen.getByText('ernesto@museo.test')).toBeInTheDocument();
    expect(screen.getByText('Extensión portería 104')).toBeInTheDocument();

    expect(screen.getByText('Organización comunitaria')).toBeInTheDocument();
    expect(screen.getByText('08:00–12:00, 14:00–17:00')).toBeInTheDocument();
    expect(screen.getByText('WhatsApp institucional')).toBeInTheDocument();
    expect(screen.getByText('30 personas')).toBeInTheDocument();
    expect(screen.getByText('$10.000 COP')).toBeInTheDocument();
    expect(screen.getByText('Tienda de artesanías')).toBeInTheDocument();
    expect(screen.getByText('Acceso primer piso')).toBeInTheDocument();
    expect(screen.getByText('Con cita de 48 h')).toBeInTheDocument();
    expect(screen.getByText('Botiquín y extintor vigente')).toBeInTheDocument();
    expect(screen.getByText('Separación en tres puntos')).toBeInTheDocument();
    expect(screen.getByText('Zona de reserva forestal')).toBeInTheDocument();

    expect(screen.getByText('Interesado en ruta cultural fin de semana')).toBeInTheDocument();
    expect(screen.getByText('Aceptada')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByText('ACTA-001')).toBeInTheDocument();
    expect(screen.getByText('Pendiente validación junta')).toBeInTheDocument();

    expect(screen.getByText(/82\s*\/\s*100/)).toBeInTheDocument();
    expect(screen.getByText(/16\/20\s*pts/)).toBeInTheDocument();
    expect(screen.getByText('Obs pertinencia final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs accesibilidad final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs sostenibilidad final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs calidad final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs logística final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs articulación final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Obs promoción final', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByText('No capturado')).not.toBeInTheDocument();
    expect(screen.queryByText(/^No$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Observación histórica previa')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(screen.getByText(/60\s*\/\s*100/)).toBeInTheDocument();
    expect(screen.getByText('Observación histórica previa')).toBeInTheDocument();
  });

  it('muestra la portada y carga todas las fotografías al abrir Evidencias', async () => {
    const detail = {
      id: 'ficha-1', codigo: 'DEP-001', nombre: 'Punto de prueba', estado: 'activo',
      fotografias: [{ id: 'foto-2', orden: 2 }, { id: 'foto-1', orden: 1 }],
    } as unknown as AdminEstablishment;
    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({ establishment: detail, audit: [] });
    const fetchPhoto = vi.spyOn(apiClient, 'fetchPrivateInventoryPhoto').mockImplementation(async (_, photoId) => {
      if (photoId === 'foto-2') throw new Error('archivo no disponible');
      return new Blob(['jpeg'], { type: 'image/jpeg' });
    });
    const makeUrl = vi.fn(() => 'blob:galeria-privada');
    const revokeUrl = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: makeUrl, revokeObjectURL: revokeUrl }));
    try {
      const { unmount } = render(<AdminDetailDrawer establishmentId={detail.id} token="adm-jwt" onClose={vi.fn()} onUpdated={vi.fn(async () => {})} />);
      expect(await screen.findByRole('img', { name: 'Portada del establecimiento' })).toBeVisible();
      await userEvent.click(screen.getByRole('tab', { name: 'Evidencias' }));
      expect(await screen.findByRole('img', { name: 'Foto 1' })).toHaveAttribute('src', 'blob:galeria-privada');
      expect(screen.getByText('Portada pública')).toBeVisible();
      expect(fetchPhoto).toHaveBeenCalledTimes(2);
      expect(fetchPhoto).toHaveBeenCalledWith('ficha-1', 'foto-1', 'adm-jwt');
      expect(fetchPhoto).toHaveBeenCalledWith('ficha-1', 'foto-2', 'adm-jwt');
      expect(await screen.findByText('No se pudo abrir la foto 2.')).toBeVisible();
      expect(screen.getByRole('img', { name: 'Foto 1' })).toBeVisible();
      unmount();
      expect(revokeUrl).toHaveBeenCalledWith('blob:galeria-privada');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('cambia la portada de una ficha inactiva sin cambiar su estado', async () => {
    const detail = {
      id: 'ficha-orden', codigo: 'DEP-002', nombre: 'Registro inactivo', estado: 'inactivo', sector_codigo: 'DEP',
      fotografias: [{ id: 'portada', orden: 1 }, { id: 'segunda', orden: 2 }],
    } as unknown as AdminEstablishment;
    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({ establishment: detail, audit: [] });
    vi.spyOn(apiClient, 'fetchPrivateInventoryPhoto').mockRejectedValue(new Error('sin imagen en prueba'));
    const reorder = vi.spyOn(apiClient, 'reorderInventoryPhotos').mockResolvedValue();
    const editPoint = vi.spyOn(apiClient, 'updateAdminEstablishment');
    render(<AdminDetailDrawer establishmentId={detail.id} token="adm-jwt" onClose={vi.fn()} onUpdated={vi.fn(async () => {})} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Evidencias' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Editar fotos' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Usar foto 2 como portada' }));
    await waitFor(() => expect(reorder).toHaveBeenCalledWith(detail.id, ['segunda', 'portada'], 'adm-jwt'));
    expect(editPoint).not.toHaveBeenCalled();
  });

  it('conserva consentimiento histórico y firma_url restringida y muestra No capturado / Sin ruta asignada en registros legados', async () => {
    const legacyDetail: AdminEstablishment = {
      id: '22222222-2222-4222-8222-222222222222',
      codigo: '1002',
      nombre: 'Panadería Histórica',
      responsable: 'María Pérez',
      comuna_codigo: '11',
      comuna_nombre: 'Laureles Estadio',
      barrio_codigo: '1108',
      barrio_nombre: 'Laureles',
      latitud: 6.2458,
      longitud: -75.5956,
      precision_gps: 8,
      fecha_captura: '2026-12-10T16:05:00Z',
      estado: 'activo',
      fotografia_url: null,
      miniatura_url: null,
      firma_url: '/api/v1/files/private/firma-1002?exp=123&sig=abc',
      sync_state: 'synced',
      actualizado_en: '2026-12-10T16:06:00Z',
      consentimiento: {
        nombre_firmante: 'María Pérez',
        aceptado: true,
        version_terminos: 'v1.0-piloto',
        hash_contenido: 'hash-123',
        fecha_aceptacion: '2026-12-10T16:05:00Z',
      },
    };

    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({
      establishment: legacyDetail,
      audit: [],
    });

    render(
      <AdminDetailDrawer
        establishmentId={legacyDetail.id}
        token="adm-jwt"
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
      />
    );

    expect(await screen.findByText('Sin ruta asignada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Evidencias' }));
    expect(screen.getByText('v1.0-piloto')).toBeInTheDocument();
    expect(screen.getByText(/Aceptado:\s*Sí/i)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Firma de María Pérez/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver firma histórica' }));
    const sigImg = screen.getByRole('img', { name: /Firma de María Pérez/i });
    expect(sigImg).toHaveAttribute('src', '/api/v1/files/private/firma-1002?exp=123&sig=abc');
  });

  it('permite guardar edición administrativa en registro de inventario con responsable vacío sin exigir HTML required', async () => {
    const user = userEvent.setup();
    const inventoryDetail = {
      id: '33333333-3333-4333-8333-333333333333',
      codigo: 'DEP-005',
      nombre: 'Cancha Sin Responsable',
      responsable: '',
      comuna_codigo: '90',
      comuna_nombre: 'Corregimiento de Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.21,
      longitud: -75.5,
      precision_gps: 10,
      fecha_captura: '2026-12-14T10:00:00Z',
      estado: 'activo',
      fotografia_url: null,
      miniatura_url: null,
      firma_url: null,
      sync_state: 'synced',
      actualizado_en: '2026-12-14T10:00:00Z',
      sector_codigo: 'DEP',
      ficha: {
        tipo: 'Escenario',
      },
      priorizaciones: [],
    } as unknown as AdminEstablishment;

    vi.spyOn(apiClient, 'fetchAdminDetail').mockResolvedValue({
      establishment: inventoryDetail,
      audit: [],
    });
    const legacyPatch = vi.spyOn(apiClient, 'updateAdminEstablishment');
    const updateSpy = vi.spyOn(apiClient, 'updateInventory').mockResolvedValue({ establishment: { id: inventoryDetail.id, codigo: inventoryDetail.codigo } });

    render(
      <AdminDetailDrawer
        establishmentId={inventoryDetail.id}
        token="adm-jwt"
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
      />
    );

    await user.click(await screen.findByText('Editar información del registro'));
    const nombreInput = await screen.findByLabelText('Nombre del establecimiento');
    const respInput = screen.getByLabelText('Persona responsable');
    expect(respInput).not.toBeRequired();

    await user.clear(nombreInput);
    await user.type(nombreInput, 'Cancha Renovada');
    await user.type(screen.getByLabelText('Categoría'), 'Deporte');
    await user.type(screen.getByLabelText('Dirección o referencia'), 'Entrada principal');
    await user.type(screen.getByLabelText('Descripción del establecimiento'), 'Cancha oficial');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1));
    const [, patch] = updateSpy.mock.calls[0]!;
    expect(patch).toEqual({ nombre: 'Cancha Renovada', categoria: 'Deporte', direccion: 'Entrada principal', descripcion: 'Cancha oficial' });
    expect(legacyPatch).not.toHaveBeenCalled();
  });
});
