import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InventoryFormDialog, type InventoryEditableRecord, type InventoryFormDialogProps } from './InventoryFormDialog';
import { useAppStore } from '../../store/useAppStore';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';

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

function renderDialog(props: Partial<InventoryFormDialogProps> = {}) {
  const onOpenChange = vi.fn();
  const onSubmitRecord = vi.fn<InventoryFormDialogProps['onSubmitRecord']>(async () => {});
  const onSaveDraft = vi.fn<NonNullable<InventoryFormDialogProps['onSaveDraft']>>(async () => {});
  const onUpdateRecord = vi.fn<NonNullable<InventoryFormDialogProps['onUpdateRecord']>>(async () => {});
  render(
    <InventoryFormDialog
      open
      isOnline={false}
      onOpenChange={onOpenChange}
      onSubmitRecord={onSubmitRecord}
      onSaveDraft={onSaveDraft}
      onUpdateRecord={onUpdateRecord}
      {...props}
    />
  );
  return { onOpenChange, onSubmitRecord, onSaveDraft, onUpdateRecord };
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
    ruta: 'Ruta sintética A',
    subruta: 'Subruta sintética A1',
    descripcion: 'Descripción de prueba',
    categoria: 'Cultural',
    direccion: 'Referencia de acceso de prueba',
    barrio_vereda_texto: null,
    contacto_privado: 'Contacto de prueba',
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
    version_formula: 'v1',
    capturado_por_id: ownerId,
    capturado_por_nombre: 'Autora original de prueba',
    fotografias: [{
      id: '20000000-0000-4000-8000-000000000001',
      orden: 1,
      blob: new Blob([new Uint8Array([1, 1, 1])], { type: 'image/jpeg' }),
      isNew: false,
      thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
    }],
    fotografias_eliminadas: [],
    editor: { id: testAuthor.id, nombre: testAuthor.nombre, rol: 'recolector' },
  };
}

function mockGpsSuccess() {
  let deliverReading: (() => void) | null = null;
  const getCurrentPosition = vi.fn((success: PositionCallback) => {
    deliverReading = () => {
      success({
        coords: {
          latitude: 6.234567,
          longitude: -75.56789,
          accuracy: 9.25,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: 1_765_560_000_000,
      } as GeolocationPosition);
    };
  });
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
  return async () => {
    await act(async () => { deliverReading?.(); });
  };
}

let deliverGpsReading: (() => Promise<void>) | null = null;

async function completeRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/^Sector/), 'SEC-CUL');
  await user.type(screen.getByLabelText(/^Tipo/), 'Escenario comunitario');
  await user.type(screen.getByLabelText(/^Nombre/), 'Casa cultural de prueba');
  await user.selectOptions(screen.getByLabelText(/^Comuna o corregimiento/), '90');
  await user.type(screen.getByLabelText(/Pertinencia, de 0 a 5/), '0');
  await user.type(screen.getByLabelText(/Accesibilidad, de 0 a 5/), '1,5');
  await user.type(screen.getByLabelText(/Sostenibilidad, de 0 a 5/), '2.5');
  await user.type(screen.getByLabelText(/Calidad y seguridad, de 0 a 5/), '3');
  await user.type(screen.getByLabelText(/Logística, de 0 a 5/), '4');
  await user.type(screen.getByLabelText(/Articulación, de 0 a 5/), '5');
  await user.type(screen.getByLabelText(/Promoción, de 0 a 5/), '0');
  await user.type(screen.getByLabelText('Dirección o referencia de acceso'), 'Referencia de acceso sintética para prueba');
  const image = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'fachada.jpg', { type: 'image/jpeg' });
  await user.upload(screen.getByLabelText('Seleccionar fotografías de la galería'), image);
  await screen.findByText('1 de 5');
  await user.click(screen.getByRole('button', { name: 'Leer ubicación GPS' }));
  await deliverGpsReading?.();
  return image;
}

describe('InventoryFormDialog', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.setState({
      authSession: {
        token: 'test-jwt',
        user: testAuthor,
      },
    });
    deliverGpsReading = mockGpsSuccess();
  });

  it('captura ficha sin pedir código, firma ni consentimiento, y conserva GPS real, puntuaciones y portada', async () => {
    const user = userEvent.setup();
    const { onSubmitRecord, onOpenChange } = renderDialog();
    const image = await completeRequiredFields(user);

    expect(await screen.findByText('6.234567°')).toBeInTheDocument();
    expect(screen.getByText(/no asignamos veredas ficticias/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Código/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Firma|consentimiento/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/firma manuscrita/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar ficha de inventario' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));

    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted).toBeDefined();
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
    expect(submitted?.fotografias[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(submitted).not.toHaveProperty('firmaBlob');
    expect(submitted).not.toHaveProperty('consentimiento');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  }, 60_000);

  it('usa la clasificación ponderada de forma viva con cero explícito y entradas decimales con coma', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Pertinencia, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Accesibilidad, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Sostenibilidad, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Calidad y seguridad, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Logística, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Articulación, de 0 a 5/), '0');
    await user.type(screen.getByLabelText(/Promoción, de 0 a 5/), '0');
    const liveResult = screen.getByText('Solo inventario').closest('[aria-live="polite"]');
    expect(liveResult).toHaveTextContent(/0\s*\/\s*100/);

    await user.clear(screen.getByLabelText(/Pertinencia, de 0 a 5/));
    await user.type(screen.getByLabelText(/Pertinencia, de 0 a 5/), '3,5');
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
    expect(updatedLiveResult?.textContent).toContain(expected.puntaje_total.toLocaleString('es-CO', { maximumFractionDigits: 12 }));
  }, 10_000);

  it('rechaza puntuaciones superiores a cinco antes de guardar', async () => {
    const user = userEvent.setup();
    const { onSubmitRecord } = renderDialog();
    await completeRequiredFields(user);
    const accessibility = screen.getByLabelText(/Accesibilidad, de 0 a 5/);
    await user.clear(accessibility);
    await user.type(accessibility, '5,1');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha de inventario' }));

    expect(await screen.findByText(/Accesibilidad: ingresa un número entre 0 y 5/)).toBeInTheDocument();
    expect(onSubmitRecord).not.toHaveBeenCalled();
  }, 15_000);

  it('no guarda coordenadas si el navegador niega el GPS', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: vi.fn((_success, error) => error({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 })) },
      configurable: true,
    });
    const user = userEvent.setup();
    const { onSubmitRecord } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Leer ubicación GPS' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/permiso de ubicación fue denegado/i);
    expect(screen.queryByText(/Latitud WGS84/)).not.toBeInTheDocument();
    expect(onSubmitRecord).not.toHaveBeenCalled();
  });

  it('guarda un borrador parcial offline con la misma identidad de sesión y sin GPS inventado', async () => {
    const user = userEvent.setup();
    const { onSaveDraft } = renderDialog();
    await user.type(screen.getByLabelText(/^Nombre/), 'Borrador de prueba');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    const draft = onSaveDraft.mock.calls[0]?.[0];
    expect(draft?.nombre).toBe('Borrador de prueba');
    expect(draft?.capturado_por_id).toBe(testAuthor.id);
    expect(draft?.capturado_por_nombre).toBe(testAuthor.nombre);
    expect(draft?.gps).toBeUndefined();
    expect(draft?.fotografias).toEqual([]);
    expect(draft?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('retoma un borrador conservando su ID y persona capturadora', async () => {
    const user = userEvent.setup();
    const draftId = '10000000-0000-4000-8000-000000000001';
    const { onSaveDraft } = renderDialog({
      initialDraft: {
        id: draftId,
        nombre: 'Borrador retomado',
        tipo: 'Escenario',
        comuna_codigo: '90',
        sector_codigo: 'SEC-CUL',
        capturado_por_id: testAuthor.id,
        capturado_por_nombre: testAuthor.nombre,
        fotografias: [],
      },
    });

    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Borrador retomado');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    expect(onSaveDraft.mock.calls[0]?.[0].id).toBe(draftId);
    expect(onSaveDraft.mock.calls[0]?.[0].capturado_por_id).toBe(testAuthor.id);
  });

  it('bloquea el guardado sin sesión institucional', () => {
    useAppStore.setState({ authSession: null });
    renderDialog();
    expect(screen.getByRole('alert')).toHaveTextContent(/Inicia sesión institucional/i);
    expect(screen.getByRole('button', { name: 'Guardar ficha de inventario' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
  });

  it('bloquea a otro recolector y permite la edición a una sesión administradora', async () => {
    useAppStore.setState({ authSession: {
      token: 'otro-jwt',
      user: { id: '00000000-0000-4000-8000-000000000002', email: 'otro@example.invalid', nombre: 'Otro recolector', rol: 'recolector' },
    } });
    const unauthorized = makeEditableRecord();
    renderDialog({ initialRecord: unauthorized });
    expect(screen.getByRole('alert')).toHaveTextContent(/Solo la persona que creó esta ficha/i);
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();

    act(() => useAppStore.setState({ authSession: {
      token: 'admin-jwt',
      user: { id: '00000000-0000-4000-8000-000000000003', email: 'admin@example.invalid', nombre: 'Administradora de prueba', rol: 'administrador' },
    } }));
    cleanup();
    renderDialog({ initialRecord: unauthorized });
    expect(screen.queryByText(/Solo la persona que creó esta ficha/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled());
  });

  it('edita como propietario, conserva código/sector/autor y envía el orden, reemplazo y borrado de fotos', async () => {
    const user = userEvent.setup();
    const firstPhotoId = '20000000-0000-4000-8000-000000000001';
    const secondPhotoId = '20000000-0000-4000-8000-000000000002';
    const firstPhoto = new Blob([new Uint8Array([1, 1, 1])], { type: 'image/jpeg' });
    const secondPhoto = new Blob([new Uint8Array([2, 2, 2])], { type: 'image/jpeg' });
    const initialRecord: InventoryEditableRecord = {
      id: '30000000-0000-4000-8000-000000000001',
      codigo: 'INV-0007',
      sector_codigo: 'SEC-CUL',
      tipo: 'Escenario',
      nombre: 'Casa cultural de prueba',
      comuna_codigo: '90',
      comuna_nombre: 'Corregimiento de Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      ruta: 'Ruta sintética A',
      subruta: 'Subruta sintética A1',
      descripcion: 'Descripción de prueba',
      categoria: 'Cultural',
      direccion: 'Referencia de acceso de prueba',
      barrio_vereda_texto: null,
      contacto_privado: 'Contacto de prueba',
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
      version_formula: 'v1',
      capturado_por_id: testAuthor.id,
      capturado_por_nombre: 'Autora original de prueba',
      fotografias: [
        { id: firstPhotoId, orden: 1, blob: firstPhoto, isNew: false, thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==' },
        { id: secondPhotoId, orden: 2, blob: secondPhoto, isNew: false, thumbnailDataUrl: 'data:image/jpeg;base64,ZmFrZQ==' },
      ],
      fotografias_eliminadas: [],
      editor: { id: testAuthor.id, nombre: testAuthor.nombre, rol: 'recolector' },
    };
    const { onSubmitRecord, onUpdateRecord } = renderDialog({ initialRecord });
    expect(screen.getByLabelText(/^Sector/)).toBeDisabled();
    expect(screen.getByLabelText('Ruta')).toBeDisabled();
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
    expect(updated?.capturado_por_id).toBe(initialRecord.capturado_por_id);
    expect(updated?.capturado_por_nombre).toBe(initialRecord.capturado_por_nombre);
    expect(updated?.editor.id).toBe(testAuthor.id);
    expect(updated?.fotografias).toHaveLength(1);
    expect(updated?.fotografias[0]?.orden).toBe(1);
    expect(updated?.fotografias[0]?.replaces_photo_id).toBe(secondPhotoId);
    expect(updated?.fotografias_eliminadas).toEqual([firstPhotoId]);
  });

  it('limita la captura a cinco fotografías', async () => {
    const user = userEvent.setup();
    renderDialog();
    const photos = Array.from({ length: 6 }, (_, index) => new File(
      [new Uint8Array([index + 1])],
      `foto-sintetica-${index + 1}.jpg`,
      { type: 'image/jpeg' },
    ));
    await user.upload(screen.getByLabelText('Seleccionar fotografías de la galería'), photos);

    expect(await screen.findByText('5 de 5')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Solo cabían 5 fotografía/);
  });

  it('reordena, reemplaza y elimina fotos antes de guardar, conservando la portada elegida', async () => {
    const user = userEvent.setup();
    const { onSubmitRecord } = renderDialog();
    const firstImage = await completeRequiredFields(user);
    const secondImage = new File([new Uint8Array([2, 2, 2])], 'segunda.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Seleccionar fotografías de la galería'), secondImage);
    expect(await screen.findByText('2 de 5')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bajar fotografía 1' }));
    const replacement = new File([new Uint8Array([3, 3, 3])], 'portada.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Seleccionar reemplazo para fotografía 1'), replacement);
    expect(await screen.findByText('Fotografía 1 reemplazada.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eliminar fotografía 2' }));
    expect(await screen.findByText('Fotografía eliminada de esta ficha.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar ficha de inventario' }));
    await waitFor(() => expect(onSubmitRecord).toHaveBeenCalledTimes(1));
    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted?.fotografias).toHaveLength(1);
    expect(submitted?.fotografias[0]?.orden).toBe(1);
    expect(submitted?.fotografias[0]?.blob).toBe(replacement);
    expect(submitted?.fotografias[0]?.blob).not.toBe(firstImage);
  }, 15_000);
});
