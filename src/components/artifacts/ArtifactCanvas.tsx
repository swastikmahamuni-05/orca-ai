import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Compass,
  Layers,
  Route,
  TrendingDown,
  Waves,
  X,
} from 'lucide-react';
import { ArtifactBundle, ArtifactTabId, LanguageCode, ThemeMode } from '../../data/types';
import { CausalAnomalyChart } from '../charts/CausalAnomalyChart';
import { RouteExposureChart } from '../charts/RouteExposureChart';
import { SamudraOsfChart } from '../charts/SamudraOsfChart';
import { OceanMapTab } from './OceanMapTab';
import { SeaState3DTab } from './SeaState3DTab';
import { WaterColumn3DTab } from './WaterColumn3DTab';

interface ArtifactCanvasProps {
  open: boolean;
  artifact: ArtifactBundle | null;
  activeTab: ArtifactTabId;
  theme: ThemeMode;
  language?: LanguageCode;
  onTabChange: (tab: ArtifactTabId) => void;
  onClose: () => void;
}

const TAB_META: Record<
  ArtifactTabId,
  { label: string; Icon: typeof Compass }
> = {
  osf_graphs: { label: 'Forecast', Icon: BarChart3 },
  map: { label: 'Map', Icon: Compass },
  route_profile: { label: 'Route', Icon: Route },
  sst_anomaly: { label: '30d Trend', Icon: TrendingDown },
  sea3d: { label: '3D Sea', Icon: Waves },
  water3d: { label: '3D Shelf', Icon: Layers },
};

/**
 * Right-hand Slide-Over Artifact Canvas.
 * Dynamically renders only the tabs relevant to the active query (`artifact.availableTabs`).
 * WebGL tabs (`map`, `sea3d`, `water3d`) lazily mount once and persist via CSS visibility so GPU contexts never leak.
 */
export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  open,
  artifact,
  activeTab,
  theme,
  language = 'en',
  onTabChange,
  onClose,
}) => {
  const [mountedWebgl, setMountedWebgl] = useState<{
    map: boolean;
    sea3d: boolean;
    water3d: boolean;
  }>({
    map: false,
    sea3d: false,
    water3d: false,
  });

  const availableTabs: ArtifactTabId[] =
    artifact && artifact.availableTabs.length > 0
      ? artifact.availableTabs
      : ['osf_graphs', 'map'];

  const resolvedTab: ArtifactTabId = availableTabs.includes(activeTab)
    ? activeTab
    : artifact?.preferredTab && availableTabs.includes(artifact.preferredTab)
      ? artifact.preferredTab
      : availableTabs[0];

  useEffect(() => {
    if (open && artifact) {
      if (resolvedTab === 'map' || resolvedTab === 'sea3d' || resolvedTab === 'water3d') {
        setMountedWebgl((prev) => (prev[resolvedTab] ? prev : { ...prev, [resolvedTab]: true }));
      }
    }
  }, [open, artifact, resolvedTab]);

  const verdictLabel =
    artifact?.safety.verdict === 'UNSAFE'
      ? { text: '✖ Unsafe', cls: 'text-rose-600 dark:text-rose-400' }
      : artifact?.safety.verdict === 'CAUTION'
        ? { text: '▲ Caution', cls: 'text-amber-600 dark:text-amber-400' }
        : { text: '● Safe', cls: 'text-emerald-600 dark:text-emerald-400' };

  return (
    <aside
      aria-label="ORCA Interactive Ocean Artifact Canvas"
      aria-hidden={!open}
      className={`fixed inset-y-0 right-0 z-30 lg:relative lg:z-20 flex flex-col border-l border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] transition-all duration-300 orca-spring overflow-hidden shrink-0 ${
        open
          ? 'w-full sm:w-[90vw] lg:w-[50%] xl:w-[52%] opacity-100 translate-x-0'
          : 'w-0 opacity-0 translate-x-6 pointer-events-none border-l-0'
      }`}
    >
      {artifact && (
        <>
          {/* Clean Single-Row Canvas Header */}
          <div className="px-4 py-2.5 border-b border-[var(--orca-glass-border)] flex items-center justify-between gap-3 bg-[var(--orca-glass-strong)]">
            <div className="min-w-0 flex items-center gap-2.5">
              <span className="text-sm font-semibold text-[var(--orca-ink)] truncate">
                {artifact.harbor.name}
              </span>
              <span aria-hidden="true" className="text-xs text-[var(--orca-muted)]">·</span>
              <span className={`text-xs font-medium whitespace-nowrap ${verdictLabel.cls}`}>
                {verdictLabel.text}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--orca-seafoam)] dark:bg-[#0C1D35] border border-[var(--orca-glass-border)]">
                {availableTabs.map((id) => {
                  const meta = TAB_META[id];
                  const Icon = meta.Icon;
                  const isActive = resolvedTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onTabChange(id)}
                      className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'text-[var(--orca-ink)]'
                          : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="artifactTabBg"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[var(--orca-canvas)] shadow-xs"
                        />
                      )}
                      <Icon className="w-3.5 h-3.5 relative z-10" />
                      <span className="hidden sm:inline relative z-10">{meta.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Artifact Canvas"
                title="Close Canvas"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Dynamic Stage: Chart Tabs + Persistent WebGL Tabs */}
          <div className="relative flex-1 min-h-0 w-full">
            {/* 1. SAMUDRA Ocean State Forecast (5-Day Multi-Parameter Interactive View) */}
            {resolvedTab === 'osf_graphs' && (
              <div className="absolute inset-0 overflow-y-auto orca-scroll p-4 sm:p-5 z-10 bg-[var(--orca-canvas)] space-y-3">
                <div className="rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/80 px-3.5 py-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-data text-[var(--orca-ink)]">
                    <strong>Oceanographic Provenance:</strong>{' '}
                    {artifact.marine.source === 'historical-replay'
                      ? `HISTORICAL REPLAY (${artifact.marine.historicalReplayDate ?? 'Stored Archive'}) · Open-Meteo ERA5 Reanalysis (NOT buoy observations)`
                      : artifact.marine.source === 'scenario-override'
                        ? 'DEMO SCENARIO OVERRIDE (Synthetic wave/wind test)'
                        : 'Open-Meteo Marine & ERA5 (Model Estimate — NOT direct buoy measurements)'}
                  </div>
                  <div className="font-mono-data text-[var(--orca-muted)]">
                    Tides: MODEL ESTIMATE (Astronomical Harmonics) · Forecast Ref: {artifact.marine.fetchedAtIso.slice(0, 16)}
                  </div>
                </div>
                <SamudraOsfChart
                  key={`${artifact.id}-${artifact.defaultOsfParam}`}
                  marine={artifact.marine}
                  safety={artifact.safety}
                  theme={theme}
                  language={language}
                  initialParam={artifact.defaultOsfParam}
                  expanded
                />
              </div>
            )}

            {/* 2. Route Exposure & IMBL Clearance Profile */}
            {resolvedTab === 'route_profile' && (
              <div className="absolute inset-0 overflow-y-auto orca-scroll p-4 sm:p-5 z-10 bg-[var(--orca-canvas)]">
                <RouteExposureChart
                  harbor={artifact.harbor}
                  route={artifact.route}
                  geofence={artifact.geofence}
                  marine={artifact.marine}
                  safety={artifact.safety}
                  theme={theme}
                  language={language}
                  expanded
                />
              </div>
            )}

            {/* 3. 30-Day Verified SST & Ocean Color */}
            {resolvedTab === 'sst_anomaly' && (
              <div className="absolute inset-0 overflow-y-auto orca-scroll p-4 sm:p-5 z-10 bg-[var(--orca-canvas)] space-y-3">
                <div className="rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/80 px-3.5 py-2.5 text-[11px] space-y-1">
                  <div className="font-mono-data text-[var(--orca-ink)]">
                    <strong>Earth Observation Provenance:</strong> NASA VIIRS / MODIS L3m Chlorophyll-a (cloud-masked days preserved as explicit gaps, zero interpolation) + Open-Meteo ERA5 SST baseline.
                  </div>
                  <div className="text-[var(--orca-muted)]">
                    Scientific note: Chlorophyll-a indicates phytoplankton biomass and ocean fronts — it does <strong>not</strong> prove fish presence or fishing success without independent catch/CPUE validation.
                  </div>
                </div>
                <CausalAnomalyChart
                  eo={artifact.eo}
                  harbor={artifact.harbor}
                  theme={theme}
                  language={language}
                  expanded
                />
              </div>
            )}

            {/* 4. MapLibre Geospatial Canvas (Persistent WebGL) */}
            {mountedWebgl.map && (
              <div
                className={`absolute inset-0 ${
                  resolvedTab === 'map'
                    ? 'z-10 visible opacity-100'
                    : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <OceanMapTab
                  artifact={artifact}
                  theme={theme}
                  active={open && resolvedTab === 'map'}
                />
              </div>
            )}

            {/* 5. Three.js 3D Vessel Sea-State (Persistent WebGL) */}
            {mountedWebgl.sea3d && (
              <div
                className={`absolute inset-0 ${
                  resolvedTab === 'sea3d'
                    ? 'z-10 visible opacity-100'
                    : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <SeaState3DTab
                  artifact={artifact}
                  theme={theme}
                  active={open && resolvedTab === 'sea3d'}
                />
              </div>
            )}

            {/* 6. Three.js Continental Shelf Water Column (Persistent WebGL) */}
            {mountedWebgl.water3d && (
              <div
                className={`absolute inset-0 ${
                  resolvedTab === 'water3d'
                    ? 'z-10 visible opacity-100'
                    : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <WaterColumn3DTab
                  artifact={artifact}
                  theme={theme}
                  active={open && resolvedTab === 'water3d'}
                />
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
