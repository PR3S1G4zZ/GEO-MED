import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActorSurveyPreview } from './ActorSurveyPreview';
import { SignaturePad } from '../form/SignaturePad';

const EXPECTED_DIMENSIONS = [
  {
    name: 'Organización',
    description: 'Convocatoria, puntualidad, claridad de la información previa y atención del equipo.',
  },
  {
    name: 'Guianza y narrativa',
    description: 'Calidad del guion, conocimiento del guía, interés de los contenidos y claridad del mensaje.',
  },
  {
    name: 'Itinerario y tiempos',
    description: 'Duración de las paradas, ritmo del recorrido y orden de los puntos.',
  },
  {
    name: 'Experiencias',
    description: 'Calidad, originalidad y diferenciación de cada experiencia incluida.',
  },
  {
    name: 'Accesibilidad e inclusión',
    description: 'Facilidad de acceso, señalización, información y condiciones para personas con movilidad reducida.',
  },
  {
    name: 'Seguridad',
    description: 'Sensación de seguridad, medidas de cuidado y señalización.',
  },
  {
    name: 'Sostenibilidad',
    description: 'Cuidado del entorno, respeto por la comunidad y manejo de residuos.',
  },
  {
    name: 'Servicios',
    description: 'Transporte, refrigerios, baños y servicios complementarios.',
  },
] as const;

function drawOnCanvas(canvas: HTMLElement) {
  fireEvent.pointerDown(canvas, { clientX: 20, clientY: 40, pointerId: 1, pointerType: 'touch' });
  fireEvent.pointerMove(canvas, { clientX: 90, clientY: 80, pointerId: 1, pointerType: 'touch' });
  fireEvent.pointerUp(canvas, { clientX: 90, clientY: 80, pointerId: 1, pointerType: 'touch' });
}

function renderSurvey(props: Parameters<typeof ActorSurveyPreview>[0] = {}) {
  const result = render(<ActorSurveyPreview {...props} />);
  const details = result.container.querySelector('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  return result;
}

describe('ActorSurveyPreview (Anexo B)', () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();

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
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,iVBORw0KGgo=');
  });

  it('muestra un aviso único de demo y evita gradientes decorativos', () => {
    const { container } = renderSurvey();

    expect(screen.getByText('Las respuestas solo se revisan en pantalla y no se guardan.')).toBeVisible();
    expect(screen.getByText(/persona que atendió al recolector/i)).toBeVisible();
    expect(screen.queryByText(/Ingresa únicamente datos ficticios/i)).not.toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/bg-gradient-/);
  });

  it('ofrece los campos de contexto oficiales del piloto sin forzar representante vs participante', () => {
    renderSurvey();

    expect(screen.queryByLabelText('Recorrido piloto')).not.toBeInTheDocument();

    const actorSelect = screen.getByLabelText(/Tipo de actor/i) as HTMLSelectElement;
    const actorOptions = Array.from(actorSelect.options)
      .filter((opt) => opt.value !== '')
      .map((opt) => opt.textContent?.trim());
    expect(actorOptions).toEqual([
      'Operador',
      'Prestador',
      'Institución',
      'Administrador de escenario deportivo',
      'Asociación',
      'Familia silletera',
      'Organización social',
      'Guía',
      'Medio',
      'Comunidad',
      'Otro',
    ]);

    const document = screen.getByLabelText('Tipo de documento');
    expect(within(document).getByRole('option', { name: 'Cédula de ciudadanía' })).toHaveValue('CC');
    const procedencia = screen.getByLabelText('Número de documento');
    expect(procedencia).not.toHaveAttribute('placeholder');

    expect(screen.getByLabelText(/Nombre completo/i)).toBeInTheDocument();
    expect(screen.queryByText(/representante de grupo/i)).not.toBeInTheDocument();
  });

  it('pide el documento solo con números y no muestra un número predefinido', async () => {
    const user = userEvent.setup();
    renderSurvey({ capture: true });
    const number = screen.getByLabelText('Número de documento');
    expect(number).toHaveValue('');
    expect(number).toHaveAccessibleDescription('Escribe solo números, sin puntos, guiones ni espacios.');

    await user.type(number, 'AB-12.3 4');
    expect(number).toHaveValue('1234');
    await user.clear(number);
    await user.type(number, '12');
    await user.click(screen.getByRole('button', { name: 'Terminar encuesta' }));
    expect(number).toBeInvalid();
    expect(number).toHaveAccessibleDescription(/solo dígitos \(entre 3 y 12\)/);
  });

  it('muestra las ocho dimensiones reales del Anexo B y las tres preguntas abiertas', () => {
    renderSurvey();

    for (const dim of EXPECTED_DIMENSIONS) {
      expect(screen.getByRole('heading', { name: dim.name })).toBeVisible();
      expect(screen.getByText(dim.description)).toBeVisible();
      expect(screen.getByRole('radiogroup', { name: new RegExp(dim.name, 'i') })).toBeInTheDocument();
    }

    expect(screen.getByLabelText('¿Qué fue lo mejor del recorrido?')).toBeInTheDocument();
    expect(screen.getByLabelText('¿Qué mejoraría?')).toBeInTheDocument();
    expect(screen.getByLabelText('Sugerencias')).toBeInTheDocument();
  });

  it('no muestra referencias al anexo en los títulos ni en las instrucciones de la encuesta', () => {
    renderSurvey({ capture: true });
    expect(screen.getByRole('heading', { name: /^Ocho dimensiones de evaluación$/ })).toBeVisible();
    expect(screen.queryByText(/Anexo B/i)).not.toBeInTheDocument();
  });

  it('conserva las preguntas abiertas sin el rótulo Anexo B ni ejemplos ficticios dentro de los campos', () => {
    renderSurvey({ capture: true });
    expect(screen.getByRole('heading', { name: /^Preguntas abiertas$/ })).toBeVisible();
    expect(screen.queryByText(/campos opcionales para texto ficticio/i)).not.toBeInTheDocument();
    for (const label of ['¿Qué fue lo mejor del recorrido?', '¿Qué mejoraría?', 'Sugerencias']) {
      expect(screen.getByLabelText(label)).not.toHaveAttribute('placeholder');
    }
  });

  it('mantiene separado el promedio de las ocho dimensiones frente a valoración global y recomendación', async () => {
    const user = userEvent.setup();
    renderSurvey();

    for (const dim of EXPECTED_DIMENSIONS) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 3 de 5` }));
    }

    expect(screen.getByTestId('pilot-average')).toHaveTextContent('3,00 / 5');
    expect(screen.getByText(/menor que 4,0/i)).toBeVisible();

    await user.click(screen.getByRole('radio', { name: 'Valoración global del recorrido: 5 de 5' }));
    await user.click(screen.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 5 de 5' }));

    // Global valuation and recommendation must NOT alter the 8-dimension average
    expect(screen.getByTestId('pilot-average')).toHaveTextContent('3,00 / 5');

    // Boundary: 7 dimensions at 4 and 1 at 3 => 31/8 = 3,875 -> 3,88 < 4,0
    for (const dim of EXPECTED_DIMENSIONS.slice(0, 7)) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 4 de 5` }));
    }
    expect(screen.getByTestId('pilot-average')).toHaveTextContent('3,88 / 5');
    expect(screen.getByText(/menor que 4,0/i)).toBeVisible();

    // All 8 at 4 => 4,00 / 5 does not trigger < 4,0 alert
    const lastDimension = EXPECTED_DIMENSIONS[7]!;
    await user.click(screen.getByRole('radio', { name: `${lastDimension.name}: 4 de 5` }));
    expect(screen.getByTestId('pilot-average')).toHaveTextContent('4,00 / 5');
    expect(screen.getByText(/no activa alerta de ajuste/i)).toBeVisible();
  });

  it('exige las dos autorizaciones antes de la firma, firma interactiva, contexto, 8 dimensiones, valoración global y recomendación con errores inline', async () => {
    const user = userEvent.setup();
    renderSurvey();

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de uso de imagen/i,
    });
    expect(dataAuthCheckbox).not.toBeChecked();
    expect(imageAuthCheckbox).not.toBeChecked();

    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    expect(screen.getByText(/Firma bloqueada/i)).toBeVisible();
    expect(screen.getByText(/Texto de autorización/i)).toBeVisible();

    // Clicking review while empty must show inline validation errors (button is NOT disabled)
    const reviewButton = screen.getByRole('button', { name: 'Revisar respuesta' });
    await user.click(reviewButton);

    expect(screen.getByText(/Selecciona un tipo de actor/i)).toBeVisible();
    expect(screen.getByText(/Ingresa el número de documento/i)).toBeVisible();
    expect(screen.getByText(/Ingresa el nombre completo/i)).toBeVisible();
    expect(screen.getByText(/Selecciona la valoración global/i)).toBeVisible();
    expect(screen.getByText(/Selecciona la probabilidad de recomendar/i)).toBeVisible();
    expect(screen.getByText(/Marca la autorización de tratamiento de datos/i)).toBeVisible();
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    for (const dim of EXPECTED_DIMENSIONS) {
      const group = screen.getByRole('radiogroup', { name: new RegExp(dim.name, 'i') }).closest('fieldset');
      expect(group).not.toBeNull();
      expect(within(group!).getByRole('alert')).toBeVisible();
    }

    // Fill required fields
    await user.selectOptions(screen.getByLabelText(/Tipo de actor/i), 'Operador');
    await user.selectOptions(screen.getByLabelText('Tipo de documento'), 'CC');
    await user.type(screen.getByLabelText(/Número de documento/i), '1020304050');
    await user.type(screen.getByLabelText(/Nombre completo/i), 'Nombre QA');

    for (const dim of EXPECTED_DIMENSIONS) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 3 de 5` }));
    }
    await user.click(screen.getByRole('radio', { name: 'Valoración global del recorrido: 4 de 5' }));
    await user.click(screen.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 5 de 5' }));
    await user.click(dataAuthCheckbox);
    expect(imageAuthCheckbox).not.toBeChecked();
    // The signature stays locked until both authorizations are accepted.
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    expect(screen.getByText(/Marca la autorización de uso de imagen/i)).toBeVisible();
    await user.click(imageAuthCheckbox);

    // Draw signature, then test Borrar firma clears it and triggers validation again
    const canvas = screen.getByTestId('signature-canvas');
    drawOnCanvas(canvas);
    await user.click(screen.getByRole('button', { name: 'Borrar firma' }));
    await user.click(reviewButton);
    expect(screen.getByText(/Dibuja la firma antes de revisar/i)).toBeVisible();

    // Redraw signature and review successfully
    drawOnCanvas(canvas);
    await user.click(reviewButton);

    const status = screen.getByRole('status', { name: 'Resultado de la encuesta' });
    expect(status).toHaveTextContent(/3,00 \/ 5/);
    expect(status).toHaveTextContent(/Valoración global: 4 \/ 5/i);
    expect(status).toHaveTextContent(/Recomendación: 5 \/ 5/i);
    expect(status).toHaveTextContent(/no guardado ni enviado/i);
  });

  it('restablece toda la demo y garantiza cero peticiones HTTP y cero escrituras en localStorage o IndexedDB', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const localSetSpy = vi.spyOn(Storage.prototype, 'setItem');
    const idbOpenSpy = vi.spyOn(window.indexedDB, 'open');

    renderSurvey();

    await user.selectOptions(screen.getByLabelText(/Tipo de actor/i), 'Comunidad');
    await user.selectOptions(screen.getByLabelText('Tipo de documento'), 'CC');
    await user.type(screen.getByLabelText(/Número de documento/i), '1020304051');
    await user.type(screen.getByLabelText(/Nombre completo/i), 'Alias Demo');
    for (const dim of EXPECTED_DIMENSIONS) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 5 de 5` }));
    }
    await user.click(screen.getByRole('radio', { name: 'Valoración global del recorrido: 5 de 5' }));
    await user.click(screen.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 4 de 5' }));
    await user.type(screen.getByLabelText('¿Qué fue lo mejor del recorrido?'), 'Guianza clara');
    await user.type(screen.getByLabelText('¿Qué mejoraría?'), 'Más sombra');
    await user.type(screen.getByLabelText('Sugerencias'), 'Hidratación ficticia');

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de uso de imagen/i,
    });
    await user.click(dataAuthCheckbox);
    await user.click(imageAuthCheckbox);
    drawOnCanvas(screen.getByTestId('signature-canvas'));

    await user.click(screen.getByRole('button', { name: 'Revisar respuesta' }));
    expect(screen.getByRole('status', { name: 'Resultado de la encuesta' })).toHaveTextContent(/5,00 \/ 5/);

    await user.click(screen.getByRole('button', { name: 'Restablecer' }));

    expect(screen.getByLabelText(/Tipo de actor/i)).toHaveValue('');
    expect(screen.getByLabelText(/Número de documento/i)).toHaveValue('');
    expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue('');
    expect(screen.getByLabelText('¿Qué fue lo mejor del recorrido?')).toHaveValue('');
    expect(screen.getByLabelText('¿Qué mejoraría?')).toHaveValue('');
    expect(screen.getByLabelText('Sugerencias')).toHaveValue('');
    expect(dataAuthCheckbox).not.toBeChecked();
    expect(imageAuthCheckbox).not.toBeChecked();
    expect(screen.getByLabelText('Tipo de documento')).toHaveValue('');
    expect(screen.getByTestId('pilot-average')).toHaveTextContent('—');
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Resultado de la encuesta' })).not.toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localSetSpy).not.toHaveBeenCalled();
    expect(idbOpenSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });

  it('desbloquea la firma solo con las dos autorizaciones y borra el trazo al retirar una', async () => {
    const user = userEvent.setup();
    renderSurvey({ capture: true });
    const auth = screen.getByRole('checkbox', { name: /tratamiento de datos/i });
    const image = screen.getByRole('checkbox', { name: /uso de imagen/i });
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    await user.click(auth);
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    await user.click(image);
    drawOnCanvas(screen.getByTestId('signature-canvas'));
    expect(screen.getByText('Trazo capturado')).toBeVisible();
    await user.click(auth);
    expect(screen.queryByTestId('signature-canvas')).not.toBeInTheDocument();
    await user.click(auth);
    expect(screen.getByTestId('signature-canvas')).toBeVisible();
    expect(screen.queryByText('Trazo capturado')).not.toBeInTheDocument();
  });

  it('conserva compatibilidad total en SignaturePad sin props opcionales', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);

    expect(screen.getByLabelText('Área de firma manuscrita electrónica')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpiar firma' })).toBeInTheDocument();
    expect(screen.getByText(
        'Evidencia gráfica manuscrita asociada al consentimiento (no constituye por sí sola firma digital certificada).'
      )
    ).toBeInTheDocument();
  });

  it('permite operar escalas y casillas independientes por teclado', async () => {
    const user = userEvent.setup();
    renderSurvey();

    const firstRadio = screen.getByRole('radio', { name: 'Organización: 1 de 5' });
    firstRadio.focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Organización: 3 de 5' })).toBeChecked();

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de uso de imagen/i,
    });

    imageAuthCheckbox.focus();
    await user.keyboard(' ');
    expect(imageAuthCheckbox).toBeChecked();
    expect(dataAuthCheckbox).not.toBeChecked();

    dataAuthCheckbox.focus();
    await user.keyboard(' ');
    expect(dataAuthCheckbox).toBeChecked();
    expect(imageAuthCheckbox).toBeChecked();
  });
});
