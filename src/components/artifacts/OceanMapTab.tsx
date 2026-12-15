import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Box, Compass, Pause, Play, RotateCcw } from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../data/maritimeZones';
import { ArtifactBundle, ThemeMode } from '../../data/types';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface OceanMapTabProps {
  artifact: ArtifactBundle;
  theme: ThemeMode;
  active: boolean;
  onSelectHarbor?: (harborName: string) => void;
}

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
        sstC: z.sstC,
        chl: z.chlorophyllMgM3,
        distKm: z.distanceKm,
        distNm: z.distanceNm,
        bearing: z.bearingCompass,
        species: z.targetSpecies.join(', '),
        confidence: z.confidencePct,
        hazardOverlap: z.hazardOverlap ? 1 : 0,
      },
      geometry: { type: 'Point' as const, coordinates: [z.lon, z.lat] },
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

  artifactRef.current = artifact;
  themeRef.current = theme;

  const syncDataLayers = (map: maplibregl.Map) => {
    const art = artifactRef.current;
    const isDark = themeRef.current === 'dark';

    const coral = isDark ? '#F08A6C' : '#E87A5D';
    const cerulean = isDark ? '#38BDF8' : '#1982C4';
    const emerald = isDark ? '#34D399' : '#0F8B6D';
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

    if (!map.getLayer('orca-route-line')) {
      map.addLayer({
        id: 'orca-route-line',
        type: 'line',
        source: 'orca-route',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': art.route.routeBlockedByHazard ? '#EF4444' : cerulean,
          'line-width': 3.5,
          'line-opacity': 0.92,
        },
      });
    } else {
      map.setPaintProperty(
        'orca-route-line',
        'line-color',
        art.route.routeBlockedByHazard ? '#EF4444' : cerulean,
      );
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

    if (!map.getLayer('orca-harbors-circle')) {
      map.addLayer({
        id: 'orca-harbors-circle',
        type: 'circle',
        source: 'orca-harbors',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], 1], 8.5, 5.5],
          'circle-color': ['case', ['==', ['get', 'active'], 1], cerulean, '#162A4C'],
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
        paint: {
          'circle-radius': 7,
          'circle-color': coral,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }
  };

  const fitToActiveArtifact = (map: maplibregl.Map, art: ArtifactBundle) => {
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([art.harbor.lon, art.harbor.lat]);
    art.eo.pfzZones.forEach((z) => bounds.extend([z.lon, z.lat]));
    art.route.waypoints.forEach((pt) => bounds.extend(pt));
    if (art.geofence.driftPoint) {
      bounds.extend([art.geofence.driftPoint.lon, art.geofence.driftPoint.lat]);
    }
    map.fitBounds(bounds, { padding: 72, maxZoom: 10.2, duration: 750 });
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

    // Clickable PFZ popup
    map.on('click', 'orca-pfz-circle', (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || !f.properties || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates as [number, number];
      const p = f.properties;
      new maplibregl.Popup({ offset: 14 })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;line-height:1.45;min-width:190px">
            <div style="font-weight:600;margin-bottom:4px">PFZ #${p.rank}: ${p.name}</div>
            <div>SST: <strong>${p.sstC}°C</strong> · Chl-a: <strong>${p.chl} mg/m³</strong></div>
            <div>Range: <strong>${p.distKm} km (${p.distNm} NM)</strong> ${p.bearing}</div>
            <div>Species: ${p.species}</div>
            <div style="opacity:0.75;margin-top:3px">EO Confidence: ${p.confidence}%</div>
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

    ['orca-pfz-circle', 'orca-harbors-circle', 'orca-mpa-fill'].forEach((layer) => {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    });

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

  // Update GeoJSON data whenever active artifact changes
  useEffect(() => {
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

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Clean Legend HUD (Top-Left, solid translucent over WebGL) */}
      <div className="orca-webgl-hud absolute top-3 left-3 rounded-xl px-3 py-2 text-[11px] text-[var(--orca-ink)] space-y-1 pointer-events-auto">
        <div className="font-semibold flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />
          <span>{artifact.harbor.name} · A* Corridor</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[var(--orca-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#0F8B6D] dark:bg-[#34D399]" />
            PFZ
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 border-t-2 border-dashed border-[#E87A5D]" />
            IMBL
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-amber-500/60" />
            MPA
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 border-t-2 border-[#1982C4] dark:border-[#38BDF8]" />
            A* Route
          </span>
        </div>
      </div>

      {/* Bottom Interactive Control Dock */}
      <div className="orca-webgl-hud absolute bottom-4 left-1/2 -translate-x-1/2 rounded-2xl px-3.5 py-2 flex items-center gap-2.5 max-w-[94%] z-10">
        <button
          type="button"
          onClick={handleReplayToggle}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--orca-cerulean)] text-white hover:brightness-110 transition cursor-pointer whitespace-nowrap"
        >
          {isReplaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isReplaying ? 'Pause' : 'Replay Route'}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleTilt}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap ${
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
          title="Recenter map to route"
          className="p-1.5 rounded-xl text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[var(--orca-glass-border)] text-[11px] font-mono-data text-[var(--orca-muted)] whitespace-nowrap">
          <span>{artifact.route.distanceKm} km</span>
          <span>·</span>
          <span>{artifact.route.etaHours}h ETA</span>
          <span>·</span>
          <span>IMBL {artifact.geofence.nearestImblDistanceKm} km</span>
        </div>
      </div>
    </div>
  );
};
