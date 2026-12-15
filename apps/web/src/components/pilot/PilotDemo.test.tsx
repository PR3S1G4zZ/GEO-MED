import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PilotDemo } from './PilotDemo';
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

describe('PilotDemo (Anexo B · Demo)', () => {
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

  it('muestra la etiqueta Demo visible, aclara que no bloquea A+C y evita gradientes decorativos', () => {
    const { container } = render(<PilotDemo onClose={() => {}} />);

    expect(screen.getByText('Demo: usa solo datos y firmas ficticios')).toBeVisible();
    expect(screen.getAllByText(/no aplica a cada punto del inventario/i)[0]).toBeVisible();
    expect(screen.getAllByText(/no bloquea/i)[0]).toBeVisible();
    expect(screen.getByText(/nunca guarda, sube ni transmite/i)).toBeVisible();
    expect(container.innerHTML).not.toMatch(/bg-gradient-/);
  });

  it('ofrece los campos de contexto oficiales del piloto sin forzar representante vs participante', () => {
    render(<PilotDemo onClose={() => {}} />);

    const routeSelect = screen.getByLabelText(/Recorrido piloto/i) as HTMLSelectElement;
    const routeOptions = Array.from(routeSelect.options)
      .filter((opt) => opt.value !== '')
      .map((opt) => opt.textContent?.trim());
    expect(routeOptions).toEqual([
      'Ruta Deporte',
      'Santa Elena · Cultura',
      'Santa Elena · Social',
      'Santa Elena · Deporte',
    ]);

    const actorSelect = screen.getByLabelText(/Tipo de actor/i) as HTMLSelectElement;
    const actorOptions = Array.from(actorSelect.options)
      .filter((opt) => opt.value !== '')
      .map((opt) => opt.textContent?.trim());
    expect(actorOptions).toEqual([
      'Operador',
      'Prestador',
      'Institución',
      'Medio',
      'Comunidad',
      'Otro',
    ]);

    const procedencia = screen.getByLabelText(/Procedencia ficticia/i);
    expect(procedencia).toHaveAttribute('placeholder', 'Ej. Comuna 11 / Visitante ficticio');

    expect(screen.getByLabelText(/Nombre o alias ficticio/i)).toBeInTheDocument();
    expect(screen.queryByText(/representante de grupo/i)).not.toBeInTheDocument();
  });

  it('muestra las ocho dimensiones reales del Anexo B y las tres preguntas abiertas', () => {
    render(<PilotDemo onClose={() => {}} />);

    for (const dim of EXPECTED_DIMENSIONS) {
      expect(screen.getByRole('heading', { name: dim.name })).toBeVisible();
      expect(screen.getByText(dim.description)).toBeVisible();
      expect(screen.getByRole('radiogroup', { name: new RegExp(dim.name, 'i') })).toBeInTheDocument();
    }

    expect(screen.getByLabelText('¿Qué fue lo mejor del recorrido?')).toBeInTheDocument();
    expect(screen.getByLabelText('¿Qué mejoraría?')).toBeInTheDocument();
    expect(screen.getByLabelText('Sugerencias')).toBeInTheDocument();
  });

  it('mantiene separado el promedio de las ocho dimensiones frente a valoración global y recomendación', async () => {
    const user = userEvent.setup();
    render(<PilotDemo onClose={() => {}} />);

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

  it('exige casilla de datos demo, firma interactiva, contexto, 8 dimensiones, valoración global y recomendación con errores inline', async () => {
    const user = userEvent.setup();
    render(<PilotDemo onClose={() => {}} />);

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos de prueba \(demo\)/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización simulada de uso de imagen \(solo prueba, opcional\)/i,
    });
    expect(dataAuthCheckbox).not.toBeChecked();
    expect(imageAuthCheckbox).not.toBeChecked();

    expect(screen.getByRole('button', { name: 'Borrar firma' })).toBeInTheDocument();

    // Clicking review while empty must show inline validation errors (button is NOT disabled)
    const reviewButton = screen.getByRole('button', { name: 'Revisar respuesta simulada' });
    await user.click(reviewButton);

    expect(screen.getByText(/Selecciona un recorrido piloto/i)).toBeVisible();
    expect(screen.getByText(/Selecciona un tipo de actor/i)).toBeVisible();
    expect(screen.getByText(/Ingresa una procedencia ficticia/i)).toBeVisible();
    expect(screen.getByText(/Selecciona la valoración global/i)).toBeVisible();
    expect(screen.getByText(/Selecciona la probabilidad de recomendar/i)).toBeVisible();
    expect(screen.getByText(/Marca la autorización de datos de prueba/i)).toBeVisible();
    expect(screen.getByText(/Dibuja una firma ficticia de prueba/i)).toBeVisible();
    for (const dim of EXPECTED_DIMENSIONS) {
      const group = screen.getByRole('radiogroup', { name: new RegExp(dim.name, 'i') }).closest('fieldset');
      expect(group).not.toBeNull();
      expect(within(group!).getByRole('alert')).toBeVisible();
    }

    // Fill required fields (leaving optional alias and optional image checkbox empty!)
    await user.selectOptions(screen.getByLabelText(/Recorrido piloto/i), 'Santa Elena · Deporte');
    await user.selectOptions(screen.getByLabelText(/Tipo de actor/i), 'Operador');
    await user.type(screen.getByLabelText(/Procedencia ficticia/i), 'Comuna 11 ficticia');

    for (const dim of EXPECTED_DIMENSIONS) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 3 de 5` }));
    }
    await user.click(screen.getByRole('radio', { name: 'Valoración global del recorrido: 4 de 5' }));
    await user.click(screen.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 5 de 5' }));
    await user.click(dataAuthCheckbox);
    expect(imageAuthCheckbox).not.toBeChecked();

    // Draw signature, then test Borrar firma clears it and triggers validation again
    const canvas = screen.getByTestId('signature-canvas');
    drawOnCanvas(canvas);
    await user.click(screen.getByRole('button', { name: 'Borrar firma' }));
    await user.click(reviewButton);
    expect(screen.getByText(/Dibuja una firma ficticia de prueba/i)).toBeVisible();

    // Redraw signature and review successfully
    drawOnCanvas(canvas);
    await user.click(reviewButton);

    const status = screen.getByRole('status', { name: 'Resultado simulado' });
    expect(status).toHaveTextContent(/3,00 \/ 5/);
    expect(status).toHaveTextContent(/Valoración global: 4 \/ 5/i);
    expect(status).toHaveTextContent(/Recomendación: 5 \/ 5/i);
    expect(status).toHaveTextContent(/no se guardó ni se envió/i);
  });

  it('restablece toda la demo y garantiza cero peticiones HTTP y cero escrituras en localStorage o IndexedDB', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const localSetSpy = vi.spyOn(Storage.prototype, 'setItem');
    const idbOpenSpy = vi.spyOn(window.indexedDB, 'open');

    render(<PilotDemo onClose={() => {}} />);

    await user.selectOptions(screen.getByLabelText(/Recorrido piloto/i), 'Ruta Deporte');
    await user.selectOptions(screen.getByLabelText(/Tipo de actor/i), 'Comunidad');
    await user.type(screen.getByLabelText(/Procedencia ficticia/i), 'Comuna 14 ficticia');
    await user.type(screen.getByLabelText(/Nombre o alias ficticio/i), 'Alias Demo');
    for (const dim of EXPECTED_DIMENSIONS) {
      await user.click(screen.getByRole('radio', { name: `${dim.name}: 5 de 5` }));
    }
    await user.click(screen.getByRole('radio', { name: 'Valoración global del recorrido: 5 de 5' }));
    await user.click(screen.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 4 de 5' }));
    await user.type(screen.getByLabelText('¿Qué fue lo mejor del recorrido?'), 'Guianza clara');
    await user.type(screen.getByLabelText('¿Qué mejoraría?'), 'Más sombra');
    await user.type(screen.getByLabelText('Sugerencias'), 'Hidratación ficticia');

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos de prueba \(demo\)/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización simulada de uso de imagen \(solo prueba, opcional\)/i,
    });
    await user.click(dataAuthCheckbox);
    await user.click(imageAuthCheckbox);
    drawOnCanvas(screen.getByTestId('signature-canvas'));

    await user.click(screen.getByRole('button', { name: 'Revisar respuesta simulada' }));
    expect(screen.getByRole('status', { name: 'Resultado simulado' })).toHaveTextContent(/5,00 \/ 5/);

    await user.click(screen.getByRole('button', { name: 'Restablecer demo' }));

    expect(screen.getByLabelText(/Recorrido piloto/i)).toHaveValue('');
    expect(screen.getByLabelText(/Tipo de actor/i)).toHaveValue('');
    expect(screen.getByLabelText(/Procedencia ficticia/i)).toHaveValue('');
    expect(screen.getByLabelText(/Nombre o alias ficticio/i)).toHaveValue('');
    expect(screen.getByLabelText('¿Qué fue lo mejor del recorrido?')).toHaveValue('');
    expect(screen.getByLabelText('¿Qué mejoraría?')).toHaveValue('');
    expect(screen.getByLabelText('Sugerencias')).toHaveValue('');
    expect(dataAuthCheckbox).not.toBeChecked();
    expect(imageAuthCheckbox).not.toBeChecked();
    expect(screen.getByTestId('pilot-average')).toHaveTextContent('—');
    expect(screen.getByText('Dibuja tu firma aquí')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Resultado simulado' })).not.toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localSetSpy).not.toHaveBeenCalled();
    expect(idbOpenSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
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
    render(<PilotDemo onClose={() => {}} />);

    const firstRadio = screen.getByRole('radio', { name: 'Organización: 1 de 5' });
    firstRadio.focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Organización: 3 de 5' })).toBeChecked();

    const dataAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización de tratamiento de datos de prueba \(demo\)/i,
    });
    const imageAuthCheckbox = screen.getByRole('checkbox', {
      name: /Autorización simulada de uso de imagen \(solo prueba, opcional\)/i,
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
