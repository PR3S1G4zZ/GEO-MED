import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  InventoryFormDialog,
  type InventoryEditableRecord,
  type InventoryFormDialogProps,
  type InventoryResumableDraft,
} from './InventoryFormDialog';
import { useAppStore } from '../../store/useAppStore';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';
import { processEstablishmentPhoto } from '../../utils/imageProcessing';

vi.mock('../../utils/imageProcessing', () => ({
  processEstablishmentPhoto: vi.fn(async (file: File) => ({
    photoBlob: file,
    thumbnailBlob: file,
    photoDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
    thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
    width: 64,
    height: 48,
  })),
}));

function renderDialog(props: Partial<InventoryFormDialogProps> = {}, asAdmin = Boolean(props.initialRecord)) {
  if (asAdmin && useAppStore.getState().authSession?.user.rol !== 'administrador') {
    useAppStore.setState({ authSession: { token: 'admin-test', user: { ...testAuthor, rol: 'administrador' } } });
  }
  const onOpenChange = vi.fn();
  const onSubmitRecord = vi.fn<InventoryFormDialogProps['onSubmitRecord']>(async () => {});
  const onSaveDraft = vi.fn<NonNullable<InventoryFormDialogProps['onSaveDraft']>>(async () => {});
  const onUpdateRecord = vi.fn<NonNullable<InventoryFormDialogProps['onUpdateRecord']>>(async () => {});
  const onRequestLogin = vi.fn();
  const rendered = render(
    <InventoryFormDialog
      open
      isOnline={false}
      onOpenChange={onOpenChange}
      onSubmitRecord={onSubmitRecord}
      onSaveDraft={onSaveDraft}
      onUpdateRecord={onUpdateRecord}
      onRequestLogin={onRequestLogin}
      {...props}
    />
  );
  return { ...rendered, onOpenChange, onSubmitRecord, onSaveDraft, onUpdateRecord, onRequestLogin };
}

const testAuthor = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'campo@example.invalid',
  nombre: 'Persona de campo de prueba',
  rol: 'recolector' as const,
};

function makeEditableRecord(ownerId = testAuthor.id): InventoryEditableRecord {
  return {
    id: '30000000-0000-4000-8000-000000000001',
    codigo: 'INV-0007',
    sector_codigo: 'SEC-CUL',
    tipo: 'Escenario',
    nombre: 'Casa cultural de prueba',
    comuna_codigo: '90',
    comuna_nombre: 'Corregimiento de Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    ruta: 'Santa Elena',
    subruta: 'Cultura',
    descripcion: 'Descripción de prueba',
    categoria: 'Cultural',
    direccion: 'Referencia de acceso de prueba',
    barrio_vereda_texto: null,
    contacto_privado: null,
    responsable_nombre: 'Marta Vélez',
    responsable_cargo: 'Coordinadora',
    responsable_telefono: '3001234567',
    responsable_correo: 'marta@example.invalid',
    formalidad_estado: 'organizacion_comunitaria',
    rnt_estado: 'no_aplica',
    rnt: null,
    operacion: null,
    servicios: null,
    accesibilidad: null,
    seguridad: null,
    sostenibilidad: null,
    acuerdos: null,
    gps: {
      latitud: 6.234567,
      longitud: -75.56789,
      precision_gps: 9.25,
      metodo: 'web_geolocation',
      fecha_captura: '2026-12-15T12:00:00.000Z',
    },
    priorizacion: {
      pertinencia: 4,
      accesibilidad: 4,
      sostenibilidad: 4,
      calidad_seguridad: 4,
      logistica: 4,
      articulacion: 4,
      promocion: 4,
    },
    priorizacion_observaciones: {
      pertinencia: 'Buena alineación cultural',
    },
    version_formula: 'v1',
    capturado_por_id: ownerId,
    capturado_por_nombre: 'Autora original de prueba',
    sync_state: 'synced',
    fecha_captura: '2026-12-15T12:00:00.000Z',
    fotografias: [
      {
        id: '20000000-0000-4000-8000-000000000001',
        orden: 1,
        blob: new Blob([new Uint8Array([1, 1, 1])], { type: 'image/jpeg' }),
        isNew: false,
        thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      },
    ],
    fotografias_eliminadas: [],
    editor: { id: testAuthor.id, nombre: testAuthor.nombre, rol: 'recolector' },
  };
}

function mockGpsSuccess(lat = 6.234567, lng = -75.56789, accuracy = 9.25, timestamp = 1_765_560_000_000) {
  let deliverReading: (() => void) | null = null;
  const getCurrentPosition = vi.fn((success: PositionCallback) => {
    deliverReading = () => {
      success({
        coords: {
          latitude: lat,
          longitude: lng,
          accuracy,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp,
      } as GeolocationPosition);
    };
  });
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
  return async () => {
    await act(async () => {
      deliverReading?.();
    });
  };
}

let deliverGpsReading: (() => Promise<void>) | null = null;

async function completeRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/^Ruta \/ subruta/), 'SEC-CUL');
  await user.selectOptions(screen.getByLabelText(/^Tipo de registro/), 'Escenario');
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), {
    target: { value: 'Casa cultural de prueba' },
  });
  await user.selectOptions(screen.getByLabelText(/^Comuna o corregimiento/), '90');
  fireEvent.change(screen.getByLabelText(/Pertinencia con el eje de entretenimiento, de 0 a 5/), {
    target: { value: '0' },
  });
  fireEvent.change(screen.getByLabelText(/Accesibilidad física y comunicacional, de 0 a 5/), {
    target: { value: '1,5' },
  });
  fireEvent.change(screen.getByLabelText(/Sostenibilidad y protección del patrimonio, de 0 a 5/), {
    target: { value: '2.5' },
  });
  fireEvent.change(screen.getByLabelText(/Calidad y seguridad del servicio, de 0 a 5/), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText(/Conectividad y viabilidad logística, de 0 a 5/), {
    target: { value: '4' },
  });
  fireEvent.change(screen.getByLabelText(/Articulación con actores y comunidad, de 0 a 5/), {
    target: { value: '5' },
  });
  fireEvent.change(screen.getByLabelText(/Potencial de promoción y comercialización, de 0 a 5/), {
    target: { value: '0' },
  });
  fireEvent.change(screen.getByLabelText('Dirección o referencia de acceso'), {
    target: { value: 'Referencia de acceso sintética para prueba' },
  });
  const image = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'fachada.jpg', { type: 'image/jpeg' });
  await user.upload(screen.getByLabelText('Seleccionar fotografías de la galería'), image);
  await screen.findByText('1 de 5');
  await user.click(screen.getByRole('button', { name: 'Leer ubicación GPS' }));
  await deliverGpsReading?.();
  return image;
}

describe('InventoryFormDialog (Ficha A+C completa)', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    useAppStore.setState({
      authSession: {
        token: 'test-jwt',
        user: testAuthor,
      },
    });
    deliverGpsReading = mockGpsSuccess();
  });

  it('mantiene diseño cívico sobrio sin gradientes ni SignaturePad, con barra de progreso y salto rápido a los diez bloques de captura', () => {
    const { baseElement } = renderDialog({ actorSurveyCapture: true });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(`Diligenciado por: ${testAuthor.nombre}`)).toBeVisible();

    expect(dialog.innerHTML).not.toMatch(/bg-gradient-/);
    expect(baseElement.querySelector('canvas')).not.toBeInTheDocument();
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/\bfirma\b/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Borrar firma/i })).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Secciones de la ficha/i });
    expect(within(nav).getByRole('button', { name: /1\. Identificación/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /8\. Priorización/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /9\. Fotos/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: '10. Encuesta del actor' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '10');
    expect(within(nav).queryByRole('button', { name: /Acuerdos/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar ficha' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeInTheDocument();
  });

  it('en móvil abre las observaciones guardadas y deja plegadas las vacías', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    try {
      renderDialog({ initialRecord: {
        ...makeEditableRecord(),
        accesibilidad_detalle: {
          movilidad_reducida: { estado: 'parcial', observacion: 'Rampa al costado' },
          senalizacion: { estado: 'por_verificar' },
          material_ingles: { estado: 'por_verificar' },
          atencion_oral_ingles: { estado: 'por_verificar' },
          guianza_ingles: { estado: 'por_verificar' },
        },
      } });
      const notes = [
        [/Observación de movilidad reducida/i, 'Rampa al costado'],
        [/Observación de Pertinencia con el eje de entretenimiento/i, 'Buena alineación cultural'],
      ] as const;
      for (const [name, value] of notes) {
        const field = screen.getByLabelText(name);
        expect(field).toHaveValue(value);
        expect(field.closest('details')).toHaveAttribute('open');
      }
      expect(screen.getByLabelText(/Observación de señalización/i).closest('details')).not.toHaveAttribute('open');
      expect(screen.getByLabelText(/Observación de Accesibilidad física y comunicacional/i).closest('details')).not.toHaveAttribute('open');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('muestra etiquetas legibles de Ruta/subruta sin códigos internos y el catálogo oficial de Tipo de registro', () => {
    renderDialog();
    const routeSelect = screen.getByLabelText(/^Ruta \/ subruta/) as HTMLSelectElement;
    const visibleRouteLabels = Array.from(routeSelect.options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent?.trim());
    expect(visibleRouteLabels).toEqual([
      'Ruta Deporte',
      'Santa Elena · Cultura',
      'Santa Elena · Social',
      'Santa Elena · Deporte',
    ]);

    const dialogText = screen.getByRole('dialog').textContent ?? '';
    expect(dialogText).not.toMatch(/\b(DEP|SEC-CUL|SEC-SOC|SEC-DEP)\b/);

    const typeSelect = screen.getByLabelText(/^Tipo de registro/) as HTMLSelectElement;
    const typeLabels = Array.from(typeSelect.options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent?.trim());
    expect(typeLabels).toEqual([
      'Atractivo',
      'Operador',
      'Prestador',
      'Escenario',
      'Servicio complementario',
      'Infraestructura de apoyo',
    ]);
  });

  it('captura ficha A+C completa sin firma ni canvas, con GPS real, Anexo C y metadatos de cierre', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord, onOpenChange } = renderDialog();
    const image = await completeRequiredFields(user);

    expect(await screen.findByText('6.234567°')).toBeInTheDocument();
    expect(screen.getByText(/no asignamos veredas ficticias/i)).toBeInTheDocument();
    const closingMeta = screen.getByLabelText('Cierre y trazabilidad');
    expect(screen.getByText(/Diligenciado por: Persona de campo de prueba/i)).toBeInTheDocument();
    expect(within(closingMeta).getByText('Borrador')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));

    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted).toBeDefined();
    expect(submitted?.sector_codigo).toBe('SEC-CUL');
    expect(submitted?.ruta).toBe('Santa Elena');
    expect(submitted?.subruta).toBe('Cultura');
    expect(submitted?.tipo).toBe('Escenario');
    expect(submitted?.nombre).toBe('Casa cultural de prueba');
    expect(submitted?.comuna_codigo).toBe('90');
    expect(submitted?.barrio_codigo).toBeUndefined();
    expect(submitted?.gps).toEqual({
      latitud: 6.234567,
      longitud: -75.56789,
      precision_gps: 9.25,
      metodo: 'web_geolocation',
      fecha_captura: new Date(1_765_560_000_000).toISOString(),
    });
    expect(submitted?.direccion).toBe('Referencia de acceso sintética para prueba');
    expect(submitted?.capturado_por_id).toBe(testAuthor.id);
    expect(submitted?.capturado_por_nombre).toBe(testAuthor.nombre);
    expect(submitted?.priorizacion).toEqual({
      pertinencia: 0,
      accesibilidad: 1.5,
      sostenibilidad: 2.5,
      calidad_seguridad: 3,
      logistica: 4,
      articulacion: 5,
      promocion: 0,
    });
    expect(submitted?.fotografias).toHaveLength(1);
    expect(submitted?.fotografias[0]?.blob).toBe(image);
    expect(submitted).not.toHaveProperty('firmaBlob');
    expect(submitted).not.toHaveProperty('consentimiento');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  }, 60_000);

  it('permite escoger una categoría o escribir Otra y guarda el texto, no la opción del menú', async () => {
    const user = userEvent.setup();
    const { onSaveDraft } = renderDialog();
    const category = screen.getByRole('combobox', { name: 'Categoría' });
    expect(within(category).getAllByRole('option').at(-1)).toHaveTextContent('Otra');
    await user.selectOptions(category, screen.getByRole('option', { name: 'Gastronomía' }));
    expect(category).toHaveValue('Gastronomía');
    expect(screen.queryByLabelText('Especifica la categoría')).not.toBeInTheDocument();
    await user.selectOptions(category, screen.getByRole('option', { name: 'Otra' }));
    await user.type(screen.getByLabelText('Especifica la categoría'), 'Oficios tradicionales');
    await user.type(screen.getByRole('textbox', { name: /^Nombre$/ }), 'Taller de prueba');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(onSaveDraft.mock.calls[0]?.[0].categoria).toBe('Oficios tradicionales'));
  });

  it('muestra la categoría anterior sin cambiarla por Otra', async () => {
    await act(async () => { renderDialog({ initialRecord: makeEditableRecord() }); });
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveDisplayValue('Otra');
    expect(screen.getByLabelText('Especifica la categoría')).toHaveValue('Cultural');
  });

  it('mantiene dirección y GPS independientes y preserva el borrador cuando el GPS falla', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSaveDraft } = renderDialog();

    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Lugar con falla GPS');
    await user.type(screen.getByLabelText('Dirección o referencia de acceso'), 'Vereda El Plan km 3');

    await user.click(screen.getByRole('button', { name: 'Leer ubicación GPS' }));
    await deliverGpsReading?.();
    expect(await screen.findByText('6.234567°')).toBeInTheDocument();
    expect(screen.getByLabelText('Dirección o referencia de acceso')).toHaveValue('Vereda El Plan km 3');

    // Editing address never changes GPS coordinates
    await user.clear(screen.getByLabelText('Dirección o referencia de acceso'));
    await user.type(screen.getByLabelText('Dirección o referencia de acceso'), 'Finca La Palma');
    expect(screen.getByText('6.234567°')).toBeInTheDocument();

    // Recapturing GPS never overwrites address
    deliverGpsReading = mockGpsSuccess(6.24, -75.55, 5);
    await user.click(screen.getByRole('button', { name: 'Recapturar GPS' }));
    await deliverGpsReading();
    expect(await screen.findByText('6.240000°')).toBeInTheDocument();
    expect(screen.getByLabelText('Dirección o referencia de acceso')).toHaveValue('Finca La Palma');

    // GPS denial preserves entered data and allows saving draft
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((_s, err) => err({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 })),
      },
      configurable: true,
    });
    await user.click(screen.getByRole('button', { name: 'Recapturar GPS' }));
    expect(await screen.findByText(/permiso de ubicación fue denegado/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Dirección o referencia de acceso')).toHaveValue('Finca La Palma');

    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    expect(onSaveDraft.mock.calls[0]?.[0].direccion).toBe('Finca La Palma');
  }, 20_000);

  it('no guarda coordenadas si el navegador niega el GPS inicialmente y bloquea envío final', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: vi.fn((_success, error) => error({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 })) },
      configurable: true,
    });
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Leer ubicación GPS' }));
    expect(await screen.findByText(/permiso de ubicación fue denegado/i)).toBeInTheDocument();
    expect(screen.queryByText(/Latitud WGS84/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(onSubmitRecord).not.toHaveBeenCalled();
  });

  it('gestiona Bloque 3 (4 campos privados independientes, formalidad y RNT condicional sin inventar número)', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord } = renderDialog();
    await completeRequiredFields(user);

    expect(screen.getByText(/reemplaza a quien diligencia/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Nombre del responsable o contacto/i), 'Carlos Rojas');
    await user.type(screen.getByLabelText(/Cargo o rol/i), 'Administrador');
    await user.type(screen.getByLabelText(/Teléfono/i), '3115550000');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'correo-invalido');

    await user.selectOptions(screen.getByLabelText(/Estado de formalidad/i), 'formalizado');
    await user.selectOptions(screen.getByLabelText(/Estado de RNT/i), 'tiene_rnt');
    const rntInput = screen.getByLabelText(/Número de RNT/i);
    await user.type(rntInput, '998877');

    // Switching back to no_aplica clears and hides RNT
    await user.selectOptions(screen.getByLabelText(/Estado de RNT/i), 'no_aplica');
    expect(screen.queryByLabelText(/Número de RNT/i)).not.toBeInTheDocument();

    // Selecting tiene_rnt without number fails validation; invalid email also fails
    await user.selectOptions(screen.getByLabelText(/Estado de RNT/i), 'tiene_rnt');
    expect(screen.getByLabelText(/Número de RNT/i)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(await screen.findByText(/correo electrónico válido/i)).toBeInTheDocument();
    expect(screen.getByText(/ingresa el número de RNT/i)).toBeInTheDocument();
    expect(onSubmitRecord).not.toHaveBeenCalled();

    // Fix email and clear RNT state to por_verificar
    await user.clear(screen.getByLabelText(/Correo electrónico/i));
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'carlos@example.invalid');
    await user.selectOptions(screen.getByLabelText(/Estado de RNT/i), 'por_verificar');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));

    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted?.responsable_nombre).toBe('Carlos Rojas');
    expect(submitted?.responsable_cargo).toBe('Administrador');
    expect(submitted?.responsable_telefono).toBe('3115550000');
    expect(submitted?.responsable_correo).toBe('carlos@example.invalid');
    expect(submitted?.formalidad_estado).toBe('formalizado');
    expect(submitted?.rnt_estado).toBe('por_verificar');
    expect(submitted?.rnt).toBeUndefined();
  }, 90_000);

  it('guarda horarios por grupo, valida turnos, conserva la reserva y no exige un monto', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord } = renderDialog();
    await completeRequiredFields(user);

    await user.click(screen.getByLabelText('Solo con cita'));
    expect(screen.queryByRole('group', { name: 'Horario 1' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Disponibilidad habitual/i)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Horario fijo'));
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(await screen.findByText(/Selecciona al menos un día activo/i)).toBeInTheDocument();

    const first = within(screen.getByRole('group', { name: 'Horario 1' }));
    await user.click(first.getByRole('button', { name: 'Lunes a viernes' }));
    const fill = (group: typeof first, index: number, inicio: string, fin: string) => {
      fireEvent.change(group.getByLabelText('Hora de inicio turno ' + index), { target: { value: inicio } });
      fireEvent.change(group.getByLabelText('Hora de fin turno ' + index), { target: { value: fin } });
    };
    fill(first, 1, '08:00', '12:00');
    await user.click(first.getByRole('button', { name: 'Agregar turno' }));
    fill(first, 2, '11:00', '15:00');
    expect(await screen.findByText(/los turnos no pueden solaparse/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(onSubmitRecord).not.toHaveBeenCalled();

    fill(first, 2, '14:00', '18:00');
    await user.click(screen.getByRole('button', { name: 'Agregar horario distinto' }));
    const second = within(screen.getByRole('group', { name: 'Horario 2' }));
    expect(second.getByLabelText('Lunes')).toBeDisabled();
    await user.click(second.getByLabelText('Sábado'));
    fill(second, 1, '09:00', '13:00');

    await user.click(screen.getByLabelText('¿Requiere reserva previa? · Sí'));
    await user.selectOptions(screen.getByLabelText('Tipo de tarifa'), 'segun_actividad');
    expect(screen.getByText('Agregar detalle de tarifa o cupo (opcional)').closest('details')).not.toHaveAttribute('open');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));
    const op = onSubmitRecord.mock.calls[0]?.[0]?.operacion_detalle;
    expect(op).toMatchObject({ modalidad_atencion: 'horario_fijo', reserva_previa: 'si', tarifa_tipo: 'segun_actividad' });
    expect(op?.tarifa_detalle).toBeUndefined();
    expect(op?.dias).toHaveLength(7);
    for (const dia of ['lunes', 'martes', 'miercoles', 'jueves', 'viernes']) {
      expect(op?.dias?.find(d => d.dia === dia)).toMatchObject({
        activo: true, turnos: [{ inicio: '08:00', fin: '12:00' }, { inicio: '14:00', fin: '18:00' }],
      });
    }
    expect(op?.dias?.find(d => d.dia === 'sabado')).toMatchObject({
      activo: true, turnos: [{ inicio: '09:00', fin: '13:00' }],
    });
    expect(op?.dias?.find(d => d.dia === 'domingo')?.activo).toBe(false);
  }, 90_000);

  it('reabre horarios guardados por día y conserva tarifa y cupo al editar otro dato', async () => {
    const user = userEvent.setup({ delay: null });
    const { onUpdateRecord } = renderDialog({
      initialRecord: {
        ...makeEditableRecord(),
        operacion_detalle: {
          modalidad_atencion: 'horario_fijo',
          reserva_previa: 'no',
          dias: [
            { dia: 'lunes', activo: true, turnos: [{ inicio: '08:00', fin: '14:00' }] },
            { dia: 'miercoles', activo: true, turnos: [{ inicio: '08:00', fin: '14:00' }] },
            { dia: 'sabado', activo: true, turnos: [{ inicio: '09:00', fin: '13:00' }] },
          ],
          tarifa_tipo: 'no_aplica',
          tarifa_detalle: 'Según el escenario',
          capacidad: 'Máximo 16',
        },
      },
    });
    const first = within(screen.getByRole('group', { name: 'Horario 1' }));
    expect(first.getByLabelText('Lunes')).toBeChecked();
    expect(first.getByLabelText('Miércoles')).toBeChecked();
    expect(first.getByLabelText('Martes')).not.toBeChecked();
    expect(within(screen.getByRole('group', { name: 'Horario 2' })).getByLabelText('Sábado')).toBeChecked();
    expect(screen.getByLabelText('Tipo de tarifa')).toHaveValue('no_aplica');
    expect(screen.getByText('Ver o editar detalle de tarifa y cupo').closest('details')).not.toHaveAttribute('open');
    await user.clear(screen.getByRole('textbox', { name: 'Nombre' }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Punto de prueba editado');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    await waitFor(() => expect(onUpdateRecord).toHaveBeenCalledTimes(1));
    const updated = onUpdateRecord.mock.calls[0]?.[0];
    expect(updated?.operacion_detalle).toMatchObject({
      reserva_previa: 'no', tarifa_tipo: 'no_aplica', tarifa_detalle: 'Según el escenario', capacidad: 'Máximo 16',
    });
    expect(updated?.operacion_detalle?.dias?.filter(d => d.activo)).toEqual([
      { dia: 'lunes', activo: true, turnos: [{ inicio: '08:00', fin: '14:00' }] },
      { dia: 'miercoles', activo: true, turnos: [{ inicio: '08:00', fin: '14:00' }] },
      { dia: 'sabado', activo: true, turnos: [{ inicio: '09:00', fin: '13:00' }] },
    ]);
  }, 90_000);

  it('mantiene Servicios, Accesibilidad y Seguridad independientes sin añadir autorizaciones', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord } = renderDialog();
    await completeRequiredFields(user);

    // Block 5: Blank and explicit No aplica remain distinct
    const services = within(screen.getByRole('region', { name: '5. Servicios' }));
    expect(services.queryByText('Sin verificar')).not.toBeInTheDocument();
    expect(services.getByLabelText('Alimentación · Aplica')).not.toBeChecked();
    expect(services.getByLabelText('Alimentación · No aplica')).not.toBeChecked();
    await user.click(services.getByLabelText('Baños · No aplica'));
    await user.click(screen.getByLabelText('Alimentación · Aplica'));
    await user.click(screen.getByLabelText('Otros servicios · Aplica'));
    await user.type(screen.getByLabelText(/Detalle de otros servicios/i), 'Café y artesanías');

    // Block 6: Accessibility & language independent
    await user.click(screen.getByLabelText('Material escrito o informativo en inglés · Aplica'));
    const access = within(screen.getByRole('region', { name: '6. Accesibilidad e idioma' }));
    expect(access.queryByText('Por verificar')).not.toBeInTheDocument();
    expect(access.getByLabelText('Guianza en inglés · Aplica')).not.toBeChecked();
    expect(access.getByLabelText('Atención oral en inglés · Bajo reserva')).toBeEnabled();
    await user.click(screen.getByLabelText('Guianza en inglés · Bajo reserva'));
    await user.type(screen.getByLabelText(/Observación de guianza en inglés/i), 'Solicitar 48 horas antes');

    // Block 7: Security & Sustainability
    await user.click(screen.getByLabelText('Extintores'));
    await user.click(screen.getByLabelText('Botiquín de primeros auxilios'));
    await user.click(screen.getByLabelText('Reserva forestal o zona protegida'));
    await user.click(screen.getByLabelText('Uso de suelo rural'));

    expect(screen.queryByLabelText(/Autorización de datos/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));

    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted?.servicios_detalle).toEqual({
      alimentacion: 'ofrece',
      banos: 'no_ofrece',
      parqueadero: 'sin_verificar',
      guianza: 'sin_verificar',
      transporte: 'sin_verificar',
      otros: 'ofrece',
      otros_detalle: 'Café y artesanías',
    });
    expect(submitted?.accesibilidad_detalle?.material_ingles.estado).toBe('si');
    expect(submitted?.accesibilidad_detalle?.guianza_ingles).toEqual({
      estado: 'bajo_reserva',
      observacion: 'Solicitar 48 horas antes',
    });
    expect(submitted?.seguridad_detalle).toEqual({ medidas_seguridad: 'Botiquín de primeros auxilios; Extintores' });
    expect(submitted?.sostenibilidad_detalle?.restricciones_aplica).toBe('aplica');
    expect(submitted?.sostenibilidad_detalle?.restricciones_detalle).toBe(
      'Reserva forestal o zona protegida; Uso de suelo rural'
    );
    expect(submitted?.acuerdos_autorizacion_detalle).toBeUndefined();
  }, 60_000);

  it('preserva exactamente el acuerdo privado anterior al editar otra parte de la ficha', async () => {
    const user = userEvent.setup({ delay: null });
    const detail = {
      disposicion_participar: 'si',
      acuerdos_notas: 'Compromiso previo de prueba',
      autorizacion_datos: { estado: 'aceptada', version: 'v0', fecha: '2026-12-10T18:22:15Z', evidencia_ref: 'documento-privado' },
      autorizacion_imagen: { estado: 'pendiente' },
    } as const;
    const { onUpdateRecord } = renderDialog({
      initialRecord: { ...makeEditableRecord(), acuerdos: 'Texto original', acuerdos_autorizacion_detalle: detail },
    });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onUpdateRecord).toHaveBeenCalledTimes(1));
    expect(onUpdateRecord.mock.calls[0]?.[0]).toMatchObject({
      acuerdos: 'Texto original',
      acuerdos_autorizacion_detalle: detail,
    });
  });

  it('acorta el encabezado y el acceso a priorización sin quitar el título completo de la sección', () => {
    renderDialog();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(/^Caracterización territorial y priorización técnica/);
    expect(screen.getByRole('button', { name: /^8\. Priorización$/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: /8\. Matriz de criterios de selección y priorización de experiencias \(Anexo C\)/ })).toBeVisible();
  });

  it('usa Anexo C completo sin mostrar pesos, con observaciones opcionales, estado Sin diligenciar y clasificación sin redondeo', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();

    expect(screen.getAllByText('Sin diligenciar').length).toBeGreaterThanOrEqual(7);
    const annex = screen.getByRole('region', { name: /Matriz de criterios de selección y priorización de experiencias \(Anexo C\)/i });
    expect(annex).not.toHaveTextContent(/\d\s*%|Subtotal:/);
    expect(screen.getByText(/Sin clasificación final hasta completar los 7 criterios/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Pertinencia con el eje de entretenimiento, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Accesibilidad física y comunicacional, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Sostenibilidad y protección del patrimonio, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Calidad y seguridad del servicio, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Conectividad y viabilidad logística, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Articulación con actores y comunidad, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Potencial de promoción y comercialización, de 0 a 5/), '0');

    const liveResult = screen.getByText('Solo inventario').closest('[aria-live="polite"]');
    expect(liveResult).toHaveTextContent(/0\s*\/\s*100/);
    expect(liveResult).toHaveTextContent(/Resultado definitivo calculado en el servidor/i);

    // Optional observation field exists on each criterion without making it mandatory
    await user.type(
      screen.getByLabelText(/Observación de Pertinencia con el eje de entretenimiento/i),
      'Nota opcional'
    );

    await user.clear(screen.getByLabelText(/Pertinencia con el eje de entretenimiento, de 0 a 5/));
    await user.type(screen.getByLabelText(/Pertinencia con el eje de entretenimiento, de 0 a 5/), '3,5');
    const expected = calculateInventoryPrioritization({
      pertinencia: 3.5,
      accesibilidad: 0,
      sostenibilidad: 0,
      calidad_seguridad: 0,
      logistica: 0,
      articulacion: 0,
      promocion: 0,
    });
    const updatedLiveResult = screen.getByText('Solo inventario').closest('[aria-live="polite"]');
    expect(updatedLiveResult?.textContent).toContain(
      expected.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 })
    );
  }, 30_000);

  it('rechaza puntuaciones superiores a cinco antes de guardar', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSubmitRecord } = renderDialog();
    await completeRequiredFields(user);
    const accessibility = screen.getByLabelText(/Accesibilidad física y comunicacional, de 0 a 5/);
    await user.clear(accessibility);
    await user.type(accessibility, '5,1');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));

    expect(
      await screen.findByText(/Accesibilidad física y comunicacional: ingresa un número entre 0 y 5/)
    ).toBeInTheDocument();
    expect(onSubmitRecord).not.toHaveBeenCalled();
  }, 30_000);

  it('permite abrir sin sesión con botón Iniciar sesión inline y bloquea guardar hasta autenticar', async () => {
    const user = userEvent.setup({ delay: null });
    useAppStore.setState({ authSession: null });
    const { onRequestLogin } = renderDialog();

    expect(screen.getByRole('alert')).toHaveTextContent(/Inicia sesión institucional/i);
    expect(screen.getByRole('button', { name: 'Guardar ficha' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(onRequestLogin).toHaveBeenCalledTimes(1);
  });

  it('guarda un borrador parcial offline con todos los bloques estructurados y lo retoma conservando su ID', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSaveDraft } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Borrador de prueba');
    await user.selectOptions(screen.getByLabelText(/^Estado de formalidad/i), 'en_proceso');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    const draft = onSaveDraft.mock.calls[0]?.[0];
    expect(draft?.nombre).toBe('Borrador de prueba');
    expect(draft?.formalidad_estado).toBe('en_proceso');
    expect(draft?.capturado_por_id).toBe(testAuthor.id);
    expect(draft?.gps).toBeUndefined();

    cleanup();
    const draftId = '10000000-0000-4000-8000-000000000001';
    const resumable: InventoryResumableDraft = {
      id: draftId,
      nombre: 'Borrador retomado',
      tipo: 'Escenario',
      comuna_codigo: '90',
      sector_codigo: 'SEC-CUL',
      ruta: 'Santa Elena',
      subruta: 'Cultura',
      formalidad_estado: 'formalizado',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-777',
      priorizacion_observaciones: { pertinencia: 'Obs previa' },
      capturado_por_id: testAuthor.id,
      capturado_por_nombre: testAuthor.nombre,
      sync_state: 'draft',
      fotografias: [],
    };
    const { onSaveDraft: onSaveDraft2 } = renderDialog({ initialDraft: resumable });
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Borrador retomado');
    expect(screen.getByLabelText(/Número de RNT/i)).toHaveValue('RNT-777');
    expect(screen.getByLabelText(/Observación de Pertinencia con el eje de entretenimiento/i)).toHaveValue(
      'Obs previa'
    );
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(onSaveDraft2).toHaveBeenCalledTimes(1));
    expect(onSaveDraft2.mock.calls[0]?.[0].id).toBe(draftId);
  }, 15_000);

  it('impide que el recolector propietario edite una ficha definitiva', async () => {
    const { onUpdateRecord } = renderDialog({ initialRecord: makeEditableRecord() }, false);
    expect(screen.getByRole('alert')).toHaveTextContent(/Solo una persona administradora puede editar una ficha guardada/i);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled());
    expect(onUpdateRecord).not.toHaveBeenCalled();
  });

  it('bloquea a otro recolector y permite la edición a una sesión administradora', async () => {
    useAppStore.setState({
      authSession: {
        token: 'otro-jwt',
        user: {
          id: '00000000-0000-4000-8000-000000000002',
          email: 'otro@example.invalid',
          nombre: 'Otro recolector',
          rol: 'recolector',
        },
      },
    });
    const unauthorized = makeEditableRecord();
    renderDialog({ initialRecord: unauthorized }, false);
    expect(screen.getByRole('alert')).toHaveTextContent(/Solo una persona administradora puede editar una ficha guardada/i);
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();

    act(() =>
      useAppStore.setState({
        authSession: {
          token: 'admin-jwt',
          user: {
            id: '00000000-0000-4000-8000-000000000003',
            email: 'admin@example.invalid',
            nombre: 'Administradora de prueba',
            rol: 'administrador',
          },
        },
      })
    );
    cleanup();
    renderDialog({ initialRecord: unauthorized }, false);
    expect(screen.queryByText(/Solo una persona administradora puede editar una ficha guardada/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled());
  });

  it('conserva la foto anterior si falla el reemplazo y bloquea borrar la última foto en ficha editada', async () => {
    const user = userEvent.setup({ delay: null });
    const initialRecord = makeEditableRecord();
    renderDialog({ initialRecord });

    expect(await screen.findByText('1 de 5')).toBeInTheDocument();
    // Administrators can see the stable code in the editor.
    expect(screen.getByText('INV-0007')).toBeVisible();
    expect(screen.queryByText('SEC-CUL-007')).not.toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Cierre y trazabilidad')).getByText('Sincronizado')
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Ruta \/ subruta/)).toBeDisabled();

    // Last photo delete button is disabled on finalized/edit record
    expect(screen.getByRole('button', { name: 'Eliminar fotografía 1' })).toBeDisabled();

    // Failed replacement preserves existing photo intact
    vi.mocked(processEstablishmentPhoto).mockRejectedValueOnce(new Error('Archivo de imagen dañado'));
    const badFile = new File([new Uint8Array([0])], 'rota.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Seleccionar reemplazo para fotografía 1'), badFile);

    expect(await screen.findByText('Archivo de imagen dañado')).toBeInTheDocument();
    expect(screen.getByText('1 de 5')).toBeInTheDocument();
    expect(screen.getByAltText('Vista previa de fotografía 1')).toBeInTheDocument();
  });

  it.each([false, true])('conserva textos legados que no se sustituyeron (editar servicios: %s)', async (replaceServices) => {
    const user = userEvent.setup({ delay: null });
    const initialRecord = {
      ...makeEditableRecord(),
      servicios: 'Transporte comunitario previa llamada',
      accesibilidad: 'Rampa portátil en la entrada',
    };
    const { onUpdateRecord } = renderDialog({ initialRecord });
    const name = screen.getByRole('textbox', { name: 'Nombre' });
    await user.clear(name);
    await user.type(name, 'Nombre corregido');
    if (replaceServices) await user.click(screen.getByLabelText('Alimentación · Aplica'));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onUpdateRecord).toHaveBeenCalledOnce());
    const submitted = onUpdateRecord.mock.calls[0]?.[0];
    expect(submitted).toMatchObject({
      nombre: 'Nombre corregido',
      accesibilidad: initialRecord.accesibilidad,
      accesibilidad_detalle: undefined,
    });
    if (replaceServices) {
      expect(submitted?.servicios).toContain('Alimentación');
      expect(submitted?.servicios_detalle).toMatchObject({ alimentacion: 'ofrece' });
    } else {
      expect(submitted?.servicios).toBe(initialRecord.servicios);
      expect(submitted?.servicios_detalle).toBeUndefined();
    }
  });

  it('edita como administradora, conserva código/ruta/autor y envía orden, reemplazo y borrado de fotos', async () => {
    const user = userEvent.setup({ delay: null });
    const firstPhotoId = '20000000-0000-4000-8000-000000000001';
    const secondPhotoId = '20000000-0000-4000-8000-000000000002';
    const firstPhoto = new Blob([new Uint8Array([1, 1, 1])], { type: 'image/jpeg' });
    const secondPhoto = new Blob([new Uint8Array([2, 2, 2])], { type: 'image/jpeg' });
    const initialRecord: InventoryEditableRecord = {
      ...makeEditableRecord(),
      fotografias: [
        {
          id: firstPhotoId,
          orden: 1,
          blob: firstPhoto,
          isNew: false,
          thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
        },
        {
          id: secondPhotoId,
          orden: 2,
          blob: secondPhoto,
          isNew: false,
          thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
        },
      ],
    };

    const { onSubmitRecord, onUpdateRecord } = renderDialog({ initialRecord });
    expect(screen.getByLabelText(/^Ruta \/ subruta/)).toBeDisabled();
    expect(await screen.findByText('2 de 5')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Subir fotografía 2' }));
    const replacement = new File([new Uint8Array([3, 3, 3])], 'reemplazo.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Seleccionar reemplazo para fotografía 1'), replacement);
    await screen.findByText('Fotografía 1 reemplazada.');
    await user.click(screen.getByRole('button', { name: 'Eliminar fotografía 2' }));
    await screen.findByText('Fotografía eliminada de esta ficha.');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(onUpdateRecord).toHaveBeenCalledTimes(1));
    const updated = onUpdateRecord.mock.calls[0]?.[0];
    expect(onSubmitRecord).not.toHaveBeenCalled();
    expect(updated?.id).toBe(initialRecord.id);
    expect(updated?.codigo).toBe(initialRecord.codigo);
    expect(updated?.sector_codigo).toBe(initialRecord.sector_codigo);
    expect(updated?.ruta).toBe('Santa Elena');
    expect(updated?.subruta).toBe('Cultura');
    expect(updated?.capturado_por_id).toBe(initialRecord.capturado_por_id);
    expect(updated?.fotografias).toHaveLength(1);
    expect(updated?.fotografias[0]?.replaces_photo_id).toBe(secondPhotoId);
    expect(updated?.fotografias_eliminadas).toEqual([firstPhotoId]);
  });

  it('muestra código preservado en edición para rol administrador y permite limpiar observaciones', async () => {
    const user = userEvent.setup({ delay: null });
    useAppStore.setState({
      authSession: {
        token: 'admin-jwt',
        user: {
          id: '00000000-0000-4000-8000-000000000003',
          email: 'admin@example.invalid',
          nombre: 'Administradora de prueba',
          rol: 'administrador',
        },
      },
    });
    const recordWithObs: InventoryEditableRecord = {
      ...makeEditableRecord(),
      codigo: 'SEC-CUL-007',
      rnt_estado: 'tiene_rnt',
      rnt: 'RNT-555',
      seguridad: 'Extintor previo',
      seguridad_detalle: { medidas_seguridad: 'Extintor previo' },
      priorizacion_observaciones: { pertinencia: 'Nota previa por limpiar' },
    };
    const { onUpdateRecord } = renderDialog({ initialRecord: recordWithObs });
    expect(screen.getByText('SEC-CUL-007')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/Estado de RNT/i), 'no_aplica');
    await user.clear(screen.getByLabelText('Medidas de seguridad: otro'));
    await user.clear(screen.getByLabelText(/Observación de Pertinencia con el eje de entretenimiento/i));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(onUpdateRecord).toHaveBeenCalledTimes(1));
    const updated = onUpdateRecord.mock.calls[0]?.[0];
    expect(updated?.rnt_estado).toBe('no_aplica');
    expect(updated?.rnt).toBeUndefined();
    expect(updated?.seguridad_detalle).toBeUndefined();
    expect(updated?.priorizacion_observaciones).toEqual({});
  });

  it('limita la captura a cinco fotografías', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();
    const photos = Array.from(
      { length: 6 },
      (_, index) =>
        new File([new Uint8Array([index + 1])], `foto-sintetica-${index + 1}.jpg`, {
          type: 'image/jpeg',
        })
    );
    await user.upload(screen.getByLabelText('Seleccionar fotografías de la galería'), photos);

    expect(await screen.findByText('5 de 5')).toBeInTheDocument();
    expect(screen.getByText(/Solo cabían 5 fotografía/)).toBeInTheDocument();
  });
});

it('ofrece la encuesta del actor al final de la ficha sin guardarla al revisar', async () => {
  const user = userEvent.setup();
  const { onSubmitRecord, onSaveDraft } = renderDialog();
  await user.click(screen.getByText('Probar encuesta', { exact: true }));
  const survey = within(screen.getByRole('region', { name: 'Encuesta del actor del punto' }));
  expect(await survey.findByLabelText('Tipo de actor')).toBeInTheDocument();
  expect(survey.getByLabelText('Tipo de documento')).toBeInTheDocument();
  expect(survey.getByLabelText('Número de documento')).toBeInTheDocument();
  expect(survey.getByLabelText('Nombre completo')).toBeInTheDocument();
  await user.click(survey.getByRole('button', { name: 'Revisar respuesta simulada' }));
  expect(onSubmitRecord).not.toHaveBeenCalled();
  expect(onSaveDraft).not.toHaveBeenCalled();
});

it('muestra el paso 10 sin permitir datos personales cuando la encuesta no está habilitada', async () => {
  const user = userEvent.setup();
  renderDialog({ actorSurveyCapture: false, actorSurveyPreview: false });
  const survey = screen.getByRole('region', { name: 'Encuesta del actor del punto' });
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '9');
  const step = screen.getByRole('button', { name: '10. Encuesta del actor' });
  await user.click(step);
  expect(step).toHaveAttribute('aria-current', 'step');
  expect(within(survey).getByText(/todavía no está habilitada/i)).toBeVisible();
  expect(within(survey).queryByLabelText(/Número de documento/i)).not.toBeInTheDocument();
  expect(within(survey).queryByTestId('signature-canvas')).not.toBeInTheDocument();
});
