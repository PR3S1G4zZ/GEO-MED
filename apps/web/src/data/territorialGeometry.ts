import type { MultiPolygon, Polygon, Position } from 'geojson';

function ringContains(ring: Position[], longitude: number, latitude: number): boolean {
  let inside = false;
  for (let i = 0, previous = ring.length - 1; i < ring.length; previous = i++) {
    const a = ring[previous]!;
    const b = ring[i]!;
    const ax = a[0]!;
    const ay = a[1]!;
    const bx = b[0]!;
    const by = b[1]!;
    const dx = bx - ax;
    const dy = by - ay;
    if (dx === 0 && dy === 0) continue;
    const scale = Math.max(Math.abs(dx), Math.abs(dy));
    // Include the edge at the precision of the shipped WGS84 dataset.
    if (
      longitude >= Math.min(ax, bx) && longitude <= Math.max(ax, bx) &&
      latitude >= Math.min(ay, by) && latitude <= Math.max(ay, by) &&
      Math.abs((longitude - ax) * dy - (latitude - ay) * dx) <= scale * 1e-10
    ) return true;
    if ((ay > latitude) !== (by > latitude) && longitude < ax + (dx * (latitude - ay)) / dy) {
      inside = !inside;
    }
  }
  return inside;
}

export function isInsideTerritory(geometry: Polygon | MultiPolygon, longitude: number, latitude: number): boolean {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return false;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([outline, ...holes]) => outline && ringContains(outline, longitude, latitude)
    && !holes.some((hole) => ringContains(hole, longitude, latitude)));
}
