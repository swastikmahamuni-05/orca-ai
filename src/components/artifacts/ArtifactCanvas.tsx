import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  BarChart3,
  Compass,
  Layers,
  Maximize2,
  Minimize2,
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
  route_profile: { label: 'Safe Route', Icon: Route },
  sst_anomaly: { label: '30d Trend', Icon: TrendingDown },
  sea3d: { label: '3D Waves', Icon: Waves },
  water3d: { label: '3D Depth', Icon: Layers },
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
  const [isExpanded, setIsExpanded] = useState(false);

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

  // Allow pressing Escape anywhere to immediately return to chat
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const verdictLabel =
    artifact?.safety.verdict === 'UNSAFE'
      ? { text: '✖ Unsafe', cls: 'text-rose-600 dark:text-rose-400' }
      : artifact?.safety.verdict === 'CAUTION'
        ? { text: '▲ Caution', cls: 'text-amber-600 dark:text-amber-400' }
        : { text: '● Safe', cls: 'text-emerald-600 dark:text-emerald-400' };

  return (
    <>
      {/* Mobile/Tablet Backdrop: clicking dimmed chat returns smoothly to chat */}
      {open && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        aria-label="ORCA Interactive Ocean Artifact Canvas"
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-30 lg:relative lg:z-20 flex flex-col border-l border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] transition-all duration-300 orca-spring overflow-hidden shrink-0 ${
          open
            ? isExpanded
              ? 'w-full sm:w-[94vw] lg:w-[74%] xl:w-[76%] opacity-100 translate-x-0 visible'
              : 'w-full sm:w-[90vw] lg:w-[52%] xl:w-[54%] opacity-100 translate-x-0 visible'
            : 'w-0 opacity-0 translate-x-6 pointer-events-none invisible border-l-0'
        }`}
      >
        {artifact && (
          <>
            {/* Clean Header with Explicit Back to Chat + Tab Switcher + Expand */}
            <div className="px-3 sm:px-4 py-2.5 border-b border-[var(--orca-glass-border)] flex items-center justify-between gap-2 bg-[var(--orca-glass-strong)]">
              <div className="min-w-0 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  title="Return to Chat (Esc)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--orca-ink)] bg-[var(--orca-seafoam)] dark:bg-[#0C1D35] border border-[var(--orca-glass-border)] hover:border-[var(--orca-cerulean)]/50 hover:text-[var(--orca-cerulean)] transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Chat</span>
                </button>

                <div className="min-w-0 hidden sm:flex items-center gap-2 pl-1">
                  {artifact.basinScope ? (
                    <>
                      <span className="font-editorial text-sm sm:text-[15px] font-semibold text-[var(--orca-ink)] truncate">
                        {artifact.title}
                      </span>
                      <span aria-hidden="true" className="text-xs text-[var(--orca-muted)]">·</span>
                      <span className="text-xs font-medium text-[var(--orca-cerulean)] whitespace-nowrap">
                        Regional Map
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-editorial text-sm sm:text-[15px] font-semibold text-[var(--orca-ink)] truncate">
                        {artifact.harbor.name}
                      </span>
                      <span aria-hidden="true" className="text-xs text-[var(--orca-muted)]">·</span>
                      <span className={`text-xs font-medium whitespace-nowrap ${verdictLabel.cls}`}>
                        {verdictLabel.text}
                      </span>
                    </>
                  )}
                </div>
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
                  onClick={() => setIsExpanded((v) => !v)}
                  aria-label={isExpanded ? 'Split View' : 'Expand Artifact'}
                  title={isExpanded ? 'Split View' : 'Expand Artifact'}
                  className="hidden lg:flex h-8 w-8 rounded-lg items-center justify-center text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer shrink-0"
                >
                  {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Artifact Canvas"
                  title="Close (Esc)"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

          {/* Dynamic Stage: Chart Tabs + Persistent WebGL Tabs */}
          <div className="relative flex-1 min-h-0 w-full">
            {/* 1. 5-Day Sea & Weather Forecast */}
            {resolvedTab === 'osf_graphs' && (
              <div className="absolute inset-0 overflow-y-auto orca-scroll p-4 sm:p-5 z-10 bg-[var(--orca-canvas)] space-y-3">
                <div className="rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/80 px-3.5 py-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-data text-[var(--orca-ink)]">
                    <strong>Data Note:</strong>{' '}
                    {artifact.marine.source === 'historical-replay'
                      ? `Past Archive (${artifact.marine.historicalReplayDate ?? 'Saved Date'}) · Weather model history (not live buoys)`
                      : artifact.marine.source === 'scenario-override'
                        ? 'Practice Scenario (Test wave and wind conditions)'
                        : 'Open-Meteo Weather Forecast (Model estimate — not a live harbor buoy)'}
                  </div>
                  <div className="font-mono-data text-[var(--orca-muted)]">
                    Tides: Predicted estimate · Updated: {artifact.marine.fetchedAtIso.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
                <SamudraOsfChart
                  key={`${artifact.id}-${artifact.defaultOsfView ?? artifact.defaultOsfParam}-${artifact.defaultHorizon ?? '120h'}`}
                  marine={artifact.marine}
                  safety={artifact.safety}
                  theme={theme}
                  language={language}
                  initialParam={artifact.defaultOsfParam}
                  initialView={
                    artifact.defaultOsfView ??
                    (artifact.defaultOsfParam === 'waves' ? 'overview' : artifact.defaultOsfParam)
                  }
                  initialHorizon={artifact.defaultHorizon ?? '120h'}
                  expanded
                />
              </div>
            )}

            {/* 2. Route Exposure & Border Clearance Profile */}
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

            {/* 3. 30-Day Water Temp & Satellite Plankton */}
            {resolvedTab === 'sst_anomaly' && (
              <div className="absolute inset-0 overflow-y-auto orca-scroll p-4 sm:p-5 z-10 bg-[var(--orca-canvas)] space-y-3">
                <div className="rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/80 px-3.5 py-2.5 text-[11px] space-y-1">
                  <div className="font-mono-data text-[var(--orca-ink)]">
                    <strong>Satellite Note:</strong> NASA green plankton readings (cloudy days left blank, never guessed) + coastal water temperature history.
                  </div>
                  <div className="text-[var(--orca-muted)]">
                    Helpful tip: Green plankton shows tiny sea plants that feed baitfish — it does <strong>not</strong> guarantee a catch by itself.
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
    </>
  );
};
