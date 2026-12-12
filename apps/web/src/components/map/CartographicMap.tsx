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
      return '#9A5B00';
    case 'syncing':
      return '#18578A';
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
    width: ${thumbSize}px; height: ${thumbSize}px; border-radius: 6px; overflow: hidden;
    border: 2.5px solid ${isSelected ? '#0B5D4B' : '#FFFFFF'};
    background: ${isSelected ? '#0B5D4B' : '#EEF1EC'};
    box-shadow: 0 3px 10px rgba(17, 28, 24, 0.25), 0 0 0 1px rgba(17, 28, 24, 0.12);
    display: flex; align-items: center; justify-content: center;
    position: relative;
  `;

  const buildFallback = () => {
    frame.innerHTML = '';
    const fb = document.createElement('div');
    fb.style.cssText = `
      width: 100%; height: 100%;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      background: ${isSelected ? '#0B5D4B' : '#E3F1EC'};
      color: ${isSelected ? '#FFFFFF' : '#0B5D4B'};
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
    border-top: 7px solid ${isSelected ? '#0B5D4B' : '#FFFFFF'};
    filter: drop-shadow(0 1px 1px rgba(17,28,24,0.22));
  `;

  pinCol.appendChild(frame);
  if (est.sync_state !== 'synced') pinCol.appendChild(statusDot);
  pinCol.appendChild(pointer);
  root.appendChild(pinCol);

  if (showLabel) {
    const label = document.createElement('div');
    label.style.cssText = `
      max-width: min(172px, 38vw);
      padding: 5px 8px;
      border-radius: 4px;
      background: ${isSelected ? '#0B5D4B' : 'rgba(255, 255, 255, 0.96)'};
      color: ${isSelected ? '#FFFFFF' : '#111C18'};
      border: 1px solid ${isSelected ? '#084739' : 'rgba(17, 28, 24, 0.14)'};
      box-shadow: 0 2px 8px rgba(17, 28, 24, 0.14);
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
    background: #0B5D4B; color: #FFFFFF;
    border: 3px solid #FFFFFF;
    box-shadow: 0 3px 10px rgba(17, 28, 24, 0.28);
    display: flex; align-items: center; justify-content: center;
    font-variant-numeric: tabular-nums; font-weight: 600; font-size: 13px;
    cursor: pointer;
  `;
  el.textContent = String(count);
  return el;
}

interface CartographicMapProps {
  establishments: PublicEstablishment[];
  pendingCount: number;
  demoMode: boolean;
  comunaCodigo: string;
  barrioCodigo: string;
}

export function CartographicMap({
  establishments,
  pendingCount,
  demoMode,
  comunaCodigo,
  barrioCodigo,
}: CartographicMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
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
    const userLayer = L.layerGroup().addTo(map);

    const syncViewport = () => {
      setZoom(Math.round(map.getZoom()));
      setBoundsNonce((n) => n + 1);
    };

    map.on('moveend zoomend', syncViewport);

    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    userLayerRef.current = userLayer;

    // Force initial bounds calculation
    setTimeout(syncViewport, 50);

    return () => {
      map.off();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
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
      color: '#0B5D4B',
      fillColor: '#0B5D4B',
      fillOpacity: 0.12,
      weight: 1.5,
    }).addTo(layer);

    L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#0B5D4B',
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
    <div className="relative h-full w-full select-none overflow-hidden">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Mapa interactivo de establecimientos de Medellín y Santa Elena"
      />

      {/* Top-Right Desktop/Tablet Action Bar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 z-[900] hidden justify-end md:flex">
        <div role="group" aria-label="Acciones del mapa" className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-end gap-1 rounded-lg bg-surface p-1 shadow-float">
          {demoMode && (
            <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-ink-secondary">
              <Layers className="h-3.5 w-3.5" />
              <span>Demo</span>
            </span>
          )}

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setSyncDrawerOpen(true)}
              className="geo-press inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm font-semibold text-status-pending hover:bg-status-pending-bg"
            >
              <Clock className="h-4 w-4" />
              <span>{pendingCount} por enviar</span>
            </button>
          )}

          {authSession?.user.rol === 'administrador' ? (
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className="geo-press inline-flex min-h-[40px] min-w-0 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-ink-primary hover:bg-muted"
            >
              <ShieldCheck className="h-4 w-4 text-accent" />
              <span>Administración</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="geo-press inline-flex min-h-[40px] min-w-0 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-ink-primary hover:bg-muted"
            >
              <ShieldCheck className="h-4 w-4 text-ink-secondary" />
              <span className="hidden max-w-44 truncate lg:inline">{authSession ? authSession.user.nombre : 'Acceso institucional'}</span>
              <span className="max-w-24 truncate lg:hidden">{authSession ? authSession.user.nombre : 'Acceso'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="geo-press inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-md bg-accent px-3 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline">Registrar establecimiento</span>
            <span className="lg:hidden">Registrar</span>
          </button>
        </div>
      </div>

      {/* Tile offline notice */}
      {tileError && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-[900] -translate-x-1/2 md:top-20">
          <div className="flex items-center gap-2 rounded-md bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary shadow-float">
            <WifiOff className="h-3.5 w-3.5 text-status-offline" />
            <span>Cartografía base parcial sin conexión</span>
          </div>
        </div>
      )}

      {/* GPS error toast */}
      {gpsNotice && (
        <div className="pointer-events-none absolute bottom-44 right-4 z-[900] md:bottom-28">
          <div className="pointer-events-auto rounded-xl border border-status-error/25 bg-status-error-bg px-3 py-2 text-xs font-semibold text-status-error shadow-float">
            {gpsNotice}
          </div>
        </div>
      )}

      {/* Floating Map Controls (Bottom-Right on Desktop, above sheet on Mobile) */}
      <div
        className="pointer-events-none absolute right-3 z-[1010] flex flex-col items-end gap-2 bottom-[calc(152px+var(--safe-bottom))] md:bottom-8 md:right-4"
      >
        <div className="pointer-events-auto rounded-md bg-surface p-0.5 shadow-float">
          <button
            type="button"
            onClick={() => setTerritoryVisible((visible) => !visible)}
            aria-label="Límites territoriales"
            aria-pressed={territoryVisible}
            className={`geo-press flex min-h-10 items-center gap-1.5 rounded px-2.5 text-xs font-semibold ${
              territoryVisible ? 'bg-accent-soft text-accent hover:bg-muted' : 'text-ink-secondary hover:bg-muted'
            }`}
          >
            <Layers aria-hidden="true" className="h-4 w-4" />
            <span>Límites</span>
          </button>
        </div>

        {territory.isLoading && (
          <span role="status" className="rounded-md bg-surface px-2 py-1 text-xs text-ink-secondary">
            Cargando límites…
          </span>
        )}
        {territory.error && (
          <button
            type="button"
            onClick={territory.retry}
            className="pointer-events-auto max-w-44 rounded-md bg-surface px-2 py-1 text-right text-xs font-semibold text-status-error shadow-float"
          >
            Límites no disponibles · Reintentar
          </button>
        )}

        <div className="pointer-events-auto flex flex-col rounded-md bg-surface shadow-float">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Acercar mapa"
            className="flex h-11 w-11 items-center justify-center border-b border-border-subtle text-ink-primary transition hover:bg-muted"
          >
            <Plus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Alejar mapa"
            className="flex h-11 w-11 items-center justify-center text-ink-primary transition hover:bg-muted"
          >
            <Minus className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          aria-label="Centrar en mi ubicación actual"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center geo-press rounded-md bg-surface text-ink-primary shadow-float hover:bg-muted disabled:opacity-60"
        >
          <Crosshair className={`h-5 w-5 ${locating ? 'animate-spin text-accent' : ''}`} />
        </button>

        {/* Mobile-only Primary FAB */}
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          aria-label="Registrar establecimiento"
          className="pointer-events-auto flex h-12 items-center gap-1.5 geo-press rounded-md bg-accent px-4 text-sm font-semibold text-white shadow-float hover:bg-accent-hover md:hidden"
        >
          <Plus className="h-4 w-4" />
          <span>Registrar</span>
        </button>

        <div className="hidden rounded-md bg-surface px-2.5 py-1 text-xs font-semibold text-ink-secondary shadow-float tabular-nums md:block">
          Zoom {zoom}
        </div>
      </div>
    </div>
  );
}
