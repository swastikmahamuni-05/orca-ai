import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../data/maritimeZones';
import { ArtifactBundle, Harbor, MapFocusMode, ThemeMode, WmsOverlayId } from '../../data/types';
import {
  distanceToPolygonEdgeKm,
  distanceToPolylineKm,
  haversineKm,
  isPointInPolygon,
} from '../../tools/geofence';
import { SamudraColorScaleBar } from '../charts/OceanChartPrimitives';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface OceanMapTabProps {
  artifact: ArtifactBundle;
  theme: ThemeMode;
  active: boolean;
  onSelectHarbor?: (harborName: string) => void;
}

type BasemapMode = 'auto' | 'dark' | 'satellite';
type PrimaryRasterId =
  | 'off'
  | 'incois_sst'
  | 'gibs_sst'
  | 'incois_chl'
  | 'gibs_chl'
  | 'incois_bathymetry';

interface StackLayerToggles {
  pfzVectors: boolean;
  pfzSectors: boolean;
  pfzMarkers: boolean;
  flowVectors: boolean;
  rangeRings: boolean;
  boundaries: boolean;
  landingPorts: boolean;
}

interface CursorTelemetry {
  lat: number;
  lon: number;
  distKm: number;
  distNm: number;
  bearingCompass: string;
}

interface PointProbeData {
  lat: number;
  lon: number;
  distanceKm: number | null;
  distanceNm: number | null;
  bearingDeg: number | null;
  bearingCompass: string | null;
  sstIncoisC: number | null;
  chlIncoisMgM3: number | null;
  sstModelC: number | null;
  waveHeightM: number | null;
  wavePeriodS: number | null;
  swellHeightM: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  windDirectionDeg: number | null;
  currentSpeedMs: number | null;
  currentDirectionDeg: number | null;
  cloudCoverPct: number | null;
  imblKm: number;
  mpaKm: number;
  insideMpa: boolean;
  sourceNote: string;
}

const RASTER_LAYERS: Array<{
  id: PrimaryRasterId;
  label: string;
  shortLabel: string;
  provider?: 'incois' | 'gibs';
  layers?: string;
}> = [
  {
    id: 'incois_sst',
    label: 'INCOIS Water Temp',
    shortLabel: 'INCOIS Water Temp',
    provider: 'incois',
    layers: 'PFZ-TUNA-SST-CHL:sst',
  },
  {
    id: 'incois_chl',
    label: 'INCOIS Plankton (Chl-a)',
    shortLabel: 'INCOIS Plankton',
    provider: 'incois',
    layers: 'PFZ-TUNA-SST-CHL:chl',
  },
  {
    id: 'incois_bathymetry',
    label: 'INCOIS Sea Depth',
    shortLabel: 'INCOIS Depth',
    provider: 'incois',
    layers: 'BathymteryImage:gebcobathymtery',
  },
  {
    id: 'gibs_sst',
    label: 'NASA Water Temp (1km)',
    shortLabel: 'NASA Temp',
    provider: 'gibs',
    layers: 'GHRSST_L4_MUR_Sea_Surface_Temperature',
  },
  {
    id: 'gibs_chl',
    label: 'NASA Plankton (Chl-a)',
    shortLabel: 'NASA Plankton',
    provider: 'gibs',
    layers: 'VIIRS_NOAA20_Chlorophyll_a',
  },
  { id: 'off', label: 'Off', shortLabel: 'Off' },
];

const OVERLAY_LEGENDS: Partial<
  Record<
    PrimaryRasterId,
    { title: string; stops: Array<{ color: string; label: string }> }
  >
> = {
  incois_chl: {
    title: 'Green Plankton Level (mg/m³)',
    stops: [
      { color: '#1D4ED8', label: '0.05' },
      { color: '#0891B2', label: '0.2' },
      { color: '#059669', label: '0.5' },
      { color: '#CA8A04', label: '1.5' },
      { color: '#DC2626', label: '5.0+' },
    ],
  },
  incois_sst: {
    title: 'Sea Water Temperature (°C)',
    stops: [
      { color: '#1E40AF', label: '24°C' },
      { color: '#0284C7', label: '26°C' },
      { color: '#10B981', label: '28°C' },
      { color: '#F59E0B', label: '30°C' },
      { color: '#DC2626', label: '32°C+' },
    ],
  },
  incois_bathymetry: {
    title: 'Sea Depth (m)',
    stops: [
      { color: '#7DD3FC', label: '0–20m' },
      { color: '#0284C7', label: '50m' },
      { color: '#1D4ED8', label: '200m' },
      { color: '#1E3A8A', label: '1000m' },
      { color: '#0F172A', label: '2000m+' },
    ],
  },
  gibs_sst: {
    title: 'NASA Water Temperature (°C)',
    stops: [
      { color: '#1E40AF', label: '24°C' },
      { color: '#0284C7', label: '26°C' },
      { color: '#10B981', label: '28°C' },
      { color: '#F59E0B', label: '30°C' },
      { color: '#DC2626', label: '32°C+' },
    ],
  },
  gibs_chl: {
    title: 'NASA Green Plankton (mg/m³)',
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
const SATELLITE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 17,
    },
    'carto-labels-overlay': {
      type: 'raster',
      tiles: ['https://basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 18,
    },
  },
  layers: [
    { id: 'esri-sat-base', type: 'raster', source: 'esri-world-imagery' },
    {
      id: 'carto-labels-overlay-layer',
      type: 'raster',
      source: 'carto-labels-overlay',
      paint: { 'raster-opacity': 0.85 },
    },
  ],
};

function resolveStyle(mode: BasemapMode, theme: ThemeMode): string | maplibregl.StyleSpecification {
  if (mode === 'satellite') return SATELLITE_STYLE;
  if (mode === 'dark') return DARK_STYLE;
  return theme === 'dark' ? DARK_STYLE : LIGHT_STYLE;
}

function mapDefaultRasterAndToggles(
  defaultOverlay?: WmsOverlayId,
  mapFocus?: MapFocusMode,
): {
  raster: PrimaryRasterId;
  pfzVectors: boolean;
  pfzSectors: boolean;
  pfzMarkers: boolean;
  flowVectors: boolean;
  rangeRings: boolean;
  boundaries: boolean;
  landingPorts: boolean;
} {
  if (defaultOverlay === 'incois_landing') {
    return {
      raster: 'incois_bathymetry',
      pfzVectors: true,
      pfzSectors: true,
      pfzMarkers: true,
      flowVectors: false,
      rangeRings: true,
      boundaries: true,
      landingPorts: true,
    };
  }
  if (mapFocus === 'pfz' || defaultOverlay === 'incois_pfz') {
    return {
      raster: 'incois_chl',
      pfzVectors: true,
      pfzSectors: true,
      pfzMarkers: true,
      flowVectors: true,
      rangeRings: true,
      boundaries: false,
      landingPorts: false,
    };
  }
  if (mapFocus === 'chl') {
    return {
      raster: defaultOverlay === 'gibs_chl' ? 'gibs_chl' : 'incois_chl',
      pfzVectors: true,
      pfzSectors: false,
      pfzMarkers: true,
      flowVectors: false,
      rangeRings: true,
      boundaries: false,
      landingPorts: false,
    };
  }
  if (mapFocus === 'sst') {
    return {
      raster: defaultOverlay === 'gibs_sst' ? 'gibs_sst' : 'incois_sst',
      pfzVectors: false,
      pfzSectors: false,
      pfzMarkers: true,
      flowVectors: true,
      rangeRings: true,
      boundaries: false,
      landingPorts: false,
    };
  }
  if (mapFocus === 'borders') {
    return {
      raster: 'incois_bathymetry',
      pfzVectors: false,
      pfzSectors: true,
      pfzMarkers: false,
      flowVectors: false,
      rangeRings: true,
      boundaries: true,
      landingPorts: false,
    };
  }
  if (mapFocus === 'route') {
    return {
      raster: 'incois_bathymetry',
      pfzVectors: false,
      pfzSectors: false,
      pfzMarkers: true,
      flowVectors: true,
      rangeRings: true,
      boundaries: true,
      landingPorts: false,
    };
  }
  if (mapFocus === 'cyclone') {
    return {
      raster: 'incois_bathymetry',
      pfzVectors: false,
      pfzSectors: false,
      pfzMarkers: false,
      flowVectors: true,
      rangeRings: true,
      boundaries: true,
      landingPorts: false,
    };
  }
  if (mapFocus === 'basin') {
    const basinRaster: PrimaryRasterId =
      defaultOverlay === 'gibs_chl'
        ? 'gibs_chl'
        : defaultOverlay === 'gibs_sst'
          ? 'gibs_sst'
          : defaultOverlay === 'incois_chl'
            ? 'incois_chl'
            : defaultOverlay === 'incois_bathymetry'
              ? 'incois_bathymetry'
              : 'incois_sst';
    return {
      raster: basinRaster,
      pfzVectors: true,
      pfzSectors: true,
      pfzMarkers: false,
      flowVectors: false,
      rangeRings: false,
      boundaries: true,
      landingPorts: true,
    };
  }
  return {
    raster:
      defaultOverlay === 'incois_bathymetry' ||
      defaultOverlay === 'incois_chl' ||
      defaultOverlay === 'gibs_chl' ||
      defaultOverlay === 'gibs_sst' ||
      defaultOverlay === 'incois_sst'
        ? defaultOverlay
        : 'incois_sst',
    pfzVectors: false,
    pfzSectors: false,
    pfzMarkers: true,
    flowVectors: true,
    rangeRings: true,
    boundaries: true,
    landingPorts: false,
  };
}

function toRad(d: number): number {
  return (d * Math.PI) / 180;
}

function destPoint(lat: number, lon: number, distKm: number, bearingDeg: number): [number, number] {
  const R = 6371;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lon1 = toRad(lon);
  const ang = distKm / R;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brng),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(ang) * Math.cos(lat1),
      Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [Number(((lon2 * 180) / Math.PI).toFixed(4)), Number(((lat2 * 180) / Math.PI).toFixed(4))];
}

function compassDir(deg: number): string {
  const dirs = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
  ];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

function bearingBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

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

function buildRangeRingsGeoJson(harbor: Harbor) {
  const radiiKm = [10, 25, 50];
  const ringFeatures = radiiKm.map((r) => {
    const coords: [number, number][] = [];
    for (let deg = 0; deg <= 360; deg += 6) {
      coords.push(destPoint(harbor.lat, harbor.lon, r, deg));
    }
    return {
      type: 'Feature' as const,
      properties: { kind: 'ring', radiusKm: r },
      geometry: { type: 'LineString' as const, coordinates: coords },
    };
  });

  // Offshore shelf heading radial line out to 50 km
  const outerPt = destPoint(harbor.lat, harbor.lon, 50, harbor.offshoreBearingDeg);
  const radialFeature = {
    type: 'Feature' as const,
    properties: { kind: 'radial', radiusKm: 50 },
    geometry: {
      type: 'LineString' as const,
      coordinates: [[harbor.lon, harbor.lat], outerPt],
    },
  };

  const labelFeatures = radiiKm.map((r) => ({
    type: 'Feature' as const,
    properties: { icon: `ring-${r}km`, radiusKm: r },
    geometry: {
      type: 'Point' as const,
      coordinates: destPoint(harbor.lat, harbor.lon, r, harbor.offshoreBearingDeg),
    },
  }));

  return {
    lines: { type: 'FeatureCollection' as const, features: [...ringFeatures, radialFeature] },
    labels: { type: 'FeatureCollection' as const, features: labelFeatures },
  };
}

function buildFlowVectorsGeoJson(artifact: ArtifactBundle) {
  const h = artifact.harbor;
  const cur = artifact.marine.current;
  const curSpeed = cur.currentSpeedMs ?? 0.35;
  const curBearing = cur.currentDirectionDeg ?? ((h.offshoreBearingDeg + 35) % 360);
  const windSpeed = cur.windSpeedKmh ?? 14;
  // Wind direction is meteorological "from", so arrow points downwind (+180)
  const windToward = ((cur.windDirectionDeg ?? 270) + 180) % 360;

  const sampleNodes: Array<{
    lon: number;
    lat: number;
    cSpeed: number;
    cDir: number;
    wSpeed: number;
    wDir: number;
    label: string;
  }> = [
    { dist: 14, offset: -28 },
    { dist: 18, offset: 22 },
    { dist: 30, offset: -18 },
    { dist: 34, offset: 28 },
    { dist: 46, offset: -8 },
    { dist: 46, offset: 18 },
  ].map((s, idx) => {
    const [lon, lat] = destPoint(
      h.lat,
      h.lon,
      s.dist,
      ((h.offshoreBearingDeg + s.offset) % 360 + 360) % 360,
    );
    const z = artifact.eo.pfzZones[idx % Math.max(1, artifact.eo.pfzZones.length)];
    return {
      lon,
      lat,
      cSpeed: z?.currentSpeedMs ?? curSpeed,
      cDir: z?.currentDirDeg ?? curBearing,
      wSpeed: windSpeed,
      wDir: windToward,
      label: `${s.dist} km offshore`,
    };
  });

  return {
    type: 'FeatureCollection' as const,
    features: sampleNodes.flatMap((n, idx) => [
      {
        type: 'Feature' as const,
        properties: {
          kind: 'current',
          id: `cur_${idx}`,
          arrowBearing: n.cDir,
          speedText: `${n.cSpeed.toFixed(2)} m/s`,
          dirText: `${n.cDir}° ${compassDir(n.cDir)}`,
          windText: `${n.wSpeed.toFixed(0)} km/h`,
          place: n.label,
        },
        geometry: { type: 'Point' as const, coordinates: [n.lon, n.lat] },
      },
      {
        type: 'Feature' as const,
        properties: {
          kind: 'wind',
          id: `wnd_${idx}`,
          arrowBearing: n.wDir,
          speedText: `${n.cSpeed.toFixed(2)} m/s`,
          dirText: `${n.wDir}° ${compassDir(n.wDir)}`,
          windText: `${n.wSpeed.toFixed(0)} km/h`,
          place: n.label,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [Number((n.lon + 0.028).toFixed(4)), Number((n.lat + 0.02).toFixed(4))],
        },
      },
    ]),
  };
}

function buildRouteGeoJson(artifact: ArtifactBundle) {
  return {
    type: 'FeatureCollection' as const,
    features: [artifact.route.geojson],
  };
}

function buildPointGeoJson(coord: [number, number] | null) {
  return {
    type: 'FeatureCollection' as const,
    features: coord
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'Point' as const, coordinates: coord },
          },
        ]
      : [],
  };
}

/**
 * Registers sharp canvas-drawn vector glyphs (Current arrow, Wind barb arrow,
 * Range ring badges, Crosshair probe pin) cleanly inside MapLibre without glyph URL issues.
 */
function ensureMapIcons(map: maplibregl.Map) {
  const registerCanvasIcon = (
    name: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ) => {
    if (map.hasImage(name)) return;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    draw(ctx);
    const imgData = ctx.getImageData(0, 0, w, h);
    map.addImage(name, { width: w, height: h, data: new Uint8Array(imgData.data.buffer) }, { pixelRatio: 2 });
  };

  // Surface Current Arrow (pointing North = 0 deg, rotated by arrowBearing)
  registerCanvasIcon('orca-current-arrow', 44, 44, (ctx) => {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(22, 36);
    ctx.lineTo(22, 9);
    ctx.moveTo(13, 18);
    ctx.lineTo(22, 8);
    ctx.lineTo(31, 18);
    ctx.stroke();

    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(22, 36);
    ctx.lineTo(22, 9);
    ctx.moveTo(13, 18);
    ctx.lineTo(22, 8);
    ctx.lineTo(31, 18);
    ctx.stroke();
  });

  // Wind Vector Arrow (subtle amber/white pennant arrow)
  registerCanvasIcon('orca-wind-arrow', 38, 38, (ctx) => {
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(19, 31);
    ctx.lineTo(19, 8);
    ctx.moveTo(12, 16);
    ctx.lineTo(19, 8);
    ctx.lineTo(26, 16);
    ctx.stroke();

    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(19, 31);
    ctx.lineTo(19, 8);
    ctx.moveTo(12, 16);
    ctx.lineTo(19, 8);
    ctx.lineTo(26, 16);
    ctx.stroke();
  });

  // Click-to-Probe Crosshair Pin
  registerCanvasIcon('orca-probe-pin', 48, 48, (ctx) => {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(24, 24, 13, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(24, 24, 13, 0, Math.PI * 2);
    ctx.moveTo(24, 4);
    ctx.lineTo(24, 14);
    ctx.moveTo(24, 34);
    ctx.lineTo(24, 44);
    ctx.moveTo(4, 24);
    ctx.lineTo(14, 24);
    ctx.moveTo(34, 24);
    ctx.lineTo(44, 24);
    ctx.stroke();

    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.arc(24, 24, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Range ring badges (10km, 25km, 50km)
  ([10, 25, 50] as const).forEach((km) => {
    registerCanvasIcon(`ring-${km}km`, 78, 30, (ctx) => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.beginPath();
      ctx.roundRect(2, 2, 74, 26, 13);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 14px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${km} km`, 39, 15.5);
    });
  });
}

export const OceanMapTab: React.FC<OceanMapTabProps> = ({
  artifact,
  theme,
  active,
  onSelectHarbor,
}) => {
  const initialCfg = mapDefaultRasterAndToggles(artifact.defaultWmsOverlay, artifact.mapFocus);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const currentStyleKeyRef = useRef<string>('');
  const artifactRef = useRef<ArtifactBundle>(artifact);
  const themeRef = useRef<ThemeMode>(theme);
  const replayRafRef = useRef<number | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  const [basemap, setBasemap] = useState<BasemapMode>('auto');
  const [primaryRaster, setPrimaryRaster] = useState<PrimaryRasterId>(initialCfg.raster);
  const [rasterOpacity, setRasterOpacity] = useState<number>(0.68);
  const [layerToggles, setLayerToggles] = useState<StackLayerToggles>({
    pfzVectors: initialCfg.pfzVectors,
    pfzSectors: initialCfg.pfzSectors,
    pfzMarkers: initialCfg.pfzMarkers,
    flowVectors: initialCfg.flowVectors,
    rangeRings: initialCfg.rangeRings,
    boundaries: initialCfg.boundaries,
    landingPorts: initialCfg.landingPorts,
  });

  const [is3dTilt, setIs3dTilt] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayProgress, setReplayProgress] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [wmsError, setWmsError] = useState<string | null>(null);
  const [cursorInfo, setCursorInfo] = useState<CursorTelemetry | null>(null);

  const [probeLoading, setProbeLoading] = useState(false);
  const [probeData, setProbeData] = useState<PointProbeData | null>(null);

  const primaryRasterRef = useRef<PrimaryRasterId>(primaryRaster);
  const rasterOpacityRef = useRef<number>(rasterOpacity);
  const layerTogglesRef = useRef<StackLayerToggles>(layerToggles);
  const basemapRef = useRef<BasemapMode>(basemap);
  const probeCoordsRef = useRef<[number, number] | null>(null);

  artifactRef.current = artifact;
  themeRef.current = theme;
  primaryRasterRef.current = primaryRaster;
  rasterOpacityRef.current = rasterOpacity;
  layerTogglesRef.current = layerToggles;
  basemapRef.current = basemap;

  const findOceanBeforeLayerId = (map: maplibregl.Map): string | undefined => {
    const layers = map.getStyle()?.layers ?? [];
    if (map.getLayer('carto-labels-overlay-layer')) {
      return 'carto-labels-overlay-layer';
    }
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
    return map.getLayer('orca-rings-line') ? 'orca-rings-line' : undefined;
  };

  const syncWmsOverlays = (
    map: maplibregl.Map,
    rasterId: PrimaryRasterId,
    opacity: number,
    toggles: StackLayerToggles,
  ) => {
    setWmsError(null);

    // 1. Primary continuous scientific raster (SST, Chl-a, Bathymetry)
    if (map.getLayer('orca-wms-layer')) map.removeLayer('orca-wms-layer');
    if (map.getSource('orca-wms-source')) map.removeSource('orca-wms-source');

    const cfg = RASTER_LAYERS.find((o) => o.id === rasterId);
    const beforeLabels = findOceanBeforeLayerId(map);

    if (cfg && cfg.id !== 'off' && cfg.provider && cfg.layers) {
      if (rasterId === 'gibs_chl' && artifactRef.current.eo.opticalDegraded) {
        setWmsError('Coast partially cloud-masked; missing satellite pixels preserved.');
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

      map.addLayer(
        {
          id: 'orca-wms-layer',
          type: 'raster',
          source: 'orca-wms-source',
          paint: {
            'raster-opacity': opacity,
            'raster-resampling': 'linear',
            'raster-fade-duration': 120,
          },
        },
        beforeLabels,
      );
    }

    // 2. Stackable INCOIS MFAS-PFZ Lines (above continuous ocean raster)
    if (map.getLayer('orca-wms-pfz-layer')) map.removeLayer('orca-wms-pfz-layer');
    if (map.getSource('orca-wms-pfz-source')) map.removeSource('orca-wms-pfz-source');

    if (toggles.pfzVectors) {
      const pfzUrl = `${window.location.origin}/api/eo/wms?provider=incois&layers=${encodeURIComponent(
        'PFZ_Automation:pfzlines',
      )}&width=512&bbox={bbox-epsg-3857}`;
      map.addSource('orca-wms-pfz-source', {
        type: 'raster',
        tiles: [pfzUrl],
        tileSize: 512,
        minzoom: 3,
        maxzoom: 11,
      });
      map.addLayer(
        {
          id: 'orca-wms-pfz-layer',
          type: 'raster',
          source: 'orca-wms-pfz-source',
          paint: {
            'raster-opacity': 0.92,
            'raster-resampling': 'linear',
            'raster-fade-duration': 100,
          },
        },
        beforeLabels,
      );
    }

    // 3. Stackable INCOIS MFAS-PFZ Sectors & Indian EEZ WMS Overlays
    if (map.getLayer('orca-wms-eez-layer')) map.removeLayer('orca-wms-eez-layer');
    if (map.getSource('orca-wms-eez-source')) map.removeSource('orca-wms-eez-source');
    if (map.getLayer('orca-wms-sectors-layer')) map.removeLayer('orca-wms-sectors-layer');
    if (map.getSource('orca-wms-sectors-source')) map.removeSource('orca-wms-sectors-source');

    if (toggles.pfzSectors) {
      const eezUrl = `${window.location.origin}/api/eo/wms?provider=incois&layers=${encodeURIComponent(
        'PFZ_EEZ:indiaeez',
      )}&width=512&bbox={bbox-epsg-3857}`;
      map.addSource('orca-wms-eez-source', {
        type: 'raster',
        tiles: [eezUrl],
        tileSize: 512,
        minzoom: 3,
        maxzoom: 11,
      });
      map.addLayer(
        {
          id: 'orca-wms-eez-layer',
          type: 'raster',
          source: 'orca-wms-eez-source',
          paint: {
            'raster-opacity': 0.72,
            'raster-fade-duration': 100,
          },
        },
        beforeLabels,
      );

      const sectorsUrl = `${window.location.origin}/api/eo/wms?provider=incois&layers=${encodeURIComponent(
        'PFZ_Sectors:sector_new',
      )}&width=512&bbox={bbox-epsg-3857}`;
      map.addSource('orca-wms-sectors-source', {
        type: 'raster',
        tiles: [sectorsUrl],
        tileSize: 512,
        minzoom: 3,
        maxzoom: 11,
      });
      map.addLayer(
        {
          id: 'orca-wms-sectors-layer',
          type: 'raster',
          source: 'orca-wms-sectors-source',
          paint: {
            'raster-opacity': 0.78,
            'raster-fade-duration': 100,
          },
        },
        beforeLabels,
      );
    }

    // 4. Stackable INCOIS Landing Ports
    if (map.getLayer('orca-wms-landing-layer')) map.removeLayer('orca-wms-landing-layer');
    if (map.getSource('orca-wms-landing-source')) map.removeSource('orca-wms-landing-source');

    if (toggles.landingPorts) {
      const landingUrl = `${window.location.origin}/api/eo/wms?provider=incois&layers=${encodeURIComponent(
        'PFZ_LandingCentres:LandingCenters_29Apr2024',
      )}&width=512&bbox={bbox-epsg-3857}`;
      map.addSource('orca-wms-landing-source', {
        type: 'raster',
        tiles: [landingUrl],
        tileSize: 512,
        minzoom: 4,
        maxzoom: 12,
      });
      map.addLayer(
        {
          id: 'orca-wms-landing-layer',
          type: 'raster',
          source: 'orca-wms-landing-source',
          paint: {
            'raster-opacity': 0.9,
            'raster-fade-duration': 100,
          },
        },
        beforeLabels,
      );
    }
  };

  const applyVectorToggles = (map: maplibregl.Map, toggles: StackLayerToggles) => {
    const setVis = (layerId: string, show: boolean) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', show ? 'visible' : 'none');
      }
    };
    setVis('orca-rings-line', toggles.rangeRings);
    setVis('orca-rings-label', toggles.rangeRings);
    setVis('orca-pfz-circle', toggles.pfzMarkers);
    setVis('orca-current-arrows', toggles.flowVectors);
    setVis('orca-wind-arrows', toggles.flowVectors);
    setVis('orca-mpa-fill', toggles.boundaries);
    setVis('orca-mpa-outline', toggles.boundaries);
    setVis('orca-imbl-line', toggles.boundaries);
  };

  const syncDataLayers = (map: maplibregl.Map) => {
    ensureMapIcons(map);

    const art = artifactRef.current;
    const activeBm = basemapRef.current;
    const isDark = themeRef.current === 'dark' || activeBm === 'dark' || activeBm === 'satellite';
    const toggles = layerTogglesRef.current;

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

    const rings = buildRangeRingsGeoJson(art.harbor);

    ensureSource('orca-rings-lines', rings.lines);
    ensureSource('orca-rings-labels', rings.labels);
    ensureSource('orca-mpa', buildMpaGeoJson());
    ensureSource('orca-imbl', buildImblGeoJson());
    ensureSource('orca-flow-vectors', buildFlowVectorsGeoJson(art));
    ensureSource('orca-route', buildRouteGeoJson(art));
    ensureSource('orca-harbors', buildHarborsGeoJson(art.basinScope ? '' : art.harbor.id));
    ensureSource('orca-pfz', buildPfzGeoJson(art));
    ensureSource('orca-cyclones', buildCyclonesGeoJson(art));
    ensureSource(
      'orca-vessel',
      buildPointGeoJson(art.route.waypoints[0] ?? [art.harbor.lon, art.harbor.lat]),
    );
    ensureSource('orca-probe-pin', buildPointGeoJson(probeCoordsRef.current));

    if (!map.getLayer('orca-rings-line')) {
      map.addLayer({
        id: 'orca-rings-line',
        type: 'line',
        source: 'orca-rings-lines',
        paint: {
          'line-color': isDark ? '#94A3B8' : '#334155',
          'line-width': ['case', ['==', ['get', 'kind'], 'radial'], 1.2, 1.1],
          'line-opacity': ['case', ['==', ['get', 'kind'], 'radial'], 0.35, 0.45],
          'line-dasharray': [4, 4],
        },
      });
    }

    if (!map.getLayer('orca-rings-label')) {
      map.addLayer({
        id: 'orca-rings-label',
        type: 'symbol',
        source: 'orca-rings-labels',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': 0.88,
          'icon-allow-overlap': true,
        },
      });
    }

    if (!map.getLayer('orca-mpa-fill')) {
      map.addLayer({
        id: 'orca-mpa-fill',
        type: 'fill',
        source: 'orca-mpa',
        paint: {
          'fill-color': amber,
          'fill-opacity': isDark ? 0.22 : 0.16,
        },
      });
      map.addLayer({
        id: 'orca-mpa-outline',
        type: 'line',
        source: 'orca-mpa',
        paint: {
          'line-color': amber,
          'line-width': 1.6,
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
          'line-width': 2.6,
          'line-dasharray': [5, 3],
        },
      });
    }

    if (!map.getLayer('orca-current-arrows')) {
      map.addLayer({
        id: 'orca-current-arrows',
        type: 'symbol',
        source: 'orca-flow-vectors',
        filter: ['==', ['get', 'kind'], 'current'],
        layout: {
          'icon-image': 'orca-current-arrow',
          'icon-size': 0.95,
          'icon-rotate': ['get', 'arrowBearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
        },
      });
    }

    if (!map.getLayer('orca-wind-arrows')) {
      map.addLayer({
        id: 'orca-wind-arrows',
        type: 'symbol',
        source: 'orca-flow-vectors',
        filter: ['==', ['get', 'kind'], 'wind'],
        layout: {
          'icon-image': 'orca-wind-arrow',
          'icon-size': 0.8,
          'icon-rotate': ['get', 'arrowBearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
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
          'line-opacity': 0.94,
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
          'circle-opacity': 0.94,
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
          'circle-opacity': 0.92,
        },
      });
    }

    if (!map.getLayer('orca-harbors-circle')) {
      map.addLayer({
        id: 'orca-harbors-circle',
        type: 'circle',
        source: 'orca-harbors',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], 1], 9, 5.5],
          'circle-color': ['case', ['==', ['get', 'active'], 1], cerulean, '#0F223E'],
          'circle-stroke-width': 2.2,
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

    if (!map.getLayer('orca-probe-symbol')) {
      map.addLayer({
        id: 'orca-probe-symbol',
        type: 'symbol',
        source: 'orca-probe-pin',
        layout: {
          'icon-image': 'orca-probe-pin',
          'icon-size': 0.95,
          'icon-allow-overlap': true,
        },
      });
    }

    applyVectorToggles(map, toggles);
    syncWmsOverlays(
      map,
      primaryRasterRef.current,
      rasterOpacityRef.current,
      layerTogglesRef.current,
    );
  };

  const fitToActiveArtifact = (map: maplibregl.Map, art: ArtifactBundle) => {
    if (art.basinScope === 'indian_ocean') {
      map.fitBounds(
        [
          [56, -2],
          [97, 25],
        ],
        { padding: 34, maxZoom: 4.8, duration: 600 },
      );
      return;
    }
    if (art.basinScope === 'arabian_sea') {
      map.fitBounds(
        [
          [59, 6],
          [78, 24],
        ],
        { padding: 40, maxZoom: 5.5, duration: 600 },
      );
      return;
    }
    if (art.basinScope === 'bay_of_bengal') {
      map.fitBounds(
        [
          [78, 6],
          [96, 23],
        ],
        { padding: 40, maxZoom: 5.5, duration: 600 },
      );
      return;
    }

    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([art.harbor.lon, art.harbor.lat]);
    if (art.mapFocus !== 'borders' && art.mapFocus !== 'cyclone') {
      art.eo.pfzZones.forEach((z) => bounds.extend([z.lon, z.lat]));
    }
    if (art.showRoute) {
      art.route.waypoints.forEach((pt) => bounds.extend(pt));
    }
    if (art.geofence.driftPoint) {
      bounds.extend([art.geofence.driftPoint.lon, art.geofence.driftPoint.lat]);
    }
    if (art.mapFocus === 'cyclone') {
      (art.marine.activeCyclones ?? []).forEach((c) => bounds.extend([c.lon, c.lat]));
    }
    map.fitBounds(bounds, { padding: 72, maxZoom: 10.2, duration: 600 });
  };

  const runOceanPointProbe = async (lat: number, lon: number) => {
    if (probeAbortRef.current) probeAbortRef.current.abort();
    const ac = new AbortController();
    probeAbortRef.current = ac;

    const art = artifactRef.current;
    probeCoordsRef.current = [lon, lat];
    const probeSrc = mapRef.current?.getSource('orca-probe-pin') as maplibregl.GeoJSONSource | undefined;
    if (probeSrc) probeSrc.setData(buildPointGeoJson([lon, lat]));

    // Client-side exact IMBL & MPA distance
    let nearestImblKm = Infinity;
    for (const seg of IMBL_SEGMENTS) {
      const d = distanceToPolylineKm(lon, lat, seg.coordinates).distKm;
      if (d < nearestImblKm) nearestImblKm = d;
    }
    let nearestMpaKm = Infinity;
    let insideMpa = false;
    for (const mpa of MARINE_PROTECTED_AREAS) {
      const inside = isPointInPolygon(lon, lat, mpa.polygon);
      const d = inside ? 0 : distanceToPolygonEdgeKm(lon, lat, mpa.polygon);
      if (d < nearestMpaKm) {
        nearestMpaKm = d;
        insideMpa = inside;
      }
    }

    setProbeLoading(true);
    try {
      const url = `/api/eo/point-probe?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&harborLat=${art.harbor.lat}&harborLon=${art.harbor.lon}`;
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Omit<
        PointProbeData,
        'imblKm' | 'mpaKm' | 'insideMpa'
      >;
      setProbeData({
        ...json,
        imblKm: Number(nearestImblKm.toFixed(1)),
        mpaKm: Number(nearestMpaKm.toFixed(1)),
        insideMpa,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const distKm = Number(haversineKm(art.harbor.lon, art.harbor.lat, lon, lat).toFixed(1));
      const brg = bearingBetween(art.harbor.lat, art.harbor.lon, lat, lon);
      setProbeData({
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
        distanceKm: distKm,
        distanceNm: Number((distKm / 1.852).toFixed(1)),
        bearingDeg: brg,
        bearingCompass: compassDir(brg),
        sstIncoisC: null,
        chlIncoisMgM3: null,
        sstModelC: null,
        waveHeightM: null,
        wavePeriodS: null,
        swellHeightM: null,
        windSpeedKmh: null,
        windGustKmh: null,
        windDirectionDeg: null,
        currentSpeedMs: null,
        currentDirectionDeg: null,
        cloudCoverPct: null,
        imblKm: Number(nearestImblKm.toFixed(1)),
        mpaKm: Number(nearestMpaKm.toFixed(1)),
        insideMpa,
        sourceNote: 'Local Geospatial Clearance (Live marine probe timed out)',
      });
    } finally {
      setProbeLoading(false);
    }
  };

  // Initialize ONE persistent MapLibre instance
  useEffect(() => {
    if (!containerRef.current) return;

    const initialStyle = resolveStyle(basemap, themeRef.current);
    currentStyleKeyRef.current = `${basemap}:${themeRef.current}`;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: initialStyle,
      center: [artifactRef.current.harbor.lon, artifactRef.current.harbor.lat],
      zoom: 8.5,
      pitch: 0,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'nautical' }), 'bottom-right');

    map.getCanvas().style.cursor = 'crosshair';

    map.on('style.load', () => {
      syncDataLayers(map);
      fitToActiveArtifact(map, artifactRef.current);
    });

    map.on('error', (ev: unknown) => {
      const e = ev as { sourceId?: string } | undefined;
      if (e?.sourceId === 'orca-wms-source' || e?.sourceId === 'orca-wms-pfz-source') {
        const label =
          RASTER_LAYERS.find((o) => o.id === primaryRasterRef.current)?.shortLabel ?? 'WMS';
        setWmsError(`${label} tile stream temporarily unavailable from upstream server.`);
      }
    });

    // Live cursor geographic coordinates + range/bearing from active harbor
    let lastMoveTs = 0;
    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      const now = performance.now();
      if (now - lastMoveTs < 45) return;
      lastMoveTs = now;
      const h = artifactRef.current.harbor;
      const distKm = Number(haversineKm(h.lon, h.lat, e.lngLat.lng, e.lngLat.lat).toFixed(1));
      const brg = bearingBetween(h.lat, h.lon, e.lngLat.lat, e.lngLat.lng);
      setCursorInfo({
        lat: e.lngLat.lat,
        lon: e.lngLat.lng,
        distKm,
        distNm: Number((distKm / 1.852).toFixed(1)),
        bearingCompass: `${brg}° ${compassDir(brg)}`,
      });
    });

    // Clickable Sea Check Spot / Fishing Zone popup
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
          : 'Cloudy / Blank';
      const title = `Offshore Spot #${p.rank}: ${p.name}`;
      new maplibregl.Popup({ offset: 14 })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45;min-width:215px">
            <div style="font-weight:600;margin-bottom:4px">${title}</div>
            <div>Water Temp: <strong>${sstText}</strong> · Plankton: <strong>${chlText}</strong></div>
            <div>Distance: <strong>${p.distKm} km (${p.distNm} NM)</strong> ${p.bearing}</div>
            <div>Source: ${p.sensorSource}</div>
          </div>`,
        )
        .addTo(map);
    });

    // Clickable Surface Current / Wind arrow vector popup
    ['orca-current-arrows', 'orca-wind-arrows'].forEach((layerId) => {
      map.on('click', layerId, (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f || !f.properties || f.geometry.type !== 'Point') return;
        const p = f.properties;
        const isCurrent = p.kind === 'current';
        new maplibregl.Popup({ offset: 10 })
          .setLngLat(f.geometry.coordinates as [number, number])
          .setHTML(
            `<div style="font-size:12px;line-height:1.45">
              <div style="font-weight:600">${isCurrent ? 'Sea Current Direction' : 'Wind Direction'}</div>
              <div>${p.place}</div>
              <div>${isCurrent ? `Speed: <strong>${p.speedText}</strong>` : `Wind Speed: <strong>${p.windText}</strong>`} · Moving: <strong>${p.dirText}</strong></div>
            </div>`,
          )
          .addTo(map);
      });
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

    // Clickable Harbor popup + automatic live Spot Sea Check probe
    map.on('click', 'orca-harbors-circle', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates as [number, number];
      const p = f.properties;
      void runOceanPointProbe(coords[1], coords[0]);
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

    // Click anywhere on open sea to launch SAMUDRA Point Telemetry Probe
    const featureLayers = [
      'orca-pfz-circle',
      'orca-harbors-circle',
      'orca-mpa-fill',
      'orca-cyclones-circle',
      'orca-current-arrows',
      'orca-wind-arrows',
    ];

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const activeLayers = featureLayers.filter((id) => Boolean(map.getLayer(id)));
      const hits = activeLayers.length > 0 ? map.queryRenderedFeatures(e.point, { layers: activeLayers }) : [];
      if (hits.length > 0) return;
      void runOceanPointProbe(e.lngLat.lat, e.lngLat.lng);
    });

    featureLayers.forEach((layer) => {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = 'crosshair';
      });
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);
      if (probeAbortRef.current) probeAbortRef.current.abort();
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Synchronize basemap on Light <-> Dark theme or Basemap Mode change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const key = `${basemap}:${theme}`;
    if (currentStyleKeyRef.current !== key) {
      currentStyleKeyRef.current = key;
      map.setStyle(resolveStyle(basemap, theme));
    }
  }, [basemap, theme]);

  // Update GeoJSON data & default overlays whenever active artifact changes
  useEffect(() => {
    const cfg = mapDefaultRasterAndToggles(artifact.defaultWmsOverlay, artifact.mapFocus);
    const nextToggles: StackLayerToggles = {
      pfzVectors: cfg.pfzVectors,
      pfzSectors: cfg.pfzSectors,
      pfzMarkers: cfg.pfzMarkers,
      flowVectors: cfg.flowVectors,
      rangeRings: cfg.rangeRings,
      boundaries: cfg.boundaries,
      landingPorts: cfg.landingPorts,
    };

    // Update refs synchronously so syncDataLayers immediately renders this prompt's tailored layers
    primaryRasterRef.current = cfg.raster;
    layerTogglesRef.current = nextToggles;
    setPrimaryRaster(cfg.raster);
    setLayerToggles(nextToggles);

    probeCoordsRef.current = null;
    setProbeData(null);

    const map = mapRef.current;
    if (!map) return;
    setIsReplaying(false);
    setReplayProgress(0);
    if (replayRafRef.current) cancelAnimationFrame(replayRafRef.current);

    if (map.isStyleLoaded()) {
      syncDataLayers(map);
      fitToActiveArtifact(map, artifact);
    } else {
      map.once('style.load', () => {
        if (artifactRef.current.id !== artifact.id) return;
        syncDataLayers(map);
        fitToActiveArtifact(map, artifact);
      });
    }
  }, [artifact]);

  // Update live WMS raster & stackable WMS overlays when changed
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    syncWmsOverlays(map, primaryRaster, rasterOpacity, layerToggles);
    applyVectorToggles(map, layerToggles);
  }, [
    primaryRaster,
    layerToggles.pfzVectors,
    layerToggles.pfzSectors,
    layerToggles.pfzMarkers,
    layerToggles.landingPorts,
    layerToggles.flowVectors,
    layerToggles.rangeRings,
    layerToggles.boundaries,
  ]);

  // Fast live opacity update without re-adding sources
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getLayer('orca-wms-layer')) {
      map.setPaintProperty('orca-wms-layer', 'raster-opacity', rasterOpacity);
    }
  }, [rasterOpacity]);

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
        src.setData(buildPointGeoJson([lon, lat]));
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

  const handleClearProbe = () => {
    probeCoordsRef.current = null;
    setProbeData(null);
    const src = mapRef.current?.getSource('orca-probe-pin') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(buildPointGeoJson(null));
  };

  const toggleLayer = (key: keyof StackLayerToggles) => {
    setLayerToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeLegend = OVERLAY_LEGENDS[primaryRaster];
  const activeRasterCfg = RASTER_LAYERS.find((o) => o.id === primaryRaster);
  const activeOverlaySummary = [
    activeRasterCfg && activeRasterCfg.id !== 'off' ? activeRasterCfg.shortLabel : null,
    layerToggles.pfzVectors ? 'Fishing Zones' : null,
    layerToggles.pfzSectors ? 'Sectors & EEZ' : null,
    layerToggles.landingPorts ? 'Ports' : null,
    layerToggles.flowVectors ? 'Arrows' : null,
  ]
    .filter(Boolean)
    .join(' + ');

  const showRoute = Boolean(artifact.showRoute);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-Left Compact Map Layer Bar & Collapsible Drawer */}
      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-64px)] space-y-2 pointer-events-auto">
        <div className="orca-webgl-hud rounded-xl px-3 py-2 text-[11px] text-[var(--orca-ink)] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 font-medium cursor-pointer hover:text-[var(--orca-cerulean)] transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />
            <span>{activeOverlaySummary || 'Map Layers'}</span>
            {layersOpen ? (
              <ChevronUp className="w-3 h-3 text-[var(--orca-muted)]" />
            ) : (
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)]" />
            )}
          </button>

          <span aria-hidden="true" className="text-[var(--orca-muted)]">|</span>

          {/* Crisp 3-Mode Basemap Switcher */}
          <div className="inline-flex items-center gap-0.5 rounded-md bg-[var(--orca-canvas)]/60 p-0.5 border border-[var(--orca-glass-border)]">
            {(
              [
                { id: 'auto', label: 'Map' },
                { id: 'dark', label: 'Night' },
                { id: 'satellite', label: 'Satellite' },
              ] as const
            ).map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => setBasemap(bm.id)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium transition cursor-pointer ${
                  basemap === bm.id
                    ? 'bg-[var(--orca-cerulean)] text-white'
                    : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                }`}
              >
                {bm.label}
              </button>
            ))}
          </div>

          <div className="hidden xl:flex items-center gap-2.5 pl-1 text-[10.5px] text-[var(--orca-muted)]">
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
                {artifact.route.isFallbackRoute ? 'Blocked' : 'Safe Route'}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 border-t-2 border-dashed border-[#D95D39]" />
              Sea Border
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-amber-500/70" />
              Protected Zone
            </span>
          </div>
        </div>

        {/* Expandable Layer Drawer */}
        {layersOpen && (
          <div className="orca-webgl-hud rounded-xl p-3 text-[11px] space-y-3 max-w-[360px]">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold text-[var(--orca-muted)]">
                  Ocean Color Layer
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono-data text-[var(--orca-muted)]">
                  <SlidersHorizontal className="w-3 h-3" />
                  {Math.round(rasterOpacity * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {RASTER_LAYERS.map((ov) => {
                  const activeOv = primaryRaster === ov.id;
                  return (
                    <button
                      key={ov.id}
                      type="button"
                      onClick={() => setPrimaryRaster(ov.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-left transition cursor-pointer truncate ${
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

              {primaryRaster !== 'off' && (
                <input
                  type="range"
                  min={0.25}
                  max={0.92}
                  step={0.05}
                  value={rasterOpacity}
                  onChange={(e) => setRasterOpacity(Number(e.target.value))}
                  aria-label="Color Layer Opacity"
                  className="mt-2 w-full accent-[var(--orca-cerulean)] cursor-pointer h-1.5"
                />
              )}
            </div>

            <div className="pt-2 border-t border-[var(--orca-glass-border)]">
              <div className="text-[11px] font-semibold text-[var(--orca-muted)] mb-1.5">
                Extra Map Overlays
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'pfzVectors', label: 'Fishing Zone Lines' },
                    { key: 'pfzSectors', label: 'PFZ Sectors & EEZ' },
                    { key: 'pfzMarkers', label: 'Offshore Spot Dots' },
                    { key: 'flowVectors', label: 'Current & Wind Arrows' },
                    { key: 'rangeRings', label: 'Distance Rings (km)' },
                    { key: 'boundaries', label: 'Sea Border & Parks' },
                    { key: 'landingPorts', label: 'Landing Ports' },
                  ] as const
                ).map((item) => {
                  const on = layerToggles[item.key];
                  return (
                    <label
                      key={item.key}
                      className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--orca-cerulean-soft)] cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleLayer(item.key)}
                        className="accent-[var(--orca-cerulean)] rounded cursor-pointer"
                      />
                      <span className="text-[11px] text-[var(--orca-ink)] truncate">
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {activeLegend && (
              <div className="pt-2 border-t border-[var(--orca-glass-border)]">
                <SamudraColorScaleBar title={activeLegend.title} stops={activeLegend.stops} />
              </div>
            )}
          </div>
        )}

        {/* Compact Color Scale Bar when Drawer is Closed */}
        {!layersOpen && activeLegend && (
          <div className="orca-webgl-hud rounded-xl px-3 py-1.5 max-w-[260px]">
            <SamudraColorScaleBar title={activeLegend.title} stops={activeLegend.stops} />
          </div>
        )}

        {wmsError && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/90 text-amber-100 px-2.5 py-1.5 text-[11px] max-w-[330px]">
            {wmsError}
          </div>
        )}

        {showRoute && (artifact.route.isFallbackRoute || artifact.route.routeBlockedByHazard) && (
          <div className="rounded-lg border border-rose-500/50 bg-rose-950/90 text-rose-100 px-2.5 py-1.5 text-[11px] max-w-[360px]">
            <strong>
              {artifact.route.isFallbackRoute
                ? 'UNSAFE ROUTE — DO NOT USE:'
                : 'ROUTE BLOCKED BY HAZARD:'}
            </strong>{' '}
            {artifact.route.fallbackReason ??
              'Storms or restricted sea areas block safe passage.'}
          </div>
        )}
      </div>

      {/* Click-Anywhere Sea Spot Check Inspector */}
      {(probeLoading || probeData) && (
        <div className="orca-webgl-hud absolute top-14 right-3 sm:top-auto sm:bottom-16 sm:right-3 z-20 w-[268px] rounded-xl p-3 text-[11px] shadow-lg">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--orca-glass-border)]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--orca-ink)]">
              <MapPin className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />
              <span>Spot Sea Check</span>
            </div>
            <button
              type="button"
              onClick={handleClearProbe}
              aria-label="Close Spot Check"
              className="p-0.5 rounded hover:bg-[var(--orca-cerulean-soft)] text-[var(--orca-muted)] hover:text-[var(--orca-ink)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {probeLoading && !probeData ? (
            <div className="py-4 flex items-center justify-center gap-2 text-[var(--orca-muted)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--orca-cerulean)]" />
              <span>Checking live sea conditions…</span>
            </div>
          ) : probeData ? (
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between font-mono-data text-[10.5px] text-[var(--orca-muted)]">
                <span>
                  {probeData.lat.toFixed(3)}°N, {probeData.lon.toFixed(3)}°E
                </span>
                {probeData.distanceKm !== null && (
                  <span>
                    {probeData.distanceKm} km {probeData.bearingCompass}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Water Temp</div>
                  <div className="mt-0.5 font-telemetry text-sm font-semibold leading-tight text-[var(--orca-ink)]">
                    {probeData.sstIncoisC !== null ? (
                      <>
                        {probeData.sstIncoisC.toFixed(1)}
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">°C · Live</span>
                      </>
                    ) : probeData.sstModelC !== null ? (
                      <>
                        {probeData.sstModelC.toFixed(1)}
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">°C · Est.</span>
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Plankton (Chl-a)</div>
                  <div className="mt-0.5 font-telemetry text-sm font-semibold leading-tight text-[var(--orca-ink)]">
                    {probeData.chlIncoisMgM3 !== null ? (
                      <>
                        {probeData.chlIncoisMgM3.toFixed(2)}
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">mg/m³</span>
                      </>
                    ) : (
                      'Cloudy'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Waves &amp; Gap</div>
                  <div className="mt-0.5 font-telemetry text-sm font-semibold leading-tight text-[var(--orca-ink)]">
                    {probeData.waveHeightM !== null ? (
                      <>
                        {probeData.waveHeightM.toFixed(1)}
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">
                          m · {probeData.wavePeriodS ?? '–'} s
                        </span>
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Wind &amp; Gust</div>
                  <div className="mt-0.5 font-telemetry text-sm font-semibold leading-tight text-[var(--orca-ink)]">
                    {probeData.windSpeedKmh !== null ? (
                      <>
                        {Math.round(probeData.windSpeedKmh)} ({Math.round(probeData.windGustKmh ?? probeData.windSpeedKmh)})
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">km/h</span>
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Sea Current</div>
                  <div className="mt-0.5 font-telemetry text-sm font-semibold leading-tight text-[var(--orca-ink)]">
                    {probeData.currentSpeedMs !== null ? (
                      <>
                        {probeData.currentSpeedMs.toFixed(2)}
                        <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">
                          m/s {probeData.currentDirectionDeg !== null ? compassDir(probeData.currentDirectionDeg) : ''}
                        </span>
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--orca-muted)]">Sea Border</div>
                  <div
                    className={`mt-0.5 font-telemetry text-sm font-semibold leading-tight ${
                      probeData.insideMpa || probeData.imblKm <= 5
                        ? 'text-rose-500'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {probeData.imblKm}
                    <span className="text-[10.5px] font-mono-data font-normal text-[var(--orca-muted)] ml-0.5">km away</span>
                  </div>
                </div>
              </div>

              <div className="pt-1 border-t border-[var(--orca-glass-border)] text-[10px] font-mono-data text-[var(--orca-muted)] truncate">
                {probeData.sourceNote}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Live Cursor Coordinates & Range HUD (Bottom-Left) */}
      <div className="orca-webgl-hud hidden md:flex items-center gap-2 absolute bottom-4 left-3 max-w-[calc(100%-340px)] rounded-lg px-2.5 py-1 text-[10.5px] font-mono-data text-[var(--orca-muted)] z-10 pointer-events-none truncate">
        <Crosshair className="w-3 h-3 text-[var(--orca-cerulean)] shrink-0" />
        {cursorInfo ? (
          <span className="truncate">
            {artifact.basinScope
              ? `${cursorInfo.lat.toFixed(2)}°N, ${cursorInfo.lon.toFixed(2)}°E · Click sea to probe`
              : `${cursorInfo.lat.toFixed(2)}°N, ${cursorInfo.lon.toFixed(2)}°E · ${cursorInfo.distKm} km (${cursorInfo.distNm} NM) ${cursorInfo.bearingCompass}`}
          </span>
        ) : (
          <span className="truncate">Click anywhere on the sea to check waves, temp &amp; wind</span>
        )}
      </div>

      {/* Bottom Interactive Control Dock */}
      <div className="orca-webgl-hud absolute bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:right-28 sm:translate-x-0 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 max-w-[94%] z-10">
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

        <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[var(--orca-glass-border)] text-[11px] font-mono-data text-[var(--orca-muted)] whitespace-nowrap">
          {showRoute && (
            <>
              <span>{artifact.route.distanceKm} km</span>
              <span>·</span>
              <span>{artifact.route.etaHours} hr</span>
              <span>·</span>
            </>
          )}
          <span>
            {artifact.basinScope ? '13 Coastal Harbors' : `Sea Border ${artifact.geofence.nearestImblDistanceKm} km`}
          </span>
        </div>
      </div>
    </div>
  );
};
