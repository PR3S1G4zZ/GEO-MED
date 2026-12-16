import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  CharacterizationFormDialog,
  type CharacterizationSubmission,
} from './CharacterizationFormDialog';
import { CURRENT_CONSENT_TERMS, sha256Hex } from '../../data/consentTerms';
import { characterizationSchema } from '../../schemas/characterizationSchema';
import { localDb } from '../../db/localDb';

describe('Validaciones de Caracterización (F3)', () => {
  beforeEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    await localDb.establishments.clear();
    await localDb.fileBlobs.clear();
    await localDb.syncQueue.clear();
    // Mock canvas 2d context for SignaturePad in jsdom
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

  it('rechaza esquema sin consentimiento, sin firma, sin coordenadas o con barrio ajeno a la comuna', () => {
    const baseValid = {
      nombre: 'Panadería El Mirador',
      responsable: 'Laura Restrepo',
      comuna_codigo: '14',
      barrio_codigo: '1418',
      derechos_aceptados: true as const,
      has_foto: true as const,
      has_firma: true as const,
      coordinates: { latitud: 6.2088, longitud: -75.5681, precision_gps: 10 },
    };

    expect(characterizationSchema.safeParse(baseValid).success).toBe(true);
    expect(
      characterizationSchema.safeParse({ ...baseValid, derechos_aceptados: false }).success
    ).toBe(false);
    expect(
      characterizationSchema.safeParse({ ...baseValid, has_firma: false }).success
    ).toBe(false);
    expect(
      characterizationSchema.safeParse({ ...baseValid, coordinates: null }).success
    ).toBe(false);
    expect(
      characterizationSchema.safeParse({
        ...baseValid,
        coordinates: { latitud: 0, longitud: 0, precision_gps: 10 },
      }).success
    ).toBe(false);
    expect(
      characterizationSchema.safeParse({ ...baseValid, barrio_codigo: '1019' }).success
    ).toBe(false);

    // Santa Elena (90): barrio_codigo null es válido; barrio inventado rechazado
    expect(
      characterizationSchema.safeParse({
        ...baseValid,
        comuna_codigo: '90',
        barrio_codigo: null,
      }).success
    ).toBe(true);
    expect(
      characterizationSchema.safeParse({
        ...baseValid,
        comuna_codigo: '90',
        barrio_codigo: '9006',
      }).success
    ).toBe(false);
  });

  it('muestra error accionable cuando el permiso GPS es denegado', async () => {
    const mockGeo = {
      getCurrentPosition: vi.fn((_ok, err) => {
        err({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 });
      }),
    };
    Object.defineProperty(navigator, 'geolocation', {
      value: mockGeo,
      configurable: true,
    });

    const user = userEvent.setup();
    render(
      <CharacterizationFormDialog
        open
        isOnline
        onOpenChange={() => {}}
        onSubmitRecord={async () => {}}
      />
    );

    await user.click(screen.getByRole('button', { name: /Capturar ubicación GPS/i }));
    expect(await screen.findByText(/Acceso a ubicación denegado/i)).toBeInTheDocument();
  });

  it('oculta el código sin asignar en línea y deja consultar la autorización completa', async () => {
    const user = userEvent.setup();
    render(
      <CharacterizationFormDialog
        open
        isOnline
        onOpenChange={() => {}}
        onSubmitRecord={async () => {}}
      />
    );

    expect(screen.queryAllByText(/Asignación automática|Código automático del formulario/i)).toHaveLength(0);
    expect(screen.queryByText(CURRENT_CONSENT_TERMS.version)).not.toBeInTheDocument();
    expect(screen.getByText('Texto provisional, pendiente de aprobación.')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Leer autorización completa' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(CURRENT_CONSENT_TERMS.text)).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(CURRENT_CONSENT_TERMS.text)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ocultar autorización completa' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(CURRENT_CONSENT_TERMS.text)).not.toBeInTheDocument();
  });

  it('permite diligenciar los 8 campos en Santa Elena y captura coordenadas válidas al enviar', async () => {
    const mockGeo = {
      getCurrentPosition: vi.fn((ok) => {
        ok({
          coords: { latitude: 6.2089, longitude: -75.4995, accuracy: 9.5 },
          timestamp: 1765560000000,
        });
      }),
    };
    Object.defineProperty(navigator, 'geolocation', {
      value: mockGeo,
      configurable: true,
    });

    const onSubmitRecord = vi.fn<
      (record: CharacterizationSubmission) => Promise<void>
    >(async () => {});
    const user = userEvent.setup();

    render(
      <CharacterizationFormDialog
        open
        isOnline={false}
        onOpenChange={() => {}}
        onSubmitRecord={onSubmitRecord}
      />
    );

    expect(screen.getByText(/Código pendiente de sincronización/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Nombre del establecimiento/i), 'Tienda Flores Santa Elena');
    await user.type(screen.getByLabelText(/Persona responsable/i), 'Carlos Gómez');

    // Upload gallery image
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'fachada.jpg', {
      type: 'image/jpeg',
    });
    const fileInput = screen.getByTestId('photo-gallery-input') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Select Corregimiento 90 (Santa Elena)
    await user.click(screen.getByRole('combobox', { name: /Seleccionar comuna o corregimiento/i }));
    await user.click(
      await screen.findByRole('option', { name: /90 · Corregimiento de Santa Elena/i })
    );
    expect(
      await screen.findByText(/no tiene barrios urbanos oficiales en el catálogo base/i)
    ).toBeInTheDocument();

    // Capture GPS
    await user.click(screen.getByRole('button', { name: /Capturar ubicación GPS/i }));
    expect(await screen.findByText('6.208900°')).toBeInTheDocument();
    expect(screen.getByText('-75.499500°')).toBeInTheDocument();

    // Accept copyright consent
    await user.click(screen.getByRole('checkbox'));

    // Draw signature
    const canvas = screen.getByTestId('signature-canvas');
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 40, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 90, clientY: 80, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 90, clientY: 80, pointerId: 1 });

    await user.click(screen.getByRole('button', { name: 'Vista previa' }));
    expect(screen.getByRole('img', { name: 'Vista previa de firma manuscrita' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar trazo' }));
    expect(screen.getByTestId('signature-canvas')).toBe(canvas);

    // Submit
    await user.click(screen.getByRole('button', { name: /Guardar registro/i }));

    await waitFor(() => {
      expect(onSubmitRecord).toHaveBeenCalledTimes(1);
    });
    const submitted = onSubmitRecord.mock.calls[0]?.[0];
    expect(submitted).toBeDefined();
    expect(submitted?.nombre).toBe('Tienda Flores Santa Elena');
    expect(submitted?.comuna_codigo).toBe('90');
    expect(submitted?.barrio_codigo).toBeNull();
    expect(submitted?.consentimiento.aceptado).toBe(true);
    expect(submitted?.consentimiento.version_terminos).toBe(CURRENT_CONSENT_TERMS.version);
    expect(submitted?.consentimiento.hash_contenido).toBe(await sha256Hex(CURRENT_CONSENT_TERMS.text));
    expect(submitted?.latitud).toBe(6.2089);
    expect(submitted?.longitud).toBe(-75.4995);
  });

  it('precarga un borrador heredado al recibir initialDraftId y conserva su ID al guardar borrador', async () => {
    const legacyDraftId = '90000000-0000-4000-8000-000000000001';
    await localDb.establishments.put({
      id: legacyDraftId,
      codigo: 'BORR',
      nombre: 'Café Heredado Borrador',
      responsable: 'Ana Pérez',
      comuna_codigo: '14',
      comuna_nombre: 'El Poblado',
      barrio_codigo: '1418',
      barrio_nombre: 'El Poblado',
      latitud: 6.21,
      longitud: -75.57,
      precision_gps: 12,
      fecha_captura: '2026-12-15T10:00:00.000Z',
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

    const onSaveDraft = vi.fn<(draft: Partial<CharacterizationSubmission> & { id: string; nombre: string }) => Promise<void>>(async () => {});
    const user = userEvent.setup();
    render(
      <CharacterizationFormDialog
        open
        isOnline={false}
        initialDraftId={legacyDraftId}
        onOpenChange={() => {}}
        onSubmitRecord={async () => {}}
        onSaveDraft={onSaveDraft}
      />
    );

    expect(await screen.findByDisplayValue('Café Heredado Borrador')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Ana Pérez')).toBeInTheDocument();
    expect(await screen.findByText('6.210000°')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    expect(onSaveDraft.mock.calls[0]?.[0]?.id).toBe(legacyDraftId);
  });
});
