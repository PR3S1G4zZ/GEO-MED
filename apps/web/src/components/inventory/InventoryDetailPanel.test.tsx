import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InventoryDetailPanel } from './InventoryDetailPanel';
import { toInventoryViewerItem, type InventoryViewerItem } from './InventoryExplorer';
import { calculateInventoryPrioritization } from '../../utils/inventoryPrioritization';
import type { InventoryExplorerRecord } from '../../types/inventory';

describe('InventoryDetailPanel', () => {
  it('muestra Sin ruta asignada cuando sector_codigo es null y maneja priorización histórica ausente sin fallar', () => {
    const historical: InventoryViewerItem = {
      id: 'hist-1005',
      codigo: '1005',
      sector_codigo: null,
      tipo: 'Establecimiento',
      nombre: 'Café Histórico 1005',
      comuna_nombre: 'El Poblado',
      barrio_nombre: 'Manila',
      gps: null,
      priorizacion: null,
      priorizacion_resultado: null,
    };

    render(<InventoryDetailPanel record={historical} onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Café Histórico 1005' })).toBeInTheDocument();
    expect(screen.getByText('Sin ruta asignada')).toBeInTheDocument();
    expect(screen.getByText('1005')).toBeInTheDocument();
    expect(screen.getByText('Esta ficha no tiene coordenadas GPS.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument();
    expect(screen.queryByText('undefined')).not.toBeInTheDocument();
  });

  it('abre el GPS exacto en Google Maps sin usar dirección ni datos privados', () => {
    const record: InventoryViewerItem = {
      id: 'gps-link', codigo: 'DEP-010', sector_codigo: 'DEP', nombre: 'Punto de prueba', tipo: 'Atractivo',
      direccion_autorizada: 'Dirección escrita que no mueve el pin',
      gps: { latitud: 6.208934568, longitud: -75.49958712, precision_gps: 6, metodo: 'web_geolocation', fecha_captura: '2026-12-16T10:00:00Z' },
    };
    const { rerender } = render(<InventoryDetailPanel record={record} onClose={vi.fn()} />);
    const link = screen.getByRole('link', { name: 'Ver en Google Maps' });
    const url = new URL(link.getAttribute('href')!);
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(Object.fromEntries(url.searchParams)).toEqual({ api: '1', query: '6.208934568,-75.49958712' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    rerender(<InventoryDetailPanel record={{ ...record, gps: { ...record.gps!, latitud: 150 } }} onClose={vi.fn()} />);
    expect(screen.queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument();
  });

  it('muestra subtotales ponderados (nota/5)*peso junto a cada criterio incluyendo puntaje cero', () => {
    const scores = {
      pertinencia: 4,
      accesibilidad: 0,
      sostenibilidad: 5,
      calidad_seguridad: 2,
      logistica: 4,
      articulacion: 3.5,
      promocion: 5,
    };
    const record: InventoryViewerItem = {
      id: 'inv-subtotals',
      codigo: 'DEP-010',
      sector_codigo: 'DEP',
      ruta: 'Ruta Deporte',
      subruta: 'Deporte',
      tipo: 'Escenario',
      nombre: 'Unidad Deportiva Sintética',
      priorizacion: scores,
      priorizacion_resultado: calculateInventoryPrioritization(scores),
    };

    render(<InventoryDetailPanel record={record} onClose={vi.fn()} />);

    expect(screen.getByText(/4\/5 · 16\/20\s*pts/)).toBeInTheDocument();
    expect(screen.getByText(/0\/5 · 0\/15\s*pts/)).toBeInTheDocument();
    expect(screen.getByText(/3,5\/5 · 7\/10\s*pts/)).toBeInTheDocument();
    expect(screen.getByText(/4\/5 · 12\/15\s*pts/)).toBeInTheDocument();
    const total = screen.getByRole('status', { name: 'Puntaje de la priorización' });
    expect(total).toHaveTextContent('66');
    expect(total).toHaveTextContent('/ 100');
    expect(total).toHaveTextContent('Complementaria');
  });

  it('muestra resumen estructurado seguro para el registro local del propietario usando No capturado y nunca No para faltantes', () => {
    const record: InventoryViewerItem = {
      id: 'inv-structured',
      codigo: 'SEC-CUL-001',
      sector_codigo: 'SEC-CUL',
      ruta: 'Santa Elena',
      subruta: 'Cultura',
      tipo: 'Atractivo',
      nombre: 'Casa Museo Sintética',
      operacion_detalle: {
        modalidad_atencion: 'horario_fijo',
        dias: [
          { dia: 'lunes', activo: true, turnos: [{ inicio: '09:00', fin: '17:00' }] },
          { dia: 'domingo', activo: false },
        ],
        reserva_previa: 'por_confirmar',
        tarifa_tipo: 'con_costo',
        tarifa_detalle: 'Aporte voluntario',
      },
      servicios_detalle: {
        alimentacion: 'ofrece',
        banos: 'no_ofrece',
        parqueadero: 'sin_verificar',
        guianza: 'ofrece',
        transporte: 'sin_verificar',
        otros: 'no_ofrece',
      },
      accesibilidad_detalle: {
        movilidad_reducida: { estado: 'si', observacion: 'Rampa en entrada principal' },
        senalizacion: { estado: 'por_verificar' },
        material_ingles: { estado: 'no' },
        atencion_oral_ingles: { estado: 'bajo_reserva' },
        guianza_ingles: { estado: 'parcial' },
      },
      seguridad_detalle: null,
      sostenibilidad_detalle: {
        restricciones_aplica: 'por_verificar',
      },
    };

    render(<InventoryDetailPanel record={record} onClose={vi.fn()} />);

    expect(screen.getByText(/Horario fijo/i)).toBeInTheDocument();
    expect(screen.getByText(/09:00–17:00/)).toBeInTheDocument();
    expect(screen.getByText(/Aporte voluntario/)).toBeInTheDocument();
    expect(screen.getByText(/Rampa en entrada principal/)).toBeInTheDocument();
    expect(screen.getAllByText('Sin verificar').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('No ofrece').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Bajo reserva')).toBeInTheDocument();
    expect(screen.getAllByText('No capturado').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/^No$/)).not.toBeInTheDocument();
  });

  it('NUNCA expone contactos privados, autoría, consentimiento, acuerdos, firma ni observaciones privadas', () => {
    const hostileInput = {
      id: 'inv-privacy',
      codigo: 'SEC-SOC-009',
      sync_state: 'synced' as const,
      sector_codigo: 'SEC-SOC' as const,
      tipo: 'Prestador',
      nombre: 'Taller Público Protegido',
      ruta: 'Santa Elena',
      subruta: 'Social',
      categoria: 'Artesanía',
      direccion: 'Calle Privada 123',
      descripcion: 'Descripción pública autorizada',
      comuna_codigo: '90',
      comuna_nombre: 'Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      barrio_vereda_texto: null,
      gps: null,
      fecha_captura: null,
      priorizacion: {
        pertinencia: 5,
        accesibilidad: 4,
        sostenibilidad: 4,
        calidad_seguridad: 4,
        logistica: 4,
        articulacion: 4,
        promocion: 4,
      },
      priorizacion_resultado: calculateInventoryPrioritization({
        pertinencia: 5,
        accesibilidad: 4,
        sostenibilidad: 4,
        calidad_seguridad: 4,
        logistica: 4,
        articulacion: 4,
        promocion: 4,
      }),
      fotografias: [],
      responsable: 'SECRET_RESPONSABLE_LEGACY',
      responsable_nombre: 'SECRET_RESPONSABLE_NOMBRE',
      responsable_cargo: 'SECRET_RESPONSABLE_CARGO',
      responsable_telefono: '3109998877',
      responsable_correo: 'privado-secret@medellin.test',
      contacto_privado: 'SECRET_CONTACTO_PRIVADO',
      creado_por: 'secret-user-id',
      creado_por_nombre: 'SECRET_AUTOR_NOMBRE',
      capturado_por_nombre: 'SECRET_CAPTURADOR',
      consentimiento: {
        nombre_firmante: 'SECRET_FIRMANTE',
        aceptado: true,
        version_terminos: 'SECRET_VERSION_TERMINOS',
        hash_contenido: 'SECRET_HASH',
        fecha_aceptacion: '2026-12-15T10:00:00Z',
      },
      acuerdos: 'SECRET_ACUERDO_TEXTO',
      acuerdos_autorizacion_detalle: {
        disposicion_participar: 'si',
        acuerdos_notas: 'SECRET_ACUERDOS_NOTAS',
        autorizacion_datos: { estado: 'aceptada', evidencia_ref: 'SECRET_EVIDENCIA_DATOS' },
        autorizacion_imagen: { estado: 'pendiente', evidencia_ref: 'SECRET_EVIDENCIA_IMAGEN' },
      },
      firma_url: '/api/v1/files/private/SECRET_FIRMA_ID',
      priorizacion_observaciones: {
        pertinencia: 'SECRET_OBS_PERTINENCIA',
        accesibilidad: 'SECRET_OBS_ACCESIBILIDAD',
      },
    } as unknown as InventoryExplorerRecord;

    const projected = toInventoryViewerItem(hostileInput, null);
    const { container } = render(
      <InventoryDetailPanel
        record={{
          ...projected,
          ...(hostileInput as unknown as Partial<InventoryViewerItem>),
        }}
        onClose={vi.fn()}
      />
    );

    const text = container.textContent ?? '';
    const html = container.innerHTML;

    const forbiddenValues = [
      'SECRET_RESPONSABLE_LEGACY',
      'SECRET_RESPONSABLE_NOMBRE',
      'SECRET_RESPONSABLE_CARGO',
      '3109998877',
      'privado-secret@medellin.test',
      'SECRET_CONTACTO_PRIVADO',
      'SECRET_AUTOR_NOMBRE',
      'SECRET_CAPTURADOR',
      'SECRET_FIRMANTE',
      'SECRET_VERSION_TERMINOS',
      'SECRET_ACUERDO_TEXTO',
      'SECRET_ACUERDOS_NOTAS',
      'SECRET_EVIDENCIA_DATOS',
      'SECRET_EVIDENCIA_IMAGEN',
      'SECRET_FIRMA_ID',
      'SECRET_OBS_PERTINENCIA',
      'SECRET_OBS_ACCESIBILIDAD',
    ];

    for (const secret of forbiddenValues) {
      expect(text).not.toContain(secret);
      expect(html).not.toContain(secret);
    }
    expect(screen.getByText('Descripción pública autorizada')).toBeInTheDocument();
  });
});
