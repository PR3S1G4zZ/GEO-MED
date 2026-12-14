import { describe, expect, it } from 'vitest';
import { osmTilePattern } from './osm-tile-pattern';

describe('caché de mosaicos visitados', () => {
  it('reconoce el origen que solicita Leaflet', () => {
    expect(osmTilePattern.test('https://tile.openstreetmap.org/15/100/200.png')).toBe(true);
  });
  it('solo admite mosaicos públicos y no otros hosts ni rutas', () => {
    expect(osmTilePattern.test('https://tile.openstreetmap.org.example/15/100/200.png')).toBe(false);
    expect(osmTilePattern.test('https://tile.openstreetmap.org/about')).toBe(false);
  });
});
