import { describe, expect, it } from 'vitest';
import { buildClusterIndex, computeVisibleLabelIds } from './markerCollision';
import { SAMPLE_ESTABLISHMENTS } from '../../test/fixtures/establishments';

describe('Cartographic clustering & label collision suppression', () => {
  it('clusters nearby points at city-wide zoom and expands at street zoom', () => {
    const index = buildClusterIndex(SAMPLE_ESTABLISHMENTS);
    const medellinBbox: [number, number, number, number] = [-75.65, 6.18, -75.45, 6.29];

    const lowZoom = index.getClusters(medellinBbox, 12);
    const hasClusters = lowZoom.some(
      (f) => Boolean((f.properties as Record<string, unknown>).cluster)
    );
    expect(hasClusters).toBe(true);

    const highZoom = index.getClusters(medellinBbox, 16);
    const pointsAtHighZoom = highZoom.filter(
      (f) => !Boolean((f.properties as Record<string, unknown>).cluster)
    );
    expect(pointsAtHighZoom).toHaveLength(SAMPLE_ESTABLISHMENTS.length);
  });

  it('suppresses overlapping marker labels while preserving selected and hovered pins', () => {
    const visible = computeVisibleLabelIds(
      [
        {
          id: 'a',
          screenX: 100,
          screenY: 100,
          text: '1001 Café Mirador',
          isSelected: false,
          isHovered: false,
        },
        {
          id: 'b',
          screenX: 112,
          screenY: 104,
          text: '1005 Librería Lleras',
          isSelected: true,
          isHovered: false,
        },
        {
          id: 'c',
          screenX: 420,
          screenY: 260,
          text: '1004 Santa Elena',
          isSelected: false,
          isHovered: false,
        },
      ],
      16
    );

    expect(visible.has('b')).toBe(true); // selected always visible
    expect(visible.has('a')).toBe(false); // collides with b
    expect(visible.has('c')).toBe(true); // far away, no collision
  });
});
