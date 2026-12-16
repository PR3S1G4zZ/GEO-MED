import { useEffect, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import { getTerritorioByCodigo } from '../../data/medellinTerritories';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';

type BoundaryType = 'comunas' | 'barrios-veredas';

interface BoundaryProperties {
  codigo: string;
  nombre: string;
  comunaCodigo: string;
}

interface BoundaryOptions {
  enabled: boolean;
  zoom: number;
  comunaCodigo: string;
  barrioCodigo: string;
  hasSelectedEstablishment: boolean;
}

type Boundaries = FeatureCollection<Polygon | MultiPolygon, BoundaryProperties>;

const METADATA = {
  comunas: {
    pane: 'comuna-boundaries',
    zIndex: 350,
  },
  'barrios-veredas': {
    pane: 'barrio-boundaries',
    zIndex: 340,
  },
};

export function useBoundaryData(type: BoundaryType, enabled: boolean) {
  return useQuery({
    queryKey: ['territorial-boundaries', type],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }): Promise<Boundaries> => {
      const response = await fetch(`${import.meta.env.BASE_URL}territorio/${type}.geojson`, { signal });
      if (!response.ok) throw new Error('No se pudo cargar la capa territorial');
      return response.json();
    },
  });
}

function addBoundaryLayer(
  map: L.Map,
  type: BoundaryType,
  boundaries: Boundaries,
  selectedCode: string,
  comunaCodigo = ''
) {
  const { pane, zIndex } = METADATA[type];
  const element = map.getPane(pane) ?? map.createPane(pane);
  element.style.zIndex = String(zIndex);

  return L.geoJSON<BoundaryProperties>(boundaries, {
    pane,
    attribution: '<a href="https://www.medellin.gov.co/geomedellin">GeoMedellín</a>',
    filter: ({ properties }) => !comunaCodigo || properties.comunaCodigo === comunaCodigo,
    style: (feature) => {
      const isComuna = type === 'comunas';
      const selected = feature?.properties.codigo === selectedCode;
      return {
        className: `geo-boundary geo-boundary--${type}${selected ? ' geo-boundary--selected' : ''}`,
        color: selected ? '#004884' : isComuna ? '#3366CC' : '#526A85',
        opacity: selected ? 1 : isComuna ? 0.72 : 0.48,
        weight: selected ? 3 : isComuna ? 1.8 : 1,
        fillColor: '#00AEEF',
        fillOpacity: selected ? 0.14 : 0,
      };
    },
    onEachFeature: ({ properties }, layer) => {
      const label = document.createElement('span');
      label.textContent = properties.nombre;
      layer.bindTooltip(label, { sticky: true });
    },
  }).addTo(map);
}

export function useTerritorialBoundaries(
  mapRef: RefObject<L.Map>,
  { enabled, zoom, comunaCodigo, barrioCodigo, hasSelectedEstablishment }: BoundaryOptions
) {
  const rural = getTerritorioByCodigo(comunaCodigo)?.tipo === 'corregimiento';
  const showDetails = enabled && (zoom >= 15 || Boolean(barrioCodigo) || rural);
  const comunas = useBoundaryData('comunas', enabled);
  const barrios = useBoundaryData('barrios-veredas', showDetails);
  const comunaData = comunas.data;
  const barrioData = barrios.data;
  const fitFeature = barrioCodigo
    ? barrioData?.features.find(({ properties }) => properties.codigo === barrioCodigo &&
      (!comunaCodigo || properties.comunaCodigo === comunaCodigo))
    : comunaData?.features.find(({ properties }) => properties.codigo === comunaCodigo);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !enabled || !comunaData) return;
    const layer = addBoundaryLayer(map, 'comunas', comunaData, comunaCodigo);
    return () => { layer.remove(); };
  }, [mapRef, enabled, comunaData, comunaCodigo]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showDetails || !barrioData) return;
    const layer = addBoundaryLayer(map, 'barrios-veredas', barrioData, barrioCodigo, comunaCodigo);
    return () => { layer.remove(); };
  }, [mapRef, showDetails, barrioData, barrioCodigo, comunaCodigo]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !enabled || !fitFeature || hasSelectedEstablishment) return;

    map.fitBounds(L.geoJSON(fitFeature).getBounds(), {
      paddingTopLeft: [24, 24],
      paddingBottomRight: [24, window.innerWidth < 768 ? 156 : 24],
      maxZoom: barrioCodigo ? 17 : 15,
      animate: false,
    });
  }, [mapRef, enabled, barrioCodigo, fitFeature, hasSelectedEstablishment]);

  return {
    isLoading: enabled && (comunas.isLoading || (showDetails && barrios.isLoading)),
    error: enabled && (comunas.isError || (showDetails && barrios.isError)),
    retry: () => {
      if (comunas.isError) void comunas.refetch();
      if (showDetails && barrios.isError) void barrios.refetch();
    },
  };
}
