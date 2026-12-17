import { describe, expect, it } from 'vitest';
import { createInventoryMarker, getInventoryMapCoordinates } from './CartographicMap';
import type { InventoryViewerItem } from '../inventory/InventoryExplorer';

const baseRecord: InventoryViewerItem = {
  id: 'inventory-1',
  sector_codigo: 'SEC-CUL',
  tipo: 'Escenario',
  nombre: 'Casa cultural de prueba',
};

describe('inventory map pins', () => {
  it('creates a visible, anchored hit target for pointer and keyboard interaction', () => {
    const marker = createInventoryMarker(baseRecord, [6.234567, -75.56789], false);
    const markerElement = marker.options.icon!.createIcon();
    const hitTarget = markerElement.querySelector<HTMLElement>('[data-inventory-marker-id]');

    expect(marker.options.keyboard).toBe(true);
    expect(marker.options.title).toBe('Ficha de inventario · Casa cultural de prueba');
    expect(marker.options.alt).toBe('Ficha de inventario: Casa cultural de prueba');
    expect(markerElement.style.width).toBe('180px');
    expect(markerElement.style.height).toBe('64px');
    expect(markerElement.style.marginLeft).toBe('-90px');
    expect(markerElement.style.marginTop).toBe('-64px');
    expect(hitTarget?.style.width).toBe('180px');
    expect(hitTarget?.style.height).toBe('64px');
    expect(hitTarget?.style.pointerEvents).toBe('auto');
    expect(hitTarget?.getAttribute('data-inventory-marker-id')).toBe(baseRecord.id);
  });

  it('muestra la portada provista y vuelve a un marcador neutro si falla', () => {
    const url = '/api/v1/files/public/portada-ejemplo';
    const marker = createInventoryMarker({ ...baseRecord, foto_portada_url: url }, [6.2, -75.5], false);
    const element = marker.options.icon!.createIcon();
    const cover = element.querySelector('img');
    expect(cover?.getAttribute('src')).toBe(url);
    expect(element.textContent).not.toBe(baseRecord.nombre + 'F');
    cover?.dispatchEvent(new Event('error'));
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('svg')).not.toBeNull();
  });

  it('no pide ninguna imagen si no existe una portada autorizada o la URL no es segura', () => {
    for (const record of [baseRecord, { ...baseRecord, foto_portada_url: 'javascript:alert(1)' }, { ...baseRecord, foto_portada_url: '/api/v1/files/private/ejemplo' }]) {
      const element = createInventoryMarker(record, [6.2, -75.5], false).options.icon!.createIcon();
      expect(element.querySelector('img')).toBeNull();
      expect(element.textContent).toBe(baseRecord.nombre);
    }
  });

  it('usa la portada escogida en el dispositivo cuando el visor autenticado facilita su URL', () => {
    const element = createInventoryMarker({ ...baseRecord, foto_portada_url: '/api/v1/files/public/antigua' }, [6.2, -75.5], false, 'blob:portada-elegida').options.icon!.createIcon();
    expect(element.querySelector('img')?.getAttribute('src')).toBe('blob:portada-elegida');
  });

  it('uses only a valid captured GPS fix and never invents a point', () => {
    expect(getInventoryMapCoordinates(baseRecord)).toBeNull();
    expect(getInventoryMapCoordinates({ ...baseRecord, gps: {
      latitud: 0,
      longitud: 0,
      precision_gps: 10,
      metodo: 'web_geolocation',
      fecha_captura: '2026-12-15T12:00:00.000Z',
    } })).toBeNull();
    expect(getInventoryMapCoordinates({ ...baseRecord, gps: {
      latitud: 6.234567,
      longitud: -75.56789,
      precision_gps: 9.25,
      metodo: 'web_geolocation',
      fecha_captura: '2026-12-15T12:00:00.000Z',
    } })).toEqual([6.234567, -75.56789]);
  });

  it('rejects out-of-range coordinates before creating a marker', () => {
    expect(getInventoryMapCoordinates({ ...baseRecord, gps: {
      latitud: 91,
      longitud: -75.56789,
      precision_gps: 10,
      metodo: 'web_geolocation',
      fecha_captura: '2026-12-15T12:00:00.000Z',
    } })).toBeNull();
  });
});
