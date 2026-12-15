import React, { useEffect, useState } from 'react';
import { Compass, Layers, Waves, X } from 'lucide-react';
import { ArtifactBundle, ArtifactTabId, ThemeMode } from '../../data/types';
import { OceanMapTab } from './OceanMapTab';
import { SeaState3DTab } from './SeaState3DTab';
import { WaterColumn3DTab } from './WaterColumn3DTab';

interface ArtifactCanvasProps {
  open: boolean;
  artifact: ArtifactBundle | null;
  activeTab: ArtifactTabId;
  theme: ThemeMode;
  onTabChange: (tab: ArtifactTabId) => void;
  onClose: () => void;
}

/**
 * Right-hand Slide-Over Artifact Canvas.
 * Starts closed (0px). Reuses ONE persistent WebGL canvas per tab (lazily mounted
 * on first visit and preserved via CSS visibility) so chat turns never leak GPU contexts.
 */
export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  open,
  artifact,
  activeTab,
  theme,
  onTabChange,
  onClose,
}) => {
  const [mountedTabs, setMountedTabs] = useState<Record<ArtifactTabId, boolean>>({
    map: false,
    sea3d: false,
    water3d: false,
  });

  useEffect(() => {
    if (open && artifact) {
      setMountedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    }
  }, [open, artifact, activeTab]);

  const tabs: Array<{ id: ArtifactTabId; label: string; Icon: typeof Compass }> = [
    { id: 'map', label: 'Ocean Map', Icon: Compass },
    { id: 'sea3d', label: '3D Sea-State', Icon: Waves },
    { id: 'water3d', label: '3D Water Column', Icon: Layers },
  ];

  return (
    <aside
      aria-label="ORCA Interactive Ocean Artifact Canvas"
      aria-hidden={!open}
      className={`fixed inset-y-0 right-0 z-30 lg:relative lg:z-20 flex flex-col border-l border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] transition-all duration-350 orca-spring overflow-hidden shrink-0 ${
        open
          ? 'w-full sm:w-[88vw] lg:w-[48%] xl:w-[50%] opacity-100 translate-x-0'
          : 'w-0 opacity-0 translate-x-6 pointer-events-none border-l-0'
      }`}
    >
      {artifact && (
        <>
          {/* Canvas Header + Segmented Tabs + Close Button */}
          <div className="px-4 py-3 border-b border-[var(--orca-glass-border)] flex flex-wrap items-center justify-between gap-2.5 bg-[var(--orca-glass-strong)]">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[var(--orca-ink)] truncate">
                {artifact.title}
              </div>
              <div className="text-[11px] font-mono-data text-[var(--orca-muted)] truncate">
                {artifact.harbor.name} ({artifact.harbor.lat.toFixed(2)}°N,{' '}
                {artifact.harbor.lon.toFixed(2)}°E) · {artifact.safety.verdict}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* 3 Segmented Tabs */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--orca-seafoam)] dark:bg-[#0C1D35] border border-[var(--orca-glass-border)]">
                {tabs.map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onTabChange(id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--orca-canvas)] text-[var(--orca-ink)] shadow-sm'
                          : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Artifact Canvas"
                title="Close Canvas"
                className="h-8 w-8 rounded-xl flex items-center justify-center text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Persistent Single-WebGL Stage per Tab */}
          <div className="relative flex-1 min-h-0 w-full">
            {mountedTabs.map && (
              <div
                className={`absolute inset-0 ${
                  activeTab === 'map' ? 'z-10 visible opacity-100' : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <OceanMapTab
                  artifact={artifact}
                  theme={theme}
                  active={open && activeTab === 'map'}
                />
              </div>
            )}

            {mountedTabs.sea3d && (
              <div
                className={`absolute inset-0 ${
                  activeTab === 'sea3d' ? 'z-10 visible opacity-100' : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <SeaState3DTab
                  artifact={artifact}
                  theme={theme}
                  active={open && activeTab === 'sea3d'}
                />
              </div>
            )}

            {mountedTabs.water3d && (
              <div
                className={`absolute inset-0 ${
                  activeTab === 'water3d' ? 'z-10 visible opacity-100' : 'z-0 invisible opacity-0 pointer-events-none'
                }`}
              >
                <WaterColumn3DTab
                  artifact={artifact}
                  theme={theme}
                  active={open && activeTab === 'water3d'}
                />
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
