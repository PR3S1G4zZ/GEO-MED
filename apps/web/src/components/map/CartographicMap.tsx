import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  Minus,
  Plus,
  ShieldCheck,
  WifiOff,
  Clock,
} from 'lucide-react';
import type { PublicEstablishment, SyncState } from '../../types/establishment';
import type { InventoryViewerItem } from '../inventory/InventoryExplorer';
import { buildClusterIndex, computeVisibleLabelIds } from './markerCollision';
import { useTerritorialBoundaries } from './useTerritorialBoundaries';
import { useAppStore } from '../../store/useAppStore';

const MEDELLIN_CENTER: [number, number] = [6.235, -75.565];

function isSafeImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('/api/') ||
    url.startsWith('blob:') ||
    url.startsWith('data:image/jpeg') ||
    url.startsWith('data:image/png') ||
    url.startsWith('data:image/webp') ||
    url.startsWith('data:image/svg+xml')
  );
}

function getStatusDotColor(state: SyncState): string {
  switch (state) {
    case 'synced':
      return '#156E46';
    case 'pending':
    case 'draft':
      return '#FB8406';
    case 'syncing':
      return '#3366CC';
    case 'failed':
      return '#B42318';
  }
}

/**
 * Builds custom DOM nodes safely (without HTML string interpolation) to prevent XSS.
 */
function createEstablishmentMarkerNode(
  est: PublicEstablishment,
  options: {
    isSelected: boolean;
    isHovered: boolean;
    showLabel: boolean;
    zoom: number;
  }
): HTMLElement {
  const { isSelected, isHovered, showLabel, zoom } = options;
  const active = isSelected || isHovered;
  const thumbSize = zoom <= 12 && !active ? 34 : 40;
  const anchorX = thumbSize / 2;
  const anchorY = thumbSize + 6;

  const root = document.createElement('div');
  root.setAttribute('data-marker-id', est.id);
  root.style.cssText = `
    display: inline-flex; align-items: center; gap: 6px;
    transform: translate(-${anchorX}px, -${anchorY}px) scale(${isSelected ? '1.08' : isHovered ? '1.04' : '1'});
    transform-origin: ${anchorX}px ${anchorY}px;
    transition: transform 140ms var(--ease-ui-out);
    cursor: pointer;
    pointer-events: auto;
  `;

  // Photo pin column
  const pinCol = document.createElement('div');
  pinCol.style.cssText = 'position: relative; display: flex; flex-direction: column; align-items: center;';

  const frame = document.createElement('div');
  frame.style.cssText = `
    width: ${thumbSize}px; height: ${thumbSize}px; border-radius: 8px; overflow: hidden;
    border: 2.5px solid ${isSelected ? '#004884' : '#FFFFFF'};
    background: ${isSelected ? '#004884' : '#EBF1F8'};
    box-shadow: 0 3px 10px rgba(0, 40, 85, 0.25), 0 0 0 1px rgba(16, 32, 47, 0.12);
    display: flex; align-items: center; justify-content: center;
    position: relative;
  `;

  const buildFallback = () => {
    frame.innerHTML = '';
    const fb = document.createElement('div');
    fb.style.cssText = `
      width: 100%; height: 100%;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      background: ${isSelected ? '#004884' : '#E6EFFD'};
      color: ${isSelected ? '#FFFFFF' : '#004884'};
      font-family: "JetBrains Mono", monospace; font-size: 11px; font-weight: 600;
    `;
    const iconSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    iconSvg.setAttribute('viewBox', '0 0 24 24');
    iconSvg.setAttribute('width', '16');
    iconSvg.setAttribute('height', '16');
    iconSvg.setAttribute('fill', 'none');
    iconSvg.setAttribute('stroke', 'currentColor');
    iconSvg.setAttribute('stroke-width', '2');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3 9l1.5-5h15L21 9M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M9 20v-6h6v6');
    iconSvg.appendChild(path);
    const codeSpan = document.createElement('span');
    codeSpan.style.cssText = 'font-size: 9px; line-height: 1; margin-top: 1px;';
    codeSpan.textContent = est.codigo;
    fb.appendChild(iconSvg);
    if (est.codigo !== 'PEND') fb.appendChild(codeSpan);
    frame.appendChild(fb);
  };

  if (isSafeImageUrl(est.miniatura_url)) {
    const img = document.createElement('img');
    img.src = est.miniatura_url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: block;';
    img.onerror = buildFallback;
    frame.appendChild(img);
  } else {
    buildFallback();
  }

  // Sync dot indicator
  const statusDot = document.createElement('span');
  statusDot.style.cssText = `
    position: absolute; top: -3px; right: -3px;
    width: 11px; height: 11px; border-radius: 9999px;
    background: ${getStatusDotColor(est.sync_state)};
    border: 2px solid #FFFFFF;
  `;

  // Crisp pointer tip
  const pointer = document.createElement('span');
  pointer.style.cssText = `
    width: 0; height: 0; margin-top: -1px;
    border-left: 6px solid transparent;
    border-right: 6px solid transparent;
    border-top: 7px solid ${isSelected ? '#004884' : '#FFFFFF'};
    filter: drop-shadow(0 1px 1px rgba(16, 32, 47, 0.22));
  `;

  pinCol.appendChild(frame);
  if (est.sync_state !== 'synced') pinCol.appendChild(statusDot);
  pinCol.appendChild(pointer);
  root.appendChild(pinCol);

  if (showLabel) {
    const label = document.createElement('div');
    label.style.cssText = `
      max-width: min(172px, 38vw);
      padding: 5px 9px;
      border-radius: 9999px;
      background: ${isSelected ? '#004884' : 'rgba(255, 255, 255, 0.96)'};
      color: ${isSelected ? '#FFFFFF' : '#10202F'};
      border: 1px solid ${isSelected ? '#003666' : 'rgba(51, 102, 204, 0.22)'};
      box-shadow: 0 2px 10px rgba(0, 40, 85, 0.16);
      font-size: 12px; font-weight: 600; line-height: 1.25;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      margin-bottom: 8px;
    `;
    label.textContent = est.nombre;
    root.appendChild(label);
  }

  return root;
}

function createClusterNode(count: number): HTMLElement {
  const size = count >= 50 ? 48 : count >= 10 ? 42 : 36;
  const el = document.createElement('div');
  el.style.cssText = `
    width: ${size}px; height: ${size}px; border-radius: 9999px;
    background: #004884;
    color: #FFFFFF;
    border: 3px solid #FFFFFF;
    box-shadow: 0 3px 12px rgba(0, 40, 85, 0.30);
    display: flex; align-items: center; justify-content: center;
    font-variant-numeric: tabular-nums; font-weight: 600; font-size: 13px;
    cursor: pointer;
  `;
  el.textContent = String(count);
  return el;
}

const INVENTORY_MARKER_ICON_SIZE: [number, number] = [180, 64];
const INVENTORY_MARKER_ICON_ANCHOR: [number, number] = [90, 64];

function createInventoryMarkerNode(record: InventoryViewerItem, isSelected: boolean, localCoverUrl?: string): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('data-inventory-marker-id', record.id);
  root.style.cssText = `
    display: flex; width: 180px; height: 64px; box-sizing: border-box;
    flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
    cursor: pointer; pointer-events: auto;
  `;

  const pin = document.createElement('span');
  pin.style.cssText = `
    display: flex; width: 34px; height: 34px; align-items: center; justify-content: center;
    border: 3px solid #FFFFFF; border-radius: 9999px; background: ${isSelected ? '#004884' : '#6B3FA0'};
    box-shadow: 0 3px 10px rgba(30, 20, 50, 0.30); color: #FFFFFF; overflow: hidden;
  `;
  const showFallback = () => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', '16');
    icon.setAttribute('height', '16');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '2');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z');
    const center = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    center.setAttribute('cx', '12');
    center.setAttribute('cy', '10');
    center.setAttribute('r', '2.5');
    icon.append(path, center);
    pin.replaceChildren(icon);
  };
  // A private gallery URL must never be written into a marker intended for the map.
  // A local blob is provided separately by the already-authorized inventory viewer.
  const coverUrl = localCoverUrl ?? record.foto_portada_url;
  if (isSafeImageUrl(coverUrl) && !/\/files\/private\//i.test(coverUrl)) {
    const image = document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.style.cssText = 'width:100%;height:100%;object-fit:cover;';
    image.onerror = showFallback;
    image.src = coverUrl;
    pin.appendChild(image);
  } else {
    showFallback();
  }
  const label = document.createElement('span');
  label.style.cssText = `
    box-sizing: border-box; max-width: min(172px, 38vw); padding: 4px 8px; border-radius: 9999px;
    background: ${isSelected ? '#004884' : 'rgba(255, 255, 255, 0.96)'};
    color: ${isSelected ? '#FFFFFF' : '#10202F'};
    border: 1px solid ${isSelected ? '#003666' : 'rgba(107, 63, 160, 0.35)'};
    box-shadow: 0 2px 8px rgba(30, 20, 50, 0.16); font-size: 11px; font-weight: 600;
    line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  `;
  label.textContent = record.nombre;
  root.appendChild(label);
  root.appendChild(pin);
  return root;
}

export function createInventoryMarkerIcon(record: InventoryViewerItem, isSelected: boolean, localCoverUrl?: string) {
  return L.divIcon({
    html: createInventoryMarkerNode(record, isSelected, localCoverUrl),
    className: 'geo-inventory-divicon',
    iconSize: INVENTORY_MARKER_ICON_SIZE,
    iconAnchor: INVENTORY_MARKER_ICON_ANCHOR,
  });
}

export function createInventoryMarker(
  record: InventoryViewerItem,
  coordinates: [number, number],
  isSelected: boolean,
  localCoverUrl?: string,
) {
  return L.marker(coordinates, {
    icon: createInventoryMarkerIcon(record, isSelected, localCoverUrl),
    keyboard: true,
    title: `Ficha de inventario · ${record.nombre}`,
    alt: `Ficha de inventario: ${record.nombre}`,
    zIndexOffset: isSelected ? 1200 : 300,
  });
}

export function getInventoryMapCoordinates(record: InventoryViewerItem): [number, number] | null {
  const gps = record.gps;
  if (!gps || !Number.isFinite(gps.latitud) || !Number.isFinite(gps.longitud)) return null;
  if (gps.latitud < -90 || gps.latitud > 90 || gps.longitud < -180 || gps.longitud > 180) return null;
  if (gps.latitud === 0 && gps.longitud === 0) return null;
  return [gps.latitud, gps.longitud];
}

export interface CartographicMapProps {
  establishments: PublicEstablishment[];
  pendingCount: number;
  demoMode: boolean;
  comunaCodigo: string;
  barrioCodigo: string;
  hasBottomSheet?: boolean;
  /** Public-safe inventory rows, already filtered by the mounted list when applicable. */
  inventoryRecords?: InventoryViewerItem[];
  onSelectInventory?: (record: InventoryViewerItem) => void;
}

export function CartographicMap({
  establishments,
  pendingCount,
  demoMode,
  comunaCodigo,
  barrioCodigo,
  hasBottomSheet = true,
  inventoryRecords = [],
  onSelectInventory,
}: CartographicMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const inventoryMarkersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);

  const selectedId = useAppStore((s) => s.selectedId);
  const hoveredId = useAppStore((s) => s.hoveredId);
  const selectEstablishment = useAppStore((s) => s.selectEstablishment);
  const setHoveredId = useAppStore((s) => s.setHoveredId);
  const mapCenterTarget = useAppStore((s) => s.mapCenterTarget);
  const userLocation = useAppStore((s) => s.userLocation);
  const setUserLocation = useAppStore((s) => s.setUserLocation);
  const setCreateModalOpen = useAppStore((s) => s.setCreateModalOpen);
  const setSyncDrawerOpen = useAppStore((s) => s.setSyncDrawerOpen);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);
  const authSession = useAppStore((s) => s.authSession);

  const [zoom, setZoom] = useState(12);
  const [boundsNonce, setBoundsNonce] = useState(0);
  const [tileError, setTileError] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [territoryVisible, setTerritoryVisible] = useState(true);

  const clusterIndex = useMemo(
    () => buildClusterIndex(establishments),
    [establishments]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: MEDELLIN_CENTER,
      zoom: 12,
      minZoom: 10,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });

    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    });

    osm.on('tileerror', () => {
      setTileError(true);
    });
    osm.on('tileload', () => {
      setTileError(false);
    });
    osm.addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const inventoryMarkersLayer = L.layerGroup().addTo(map);
    const userLayer = L.layerGroup().addTo(map);

    const syncViewport = () => {
      setZoom(Math.round(map.getZoom()));
      setBoundsNonce((n) => n + 1);
    };

    map.on('moveend zoomend', syncViewport);

    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    inventoryMarkersLayerRef.current = inventoryMarkersLayer;
    userLayerRef.current = userLayer;

    // Force initial bounds calculation
    setTimeout(syncViewport, 50);

    return () => {
      map.off();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      inventoryMarkersLayerRef.current = null;
      userLayerRef.current = null;
    };
  }, []);

  const territory = useTerritorialBoundaries(mapRef, {
    enabled: territoryVisible,
    zoom,
    comunaCodigo,
    barrioCodigo,
    hasSelectedEstablishment: Boolean(selectedId),
  });

  // Fly to center target when selected from list or detail (offset upward on mobile so sheet never hides the pin)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapCenterTarget) return;
    const targetZoom = Math.max(map.getZoom(), mapCenterTarget.zoom ?? 16);
    const isMobileViewport = window.innerWidth < 768;
    if (isMobileViewport) {
      const targetPt = map.project([mapCenterTarget.lat, mapCenterTarget.lng], targetZoom);
      targetPt.y += map.getSize().y * 0.16;
      const offsetLatLng = map.unproject(targetPt, targetZoom);
      map.flyTo(offsetLatLng, targetZoom, { duration: 0.45 });
    } else {
      map.flyTo([mapCenterTarget.lat, mapCenterTarget.lng], targetZoom, {
        duration: 0.45,
      });
    }
  }, [mapCenterTarget]);

  // Render user GPS location marker + accuracy circle
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!userLocation) return;

    L.circle([userLocation.lat, userLocation.lng], {
      radius: userLocation.accuracy,
      color: '#3366CC',
      fillColor: '#00AEEF',
      fillOpacity: 0.06,
      weight: 1.5,
    }).addTo(layer);

    L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#004884',
      fillOpacity: 1,
    }).addTo(layer);
  }, [userLocation]);

  // Render clustered and collision-culled custom markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const b = map.getBounds();
    const currentZoom = Math.round(map.getZoom());
    const clusters = clusterIndex.getClusters(
      [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
      currentZoom
    );

    const pointCandidates: Array<{
      est: PublicEstablishment;
      latlng: L.LatLng;
      screenPt: L.Point;
    }> = [];

    for (const feature of clusters) {
      const lng = feature.geometry.coordinates[0];
      const lat = feature.geometry.coordinates[1];
      if (lng === undefined || lat === undefined) continue;
      const props = feature.properties as Record<string, unknown>;
      if (props.cluster) {
        const clusterId = Number(props.cluster_id);
        const count = Number(props.point_count ?? 0);
        const icon = L.divIcon({
          html: createClusterNode(count),
          className: 'geo-cluster-divicon',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
        const marker = L.marker([lat, lng], {
          icon,
          title: `Agrupación de ${count} establecimientos`,
        });
        marker.on('click', () => {
          const expZoom = Math.min(18, clusterIndex.getClusterExpansionZoom(clusterId));
          map.flyTo([lat, lng], expZoom, { duration: 0.35 });
        });
        marker.addTo(layer);
      } else {
        const est = props.establishment as PublicEstablishment;
        const latlng = L.latLng(lat, lng);
        const screenPt = map.latLngToContainerPoint(latlng);
        pointCandidates.push({ est, latlng, screenPt });
      }
    }

    const visibleLabels = computeVisibleLabelIds(
      pointCandidates.map((p) => ({
        id: p.est.id,
        screenX: p.screenPt.x,
        screenY: p.screenPt.y,
        text: `${p.est.codigo} ${p.est.nombre}`,
        isSelected: p.est.id === selectedId,
        isHovered: p.est.id === hoveredId,
      })),
      currentZoom
    );

    for (const p of pointCandidates) {
      const isSelected = p.est.id === selectedId;
      const isHovered = p.est.id === hoveredId;
      const showLabel = visibleLabels.has(p.est.id);
      const node = createEstablishmentMarkerNode(p.est, {
        isSelected,
        isHovered,
        showLabel,
        zoom: currentZoom,
      });

      const icon = L.divIcon({
        html: node,
        className: 'geo-marker-divicon',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(p.latlng, {
        icon,
        zIndexOffset: isSelected ? 1000 : isHovered ? 600 : 100,
        title: p.est.codigo === 'PEND' ? p.est.nombre : `${p.est.codigo} · ${p.est.nombre}`,
      });

      marker.on('click', () => {
        selectEstablishment(p.est.id, {
          lat: p.est.latitud,
          lng: p.est.longitud,
          zoom: Math.max(currentZoom, 16),
        });
      });
      marker.on('mouseover', () => setHoveredId(p.est.id));
      marker.on('mouseout', () => setHoveredId(null));

      marker.addTo(layer);
    }
  }, [clusterIndex, boundsNonce, selectedId, hoveredId, selectEstablishment, setHoveredId]);

  // Inventory pins use the safe list projection and omit records without a captured GPS fix.
  useEffect(() => {
    const layer = inventoryMarkersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const localCoverUrls: string[] = [];
    for (const record of inventoryRecords) {
      const coordinates = getInventoryMapCoordinates(record);
      if (!coordinates) continue;
      const isSelected = record.id === selectedId;
      const localCover = record.foto_portada_blob;
      const coverUrl = localCover && localCover.size > 0 &&
        ['image/jpeg', 'image/png', 'image/webp'].includes(localCover.type) &&
        typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(localCover)
        : undefined;
      if (coverUrl) localCoverUrls.push(coverUrl);
      const marker = createInventoryMarker(record, coordinates, isSelected, coverUrl);
      marker.on('click', () => {
        selectEstablishment(record.id, {
          lat: coordinates[0],
          lng: coordinates[1],
          zoom: Math.max(Math.round(mapRef.current?.getZoom() ?? 12), 16),
        });
        onSelectInventory?.(record);
      });
      marker.on('mouseover', () => setHoveredId(record.id));
      marker.on('mouseout', () => setHoveredId(null));
      marker.addTo(layer);
    }
    return () => {
      layer.clearLayers();
      localCoverUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [inventoryRecords, selectedId, selectEstablishment, setHoveredId, onSelectInventory]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsNotice('Este navegador no soporta geolocalización.');
      return;
    }
    setLocating(true);
    setGpsNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setUserLocation(loc);
        mapRef.current?.flyTo([loc.lat, loc.lng], 16, { duration: 0.45 });
      },
      (err) => {
        setLocating(false);
        setGpsNotice(
          err.code === err.PERMISSION_DENIED
            ? 'Permiso de ubicación denegado.'
            : 'No fue posible obtener la ubicación actual.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  return (
    <div className={`relative h-full w-full select-none overflow-hidden ${hasBottomSheet ? '' : 'geo-map-no-sheet'}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Mapa interactivo de establecimientos y fichas de Medellín y Santa Elena"
      />

      {/* Top-Right Desktop/Tablet Action Bar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 z-[900] hidden justify-end md:flex">
        <div role="group" aria-label="Acciones del mapa" className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-end gap-1 rounded-xl border border-border-subtle bg-surface p-1 shadow-sm">
          {demoMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-ink-secondary">
              <Layers className="h-3.5 w-3.5 text-brand-cyan" />
              <span>Demo</span>
            </span>
          )}

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setSyncDrawerOpen(true)}
              className="geo-press inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-status-pending hover:bg-status-pending-bg"
            >
              <Clock className="h-4 w-4" />
              <span>{pendingCount} por enviar</span>
            </button>
          )}

          {authSession?.user.rol === 'administrador' ? (
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className="geo-press inline-flex min-h-[40px] min-w-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-primary hover:bg-muted"
            >
              <ShieldCheck className="h-4 w-4 text-accent" />
              <span>Administración</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="geo-press inline-flex min-h-11 min-w-0 items-center rounded-lg px-3 text-sm font-medium text-ink-secondary hover:bg-muted hover:text-ink-primary"
            >
              <span className="max-w-24 truncate lg:max-w-44">{authSession ? authSession.user.nombre : 'Acceso'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            aria-label="Registrar punto"
            className="geo-press inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:opacity-95"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Registrar punto</span>
          </button>
        </div>
      </div>

      {/* Tile offline notice */}
      {tileError && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-[900] -translate-x-1/2 md:top-20">
          <div className="flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink-secondary shadow-float">
            <WifiOff className="h-3.5 w-3.5 text-status-offline" />
            <span>Mapa base no disponible o parcial. Puedes seguir registrando.</span>
          </div>
        </div>
      )}

      {/* GPS error toast (positioned away from right controls on mobile & desktop) */}
      {gpsNotice && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-[900] w-[calc(100%-24px)] max-w-sm -translate-x-1/2 md:top-20">
          <div className="pointer-events-auto rounded-xl border border-status-error/25 bg-status-error-bg px-3.5 py-2 text-center text-xs font-semibold text-status-error shadow-float">
            {gpsNotice}
          </div>
        </div>
      )}

      {/* Floating Map Controls (Bottom-Right on Desktop, above sheet on Mobile) */}
      <div
        className={`geo-map-controls pointer-events-none absolute right-3 z-[1010] flex flex-col items-end gap-2 md:bottom-8 md:right-4 ${
          hasBottomSheet
            ? 'bottom-[calc(152px+var(--safe-bottom))]'
            : 'bottom-[calc(16px+var(--safe-bottom))]'
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border-subtle bg-surface p-0.5 shadow-float">
          <button
            type="button"
            onClick={() => setTerritoryVisible((visible) => !visible)}
            aria-label="Límites territoriales"
            aria-pressed={territoryVisible}
            className={`geo-press flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${
              territoryVisible
                ? 'bg-accent-soft text-accent ring-1 ring-brand-cyan/40 hover:bg-muted'
                : 'text-ink-secondary hover:bg-muted'
            }`}
          >
            <Layers aria-hidden="true" className="h-4 w-4 text-brand-cyan" />
            <span>Capas</span>
          </button>
        </div>

        {territory.isLoading && (
          <span role="status" className="rounded-full bg-surface px-2.5 py-1 text-xs text-ink-secondary shadow-float">
            Cargando límites…
          </span>
        )}
        {territory.error && (
          <button
            type="button"
            onClick={territory.retry}
            className="pointer-events-auto max-w-44 rounded-xl bg-surface px-2.5 py-1 text-right text-xs font-semibold text-status-error shadow-float"
          >
            Límites no disponibles · Reintentar
          </button>
        )}

        <div className="geo-map-controls-zoom pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-border-subtle/80 bg-surface shadow-float">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Acercar mapa"
            className="flex h-11 w-11 items-center justify-center border-b border-border-subtle text-ink-primary transition hover:bg-accent-soft hover:text-accent"
          >
            <Plus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Alejar mapa"
            className="flex h-11 w-11 items-center justify-center text-ink-primary transition hover:bg-accent-soft hover:text-accent"
          >
            <Minus className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          aria-label="Centrar en mi ubicación actual"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center geo-press rounded-xl border border-border-subtle/80 bg-surface text-ink-primary shadow-float hover:bg-accent-soft hover:text-accent disabled:opacity-60"
        >
          <Crosshair className={`h-5 w-5 ${locating ? 'animate-spin text-brand-cyan' : ''}`} />
        </button>

        {/* Mobile-only Primary FAB */}
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          aria-label="Registrar punto"
          className="geo-map-controls-fab pointer-events-auto flex h-12 items-center gap-1.5 geo-press rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-float hover:opacity-95 md:hidden"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Registrar punto</span>
        </button>

        <div className="hidden rounded-full border border-border-subtle/80 bg-surface px-3 py-1 text-xs font-semibold text-ink-secondary shadow-float tabular-nums md:block">
          Zoom {zoom}
        </div>
      </div>
    </div>
  );
}
