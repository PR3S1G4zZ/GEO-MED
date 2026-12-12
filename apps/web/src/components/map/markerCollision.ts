import Supercluster from 'supercluster';
import type { PublicEstablishment } from '../../types/establishment';

export interface EstablishmentFeatureProps {
  cluster: false;
  establishment: PublicEstablishment;
}

export type MapPointFeature = Supercluster.PointFeature<EstablishmentFeatureProps>;
export type MapClusterOrPoint =
  | Supercluster.ClusterFeature<Supercluster.AnyProps>
  | MapPointFeature;

export function buildClusterIndex(
  items: PublicEstablishment[]
): Supercluster<EstablishmentFeatureProps> {
  const index = new Supercluster<EstablishmentFeatureProps>({
    radius: 58,
    maxZoom: 15,
    minPoints: 2,
  });

  const features: MapPointFeature[] = items.map((establishment) => ({
    type: 'Feature',
    properties: {
      cluster: false,
      establishment,
    },
    geometry: {
      type: 'Point',
      coordinates: [establishment.longitud, establishment.latitud],
    },
  }));

  index.load(features);
  return index;
}

export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LabelCandidate {
  id: string;
  screenX: number;
  screenY: number;
  text: string;
  isSelected: boolean;
  isHovered: boolean;
}

/**
 * Suppresses overlapping name pill labels on dense map views while always preserving
 * the selected and hovered marker labels.
 */
export function computeVisibleLabelIds(
  candidates: LabelCandidate[],
  zoom: number
): Set<string> {
  const visible = new Set<string>();
  const placedBoxes: ScreenBox[] = [];

  // Always reserve space for selected & hovered markers first
  const ordered = [...candidates].sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    if (a.isHovered !== b.isHovered) return a.isHovered ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  for (const item of ordered) {
    const forceShow = item.isSelected || item.isHovered;
    if (!forceShow && zoom < 15) {
      continue;
    }

    const estimatedWidth = Math.min(172, Math.max(76, item.text.length * 7.2 + 24));
    const box: ScreenBox = {
      x: item.screenX + 24,
      y: item.screenY - 22,
      width: estimatedWidth,
      height: 30,
    };

    if (forceShow) {
      visible.add(item.id);
      placedBoxes.push(box);
      continue;
    }

    const collides = placedBoxes.some(
      (b) =>
        box.x < b.x + b.width + 6 &&
        box.x + box.width + 6 > b.x &&
        box.y < b.y + b.height + 6 &&
        box.y + box.height + 6 > b.y
    );

    if (!collides) {
      visible.add(item.id);
      placedBoxes.push(box);
    }
  }

  return visible;
}
