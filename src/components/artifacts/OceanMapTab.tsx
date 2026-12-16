import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Box, ChevronDown, ChevronUp, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../data/maritimeZones';
import { ArtifactBundle, ThemeMode, WmsOverlayId } from '../../data/types';
import { SamudraColorScaleBar } from '../charts/OceanChartPrimitives';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface OceanMapTabProps {
  artifact: ArtifactBundle;
  theme: ThemeMode;
  active: boolean;
  onSelectHarbor?: (harborName: string) => void;
}

const WMS_OVERLAYS: Array<{
  id: WmsOverlayId;
  label: string;
  provider?: 'incois' | 'gibs';
  layers?: string;
}> = [
  { id: 'off', label: 'Off' },
  {
    id: 'incois_pfz',
    label: 'Fishing Zones',
    provider: 'incois',
    layers: 'PFZ_Automation:pfzlines',
  },
  {
    id: 'incois_chl',
    label: 'Plankton (INCOIS)',
    provider: 'incois',
    layers: 'PFZ-TUNA-SST-CHL:chl',
  },
  {
    id: 'incois_sst',
    label: 'Water Temp',
    provider: 'incois',
    layers: 'PFZ-TUNA-SST-CHL:sst',
  },
  {
    id: 'incois_bathymetry',
    label: 'Sea Depth',
    provider: 'incois',
    layers: 'PFZ_Bathymetry:bathymetry',
  },
  {
    id: 'incois_landing',
    label: 'Landing Ports',
    provider: 'incois',
    layers: 'PFZ_LandingCentres:LandingCenters_29Apr2024',
  },
  {
    id: 'gibs_sst',
    label: 'Water Temp (NASA 1km)',
    provider: 'gibs',
    layers: 'GHRSST_L4_MUR_Sea_Surface_Temperature',
  },
  {
    id: 'gibs_chl',
    label: 'Plankton (NASA)',
    provider: 'gibs',
    layers: 'VIIRS_NOAA20_Chlorophyll_a',
  },
];

const OVERLAY_LEGENDS: Partial<
  Record<
    WmsOverlayId,
    { title: string; stops: Array<{ color: string; label: string }> }
  >
> = {
  incois_chl: {
    title: 'INCOIS Chlorophyll-a (mg/m³)',
    stops: [
      { color: '#1D4ED8', label: '0.05' },
      { color: '#0891B2', label: '0.2' },
      { color: '#059669', label: '0.5' },
      { color: '#CA8A04', label: '1.5' },
      { color: '#DC2626', label: '5.0+' },
    ],
  },
  incois_sst: {
    title: 'INCOIS Sea Surface Temp (°C)',
    stops: [
      { color: '#1E40AF', label: '24°C' },
      { color: '#0284C7', label: '26°C' },
      { color: '#10B981', label: '28°C' },
      { color: '#F59E0B', label: '30°C' },
      { color: '#DC2626', label: '32°C+' },
    ],
  },
  incois_bathymetry: {
    title: 'INCOIS Shelf Bathymetry Depth (m)',
    stops: [
      { color: '#7DD3FC', label: '0–20m' },
      { color: '#0284C7', label: '50m' },
      { color: '#1D4ED8', label: '200m' },
      { color: '#1E3A8A', label: '1000m' },
      { color: '#0F172A', label: '2000m+' },
    ],
  },
  gibs_sst: {
    title: 'NASA MUR 1km Sea Surface Temp (°C)',
    stops: [
      { color: '#1E40AF', label: '24°C' },
      { color: '#0284C7', label: '26°C' },
      { color: '#10B981', label: '28°C' },
      { color: '#F59E0B', label: '30°C' },
      { color: '#DC2626', label: '32°C+' },
    ],
  },
  gibs_chl: {
    title: 'NASA VIIRS Ocean Color Chl-a (mg/m³)',
    stops: [
      { color: '#1E3A8A', label: '0.03' },
      { color: '#0284C7', label: '0.15' },
      { color: '#10B981', label: '0.5' },
      { color: '#EAB308', label: '2.0' },
      { color: '#EF4444', label: '10+' },
    ],
  },
};

const LIGHT_STYLE = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
const DARK_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

function buildImblGeoJson() {
  return {
    type: 'FeatureCollection' as const,
    features: IMBL_SEGMENTS.map((seg) => ({
      type: 'Feature' as const,
      properties: { id: seg.id, name: seg.name, countryPair: seg.countryPair },
      geometry: { type: 'LineString' as const, coordinates: seg.coordinates },
    })),
  };
}

function buildMpaGeoJson() {
  return {
    type: 'FeatureCollection' as const,
    features: MARINE_PROTECTED_AREAS.map((mpa) => ({
      type: 'Feature' as const,
      properties: {
        id: mpa.id,
        name: mpa.name,
        restriction: mpa.restriction,
        seasonNote: mpa.seasonNote,
      },
      geometry: { type: 'Polygon' as const, coordinates: [mpa.polygon] },
    })),
  };
}

function buildHarborsGeoJson(activeHarborId: string) {
  return {
    type: 'FeatureCollection' as const,
    features: INDIAN_HARBORS.map((h) => ({
      type: 'Feature' as const,
      properties: {
        id: h.id,
        name: h.name,
        state: h.state,
        basin: h.basin,
        active: h.id === activeHarborId ? 1 : 0,
      },
      geometry: { type: 'Point' as const, coordinates: [h.lon, h.lat] },
    })),
  };
}

function buildPfzGeoJson(artifact: ArtifactBundle) {
  return {
    type: 'FeatureCollection' as const,
    features: artifact.eo.pfzZones.map((z) => ({
      type: 'Feature' as const,
      properties: {
        id: z.id,
        rank: z.rank,
        name: z.name,
        isOfficial: z.isOfficialPfzAdvisory ? 1 : 0,
        advisoryNote: z.advisoryStatusNote ?? '',
        sstC: z.sstC,
        chl: z.chlorophyllMgM3,
        distKm: z.distanceKm,
        distNm: z.distanceNm,
        bearing: z.bearingCompass,
        species: z.targetSpecies.join(', '),
        confidence: z.confidencePct,
        hazardOverlap: z.hazardOverlap ? 1 : 0,
        sensorSource: z.sensorSource,
      },
      geometry: { type: 'Point' as const, coordinates: [z.lon, z.lat] },
    })),
  };
}

function buildCyclonesGeoJson(artifact: ArtifactBundle) {
  const storms = artifact.marine.activeCyclones ?? [];
  return {
    type: 'FeatureCollection' as const,
    features: storms.map((c) => ({
      type: 'Feature' as const,
      properties: {
        id: c.id,
        name: c.name,
        alertLevel: c.alertLevel,
        distanceKm: c.distanceKm,
        description: c.description,
      },
      geometry: { type: 'Point' as const, coordinates: [c.lon, c.lat] },
    })),
  };
}

function buildRouteGeoJson(artifact: ArtifactBundle) {
  return {
    type: 'FeatureCollection' as const,
    features: [artifact.route.geojson],
  };
}

function buildVesselPointGeoJson(coord: [number, number]) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: coord },
      },
    ],
  };
}

export const OceanMapTab: React.FC<OceanMapTabProps> = ({
  artifact,
  theme,
  active,
  onSelectHarbor,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const currentStyleRef = useRef<string>(theme === 'dark' ? DARK_STYLE : LIGHT_STYLE);
  const artifactRef = useRef<ArtifactBundle>(artifact);
  const themeRef = useRef<ThemeMode>(theme);
  const replayRafRef = useRef<number | null>(null);

  const [is3dTilt, setIs3dTilt] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayProgress, setReplayProgress] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [wmsOverlay, setWmsOverlay] = useState<WmsOverlayId>(
    artifact.defaultWmsOverlay ?? 'incois_pfz',
  );
  const [wmsError, setWmsError] = useState<string | null>(null);
  const wmsOverlayRef = useRef<WmsOverlayId>(wmsOverlay);

  artifactRef.current = artifact;
  themeRef.current = theme;
  wmsOverlayRef.current = wmsOverlay;

  const findOceanBeforeLayerId = (map: maplibregl.Map): string | undefined => {
    const layers = map.getStyle()?.layers ?? [];
    const waterIdx = layers.findIndex((l) => l.id === 'water_shadow' || l.id === 'water');
    const searchFrom = waterIdx >= 0 ? layers.slice(waterIdx + 1) : layers;
    const target = searchFrom.find(
      (l) =>
        l.type === 'symbol' ||
        l.id.startsWith('aeroway') ||
        l.id.startsWith('tunnel_') ||
        l.id.startsWith('road_') ||
        l.id.startsWith('building') ||
        l.id.startsWith('waterway_label') ||
        l.id.startsWith('place_'),
    );
    if (target) return target.id;
    return map.getLayer('orca-mpa-fill') ? 'orca-mpa-fill' : undefined;
  };

  const syncWmsRasterOverlay = (map: maplibregl.Map, overlayId: WmsOverlayId) => {
    setWmsError(null);
    if (map.getLayer('orca-wms-layer')) {
      map.removeLayer('orca-wms-layer');
    }
    if (map.getSource('orca-wms-source')) {
      map.removeSource('orca-wms-source');
    }

    const cfg = WMS_OVERLAYS.find((o) => o.id === overlayId);
    if (!cfg || cfg.id === 'off' || !cfg.provider || !cfg.layers) return;

    if (overlayId === 'gibs_chl' && artifactRef.current.eo.opticalDegraded) {
      setWmsError('Note: Coast may be partially cloud-masked; missing pixels preserved honestly.');
    }

    const tileUrl = `${window.location.origin}/api/eo/wms?provider=${encodeURIComponent(
      cfg.provider,
    )}&layers=${encodeURIComponent(cfg.layers)}&width=512&bbox={bbox-epsg-3857}`;

    map.addSource('orca-wms-source', {
      type: 'raster',
      tiles: [tileUrl],
      tileSize: 512,
      minzoom: 3,
      maxzoom: 10,
    });

    const beforeLayerId = findOceanBeforeLayerId(map);
    map.addLayer(
      {
        id: 'orca-wms-layer',
        type: 'raster',
        source: 'orca-wms-source',
        paint: {
          'raster-opacity': overlayId === 'incois_pfz' || overlayId === 'incois_landing' ? 0.9 : 0.62,
          'raster-resampling': 'linear',
          'raster-fade-duration': 140,
        },
      },
      beforeLayerId,
    );
  };

  const syncDataLayers = (map: maplibregl.Map) => {
    const art = artifactRef.current;
    const isDark = themeRef.current === 'dark';

    const coral = isDark ? '#F08A6C' : '#D95D39';
    const cerulean = isDark ? '#38BDF8' : '#0273B6';
    const emerald = isDark ? '#34D399' : '#0B7A5F';
    const amber = isDark ? '#FBBF24' : '#D97706';

    const ensureSource = (id: string, data: Parameters<maplibregl.GeoJSONSource['setData']>[0]) => {
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
      } else {
        map.addSource(id, { type: 'geojson', data });
      }
    };

    ensureSource('orca-mpa', buildMpaGeoJson());
    ensureSource('orca-imbl', buildImblGeoJson());
    ensureSource('orca-route', buildRouteGeoJson(art));
    ensureSource('orca-harbors', buildHarborsGeoJson(art.harbor.id));
    ensureSource('orca-pfz', buildPfzGeoJson(art));
    ensureSource('orca-cyclones', buildCyclonesGeoJson(art));
    ensureSource(
      'orca-vessel',
      buildVesselPointGeoJson(art.route.waypoints[0] ?? [art.harbor.lon, art.harbor.lat]),
    );

    if (!map.getLayer('orca-mpa-fill')) {
      map.addLayer({
        id: 'orca-mpa-fill',
        type: 'fill',
        source: 'orca-mpa',
        paint: {
          'fill-color': amber,
          'fill-opacity': isDark ? 0.2 : 0.16,
        },
      });
      map.addLayer({
        id: 'orca-mpa-outline',
        type: 'line',
        source: 'orca-mpa',
        paint: {
          'line-color': amber,
          'line-width': 1.5,
          'line-dasharray': [3, 2],
        },
      });
    }

    if (!map.getLayer('orca-imbl-line')) {
      map.addLayer({
        id: 'orca-imbl-line',
        type: 'line',
        source: 'orca-imbl',
        paint: {
          'line-color': coral,
          'line-width': 2.5,
          'line-dasharray': [5, 3],
        },
      });
    }

    const showRoute = Boolean(art.showRoute);
    const routeColor = art.route.isFallbackRoute
      ? '#F59E0B'
      : art.route.routeBlockedByHazard
        ? '#EF4444'
        : cerulean;
    const routeDash = art.route.isFallbackRoute ? [4, 3] : [1, 0];

    if (!map.getLayer('orca-route-line')) {
      map.addLayer({
        id: 'orca-route-line',
        type: 'line',
        source: 'orca-route',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
          visibility: showRoute ? 'visible' : 'none',
        },
        paint: {
          'line-color': routeColor,
          'line-width': 3.5,
          'line-opacity': 0.92,
          'line-dasharray': routeDash,
        },
      });
    } else {
      map.setLayoutProperty('orca-route-line', 'visibility', showRoute ? 'visible' : 'none');
      map.setPaintProperty('orca-route-line', 'line-color', routeColor);
      map.setPaintProperty('orca-route-line', 'line-dasharray', routeDash);
    }

    if (!map.getLayer('orca-pfz-circle')) {
      map.addLayer({
        id: 'orca-pfz-circle',
        type: 'circle',
        source: 'orca-pfz',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'rank'], 1], 10, 7.5],
          'circle-color': ['case', ['==', ['get', 'hazardOverlap'], 1], '#EF4444', emerald],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.92,
        },
      });
    }

    if (!map.getLayer('orca-cyclones-circle')) {
      map.addLayer({
        id: 'orca-cyclones-circle',
        type: 'circle',
        source: 'orca-cyclones',
        paint: {
          'circle-radius': 12,
          'circle-color': '#DC2626',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#FEF2F2',
          'circle-opacity': 0.9,
        },
      });
    }

    if (!map.getLayer('orca-harbors-circle')) {
      map.addLayer({
        id: 'orca-harbors-circle',
        type: 'circle',
        source: 'orca-harbors',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], 1], 8.5, 5.5],
          'circle-color': ['case', ['==', ['get', 'active'], 1], cerulean, '#0F223E'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getLayer('orca-vessel-dot')) {
      map.addLayer({
        id: 'orca-vessel-dot',
        type: 'circle',
        source: 'orca-vessel',
        layout: {
          visibility: showRoute ? 'visible' : 'none',
        },
        paint: {
          'circle-radius': 7,
          'circle-color': coral,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    } else {
      map.setLayoutProperty('orca-vessel-dot', 'visibility', showRoute ? 'visible' : 'none');
    }

    syncWmsRasterOverlay(map, wmsOverlayRef.current);
  };

  const fitToActiveArtifact = (map: maplibregl.Map, art: ArtifactBundle) => {
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([art.harbor.lon, art.harbor.lat]);
    art.eo.pfzZones.forEach((z) => bounds.extend([z.lon, z.lat]));
    if (art.showRoute) {
      art.route.waypoints.forEach((pt) => bounds.extend(pt));
    }
    if (art.geofence.driftPoint) {
      bounds.extend([art.geofence.driftPoint.lon, art.geofence.driftPoint.lat]);
    }
    map.fitBounds(bounds, { padding: 72, maxZoom: 10.2, duration: 600 });
  };

  // Initialize ONE persistent MapLibre instance
  useEffect(() => {
    if (!containerRef.current) return;

    const initialStyle = themeRef.current === 'dark' ? DARK_STYLE : LIGHT_STYLE;
    currentStyleRef.current = initialStyle;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: initialStyle,
      center: [artifactRef.current.harbor.lon, artifactRef.current.harbor.lat],
      zoom: 8.5,
      pitch: 0,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

    map.on('style.load', () => {
      syncDataLayers(map);
      fitToActiveArtifact(map, artifactRef.current);
    });

    map.on('error', (ev: { sourceId?: string; error?: { message?: string } }) => {
      if (ev?.sourceId === 'orca-wms-source') {
        const label = WMS_OVERLAYS.find((o) => o.id === wmsOverlayRef.current)?.label ?? 'Overlay';
        setWmsError(`${label} raster layer unavailable from upstream provider.`);
      }
    });

    // Clickable EO Shelf Sample / PFZ popup
    map.on('click', 'orca-pfz-circle', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates as [number, number];
      const p = f.properties;
      const sstText =
        p.sstC !== null && p.sstC !== undefined && p.sstC !== 'null'
          ? `${Number(p.sstC).toFixed(1)}°C`
          : 'Unavailable';
      const chlText =
        p.chl !== null && p.chl !== undefined && p.chl !== 'null'
          ? `${Number(p.chl).toFixed(2)} mg/m³`
          : 'Masked / Null';
      const title = p.isOfficial === 1 ? `INCOIS PFZ #${p.rank}: ${p.name}` : `Shelf EO Sample #${p.rank}: ${p.name}`;
      new maplibregl.Popup({ offset: 14 })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45;min-width:215px">
            <div style="font-weight:600;margin-bottom:4px">${title}</div>
            <div>SST: <strong>${sstText}</strong> · Chl-a: <strong>${chlText}</strong></div>
            <div>Range: <strong>${p.distKm} km (${p.distNm} NM)</strong> ${p.bearing}</div>
            <div>Source: ${p.sensorSource}</div>
            ${p.advisoryNote ? `<div style="opacity:0.75;margin-top:3px">${p.advisoryNote}</div>` : ''}
          </div>`,
        )
        .addTo(map);
    });

    // Clickable Cyclone popup
    map.on('click', 'orca-cyclones-circle', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates as [number, number];
      const p = f.properties;
      new maplibregl.Popup({ offset: 14 })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45;max-width:220px">
            <div style="font-weight:600;color:#DC2626">${p.alertLevel} Cyclone: ${p.name}</div>
            <div style="margin-top:3px">${p.distanceKm} km from harbor</div>
            <div style="opacity:0.8;margin-top:2px">${p.description}</div>
          </div>`,
        )
        .addTo(map);
    });

    // Clickable Harbor popup
    map.on('click', 'orca-harbors-circle', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates as [number, number];
      const p = f.properties;
      new maplibregl.Popup({ offset: 12 })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45">
            <div style="font-weight:600">${p.name} Fishing Harbor</div>
            <div style="opacity:0.8">${p.state} · ${p.basin}</div>
          </div>`,
        )
        .addTo(map);
      if (onSelectHarbor && typeof p.name === 'string') {
        onSelectHarbor(p.name);
      }
    });

    // Clickable MPA popup
    map.on('click', 'orca-mpa-fill', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties) return;
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45;max-width:220px">
            <div style="font-weight:600;color:#D97706">Protected Zone: ${f.properties.name}</div>
            <div style="margin-top:3px">${f.properties.restriction}</div>
            <div style="opacity:0.75;margin-top:3px">${f.properties.seasonNote}</div>
          </div>`,
        )
        .addTo(map);
    });

    ['orca-pfz-circle', 'orca-harbors-circle', 'orca-mpa-fill', 'orca-cyclones-circle'].forEach(
      (layer) => {
        map.on('mouseenter', layer, () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', layer, () => {
          map.getCanvas().style.cursor = '';
        });
      },
    );

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Synchronize basemap on Light <-> Dark theme toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = theme === 'dark' ? DARK_STYLE : LIGHT_STYLE;
    if (currentStyleRef.current !== nextStyle) {
      currentStyleRef.current = nextStyle;
      map.setStyle(nextStyle);
    }
  }, [theme]);

  // Update GeoJSON data & default WMS overlay whenever active artifact changes
  useEffect(() => {
    const nextOverlay = artifact.defaultWmsOverlay ?? 'incois_pfz';
    setWmsOverlay(nextOverlay);
    wmsOverlayRef.current = nextOverlay;

    const map = mapRef.current;
    if (!map) return;
    setIsReplaying(false);
    setReplayProgress(0);
    if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);

    if (map.isStyleLoaded()) {
      syncDataLayers(map);
      fitToActiveArtifact(map, artifact);
    }
  }, [artifact]);

  // Update live WMS raster overlay when toggled
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    syncWmsRasterOverlay(map, wmsOverlay);
  }, [wmsOverlay]);

  // Ensure crisp resize when switching back to Map tab
  useEffect(() => {
    if (active && mapRef.current) {
      window.setTimeout(() => mapRef.current?.resize(), 60);
    }
  }, [active]);

  // Animated vessel playback along A* waypoints
  useEffect(() => {
    if (!isReplaying) {
      if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);
      return;
    }
    const pts = artifact.route.waypoints;
    if (pts.length < 2) {
      setIsReplaying(false);
      return;
    }

    const durationMs = 5600;
    const initialProgress = Math.max(0, Math.min(1, replayProgress));
    let startTime: number | null = null;

    const step = (now: number) => {
      if (startTime === null) {
        startTime = now - initialProgress * durationMs;
      }
      const t = Math.max(0, Math.min(1, (now - startTime) / durationMs));
      setReplayProgress(t);

      const segFloat = t * (pts.length - 1);
      const idx = Math.max(0, Math.min(pts.length - 2, Math.floor(segFloat)));
      const p0 = pts[idx];
      const p1 = pts[idx + 1];
      if (!p0 || !p1) {
        setIsReplaying(false);
        return;
      }
      const frac = Math.max(0, Math.min(1, segFloat - idx));
      const lon = p0[0] + (p1[0] - p0[0]) * frac;
      const lat = p0[1] + (p1[1] - p0[1]) * frac;

      const src = mapRef.current?.getSource('orca-vessel') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(buildVesselPointGeoJson([lon, lat]));
      }

      if (t < 1) {
        replayRafRef.current = requestAnimationFrame(step);
      } else {
        setIsReplaying(false);
      }
    };

    replayRafRef.current = requestAnimationFrame(step);
    return () => {
      if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);
    };
  }, [isReplaying, artifact]);

  const handleToggleTilt = () => {
    const next = !is3dTilt;
    setIs3dTilt(next);
    mapRef.current?.easeTo({
      pitch: next ? 52 : 0,
      bearing: next ? -18 : 0,
      duration: 600,
    });
  };

  const handleReplayToggle = () => {
    if (isReplaying) {
      setIsReplaying(false);
    } else {
      if (replayProgress >= 0.99) setReplayProgress(0);
      setIsReplaying(true);
    }
  };

  const handleRecenter = () => {
    if (mapRef.current) fitToActiveArtifact(mapRef.current, artifact);
  };

  const activeLegend = OVERLAY_LEGENDS[wmsOverlay];
  const activeOverlayCfg = WMS_OVERLAYS.find((o) => o.id === wmsOverlay);
  const activeOverlayLabel = activeOverlayCfg?.label ?? 'Off';
  const overlayAttribution =
    activeOverlayCfg?.provider === 'incois'
      ? 'Source: INCOIS GeoServer WMS'
      : activeOverlayCfg?.provider === 'gibs'
        ? 'Source: NASA GIBS Worldview WMS'
        : 'Base maritime geography';

  const showRoute = Boolean(artifact.showRoute);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Minimalist Top-Left Interactive Layer Control */}
      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-64px)] space-y-2 pointer-events-auto">
        <div className="orca-webgl-hud rounded-xl px-3 py-2 text-[11px] text-[var(--orca-ink)] flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 font-medium cursor-pointer hover:text-[var(--orca-cerulean)] transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />
            <span>Overlay: {activeOverlayLabel}</span>
            {layersOpen ? (
              <ChevronUp className="w-3 h-3 text-[var(--orca-muted)]" />
            ) : (
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)]" />
            )}
          </button>

          <span aria-hidden="true" className="text-[var(--orca-muted)] hidden sm:inline">·</span>

          <div className="hidden sm:flex items-center gap-2.5 text-[10.5px] text-[var(--orca-muted)]">
            {showRoute && (
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-2.5 border-t-2 ${
                    artifact.route.isFallbackRoute
                      ? 'border-dashed border-amber-500'
                      : artifact.route.routeBlockedByHazard
                        ? 'border-rose-500'
                        : 'border-[#0273B6] dark:border-[#38BDF8]'
                  }`}
                />
                {artifact.route.isFallbackRoute
                  ? 'Unverified Fallback'
                  : artifact.route.routeBlockedByHazard
                    ? 'Hazard Blocked'
                    : 'Verified A* Route'}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 border-t-2 border-dashed border-[#D95D39]" />
              Sea Border (IMBL)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-amber-500/60" />
              Protected Area (MPA)
            </span>
          </div>
        </div>

        {/* Source Attribution & Route/Layer Status Notices */}
        <div className="orca-webgl-hud rounded-lg px-2.5 py-1 text-[10px] font-mono-data text-[var(--orca-muted)] inline-block">
          {overlayAttribution}
        </div>

        {wmsError && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/90 text-amber-100 px-2.5 py-1.5 text-[11px] max-w-[340px]">
            {wmsError}
          </div>
        )}

        {showRoute && (artifact.route.isFallbackRoute || artifact.route.routeBlockedByHazard) && (
          <div className="rounded-lg border border-rose-500/50 bg-rose-950/90 text-rose-100 px-2.5 py-1.5 text-[11px] max-w-[360px]">
            <strong>
              {artifact.route.isFallbackRoute
                ? 'UNVERIFIED FALLBACK ROUTE:'
                : 'ROUTE SUSPENDED / HAZARD BLOCKED:'}
            </strong>{' '}
            {artifact.route.fallbackReason ??
              'Hazard or cyclone overlap prevents clearing safe passage.'}
          </div>
        )}

        {showRoute && (
          <div className="orca-webgl-hud rounded-lg px-2.5 py-1 text-[10px] text-[var(--orca-muted)] max-w-[360px]">
            Disclaimer: Route avoids currently encoded IMBL/MPA polygons only; verify official NOTAMs/Sagar Vani advisories before departure.
          </div>
        )}

        {layersOpen && (
          <div className="orca-webgl-hud rounded-xl p-2.5 text-[11px] space-y-2 max-w-[360px]">
            <div className="flex flex-wrap gap-1">
              {WMS_OVERLAYS.map((ov) => {
                const activeOv = wmsOverlay === ov.id;
                return (
                  <button
                    key={ov.id}
                    type="button"
                    onClick={() => {
                      setWmsOverlay(ov.id);
                      setLayersOpen(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                      activeOv
                        ? 'bg-[var(--orca-cerulean)] text-white'
                        : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]'
                    }`}
                  >
                    {ov.label}
                  </button>
                );
              })}
            </div>
            {activeLegend && (
              <div className="pt-1.5 border-t border-[var(--orca-glass-border)]">
                <SamudraColorScaleBar title={activeLegend.title} stops={activeLegend.stops} />
              </div>
            )}
          </div>
        )}

        {!layersOpen && activeLegend && (
          <div className="orca-webgl-hud rounded-xl px-3 py-1.5 max-w-[260px]">
            <SamudraColorScaleBar title={activeLegend.title} stops={activeLegend.stops} />
          </div>
        )}
      </div>

      {/* Bottom Interactive Control Dock */}
      <div className="orca-webgl-hud absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl px-3 py-1.5 flex items-center gap-2 max-w-[94%] z-10">
        {showRoute && (
          <button
            type="button"
            onClick={handleReplayToggle}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--orca-cerulean)] text-white hover:brightness-110 transition cursor-pointer whitespace-nowrap"
          >
            {isReplaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isReplaying ? 'Pause' : 'Replay'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleToggleTilt}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
            is3dTilt
              ? 'bg-[var(--orca-ink)] text-[var(--orca-canvas)]'
              : 'text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]'
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          <span>3D Tilt</span>
        </button>

        <button
          type="button"
          onClick={handleRecenter}
          title="Recenter map"
          className="p-1.5 rounded-lg text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[var(--orca-glass-border)] text-[11px] font-mono-data text-[var(--orca-muted)] whitespace-nowrap">
          {showRoute && (
            <>
              <span>{artifact.route.distanceKm} km</span>
              <span>·</span>
              <span>{artifact.route.etaHours}h</span>
              <span>·</span>
            </>
          )}
          <span>Border {artifact.geofence.nearestImblDistanceKm} km</span>
        </div>
      </div>
    </div>
  );
};
