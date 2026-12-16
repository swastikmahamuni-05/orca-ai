import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  Globe,
  Moon,
  Plus,
  ShieldAlert,
  Ship,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { LANGUAGES } from '../../data/languages';
import {
  DemoScenarioId,
  LanguageCode,
  ThemeMode,
  VesselClassId,
} from '../../data/types';
import { getUiStrings } from '../../data/uiStrings';
import { VESSEL_CLASSES } from '../../data/vessels';
import { WhaleTailEmblem } from './BrandArt';

interface TopBarProps {
  theme: ThemeMode;
  language: LanguageCode;
  vesselId: VesselClassId;
  scenario: DemoScenarioId;
  hasMessages: boolean;
  activeHarborName?: string | null;
  onToggleTheme: () => void;
  onLanguageChange: (lang: LanguageCode) => void;
  onVesselChange: (id: VesselClassId) => void;
  onScenarioChange: (scenario: DemoScenarioId) => void;
  onDownloadOfflinePack: () => void;
  onNewChat: () => void;
  onQuickPrompt?: (prompt: string) => void;
}

const SCENARIO_OPTIONS: Array<{
  id: DemoScenarioId;
  label: string;
  description: string;
}> = [
  {
    id: 'live',
    label: 'Live Verified (INCOIS + NASA + Open-Meteo)',
    description: 'Official INCOIS THREDDS OSF, GeoServer WMS, NASA OB_CLOUD & Open-Meteo feeds',
  },
  {
    id: 'cyclone_bob',
    label: 'Simulation Demo: Bay of Bengal Cyclone',
    description: 'Synthetic cyclone override for testing UNSAFE safety rules',
  },
  {
    id: 'imbl_palk_bay',
    label: 'Simulation Demo: Palk Bay IMBL Drift',
    description: 'Synthetic 2.1 km India–Sri Lanka IMBL drift test case',
  },
  {
    id: 'monsoon_cloud',
    label: 'Simulation Demo: Monsoon Cloud Mask',
    description: 'Synthetic 84% cloud occlusion fallback test case',
  },
];

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  language,
  vesselId,
  scenario,
  hasMessages,
  activeHarborName,
  onToggleTheme,
  onLanguageChange,
  onVesselChange,
  onScenarioChange,
  onDownloadOfflinePack,
  onNewChat,
  onQuickPrompt,
}) => {
  const [openMenu, setOpenMenu] = useState<'lang' | 'vessel' | 'controls' | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeLang = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];
  const activeVessel = VESSEL_CLASSES.find((v) => v.id === vesselId) ?? VESSEL_CLASSES[1];
  const ui = getUiStrings(language);

  return (
    <div ref={navRef} className="relative z-40 shrink-0">
      <header className="orca-glass border-x-0 border-t-0 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Wordmark + New Briefing + Active Harbor Context */}
        <div className="flex items-center gap-2.5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={onNewChat}
            className="flex items-center gap-2 text-left group cursor-pointer focus-visible:outline-none shrink-0"
          >
            <WhaleTailEmblem className="w-7 h-7 transition-transform duration-200 orca-spring group-hover:scale-105 shrink-0" />
            <span className="font-editorial text-[21px] font-medium tracking-tight text-[var(--orca-ink)] whitespace-nowrap">
              ORCA
            </span>
          </button>

          {activeHarborName && (
            <span className="hidden md:inline-block text-xs font-mono-data text-[var(--orca-muted)] border-l border-[var(--orca-glass-border)] pl-2.5 whitespace-nowrap">
              {activeHarborName}
            </span>
          )}

          {hasMessages && (
            <button
              type="button"
              onClick={onNewChat}
              title={ui.newSession}
              className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{ui.newSession}</span>
            </button>
          )}
        </div>

        {/* Zone 2 & 3: Language, Vessel, Scenarios, Theme Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Language Selector (11 Languages) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
              className="orca-glass rounded-lg h-9 px-3 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer whitespace-nowrap"
              aria-expanded={openMenu === 'lang'}
              aria-label="Select language"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
              <span className="max-w-[92px] sm:max-w-[130px] truncate">{activeLang.nativeLabel}</span>
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)] shrink-0" />
            </button>

            <AnimatePresence>
              {openMenu === 'lang' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="orca-glass-strong absolute right-0 mt-2 w-56 max-h-[340px] overflow-y-auto orca-scroll rounded-xl p-1.5 z-50"
                >
                  {LANGUAGES.map((l) => {
                    const selected = l.code === language;
                    return (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          onLanguageChange(l.code);
                          setOpenMenu(null);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-ink)] font-semibold'
                            : 'text-[var(--orca-body)] hover:bg-[var(--orca-cerulean-soft)]/50'
                        }`}
                      >
                        <span className="truncate">{l.nativeLabel}</span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono-data text-[10px] text-[var(--orca-muted)]">
                            {l.speechLocale}
                          </span>
                          {selected && <Check className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />}
                        </span>
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Vessel Class Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'vessel' ? null : 'vessel'))}
              className="orca-glass rounded-lg h-9 px-3 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer whitespace-nowrap"
              aria-expanded={openMenu === 'vessel'}
              aria-label="Select fishing vessel class"
            >
              <Ship className="w-3.5 h-3.5 text-[var(--orca-coral)] shrink-0" />
              <span className="hidden md:inline">{activeVessel.shortName}</span>
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)] shrink-0" />
            </button>

            <AnimatePresence>
              {openMenu === 'vessel' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="orca-glass-strong absolute right-0 mt-2 w-64 rounded-xl p-1.5 z-50"
                >
                  {VESSEL_CLASSES.map((v) => {
                    const selected = v.id === vesselId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onVesselChange(v.id);
                          setOpenMenu(null);
                        }}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-ink)]'
                            : 'text-[var(--orca-body)] hover:bg-[var(--orca-cerulean-soft)]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">{v.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[var(--orca-cerulean)]" />}
                        </div>
                        <div className="text-[11px] font-mono-data text-[var(--orca-muted)] mt-0.5">
                          Max {v.maxSafeWaveM.toFixed(1)}m wave · {v.maxSafeWindKmh} km/h wind
                        </div>
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Scenarios & Offline Trip Pack Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'controls' ? null : 'controls'))}
              className={`orca-glass rounded-lg h-9 px-3 flex items-center gap-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                scenario !== 'live'
                  ? 'border-[var(--orca-coral)]/60 text-[var(--orca-coral)]'
                  : 'text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45'
              }`}
              aria-expanded={openMenu === 'controls'}
              aria-label="Open scenarios and offline trip pack"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{ui.controls}</span>
            </button>

            <AnimatePresence>
              {openMenu === 'controls' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="orca-glass-strong absolute right-0 mt-2 w-80 rounded-xl p-3 z-50 space-y-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--orca-ink)] px-1 mb-1.5">
                      Operational Mode &amp; Stress Tests
                    </div>
                    <div className="space-y-1">
                      {SCENARIO_OPTIONS.map((opt) => {
                        const selected = opt.id === scenario;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onScenarioChange(opt.id);
                              setOpenMenu(null);
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-lg transition cursor-pointer ${
                              selected
                                ? 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-ink)]'
                                : 'hover:bg-[var(--orca-cerulean-soft)]/50 text-[var(--orca-body)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium">{opt.label}</span>
                              {selected && (
                                <Check className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                              {opt.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--orca-glass-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        onDownloadOfflinePack();
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-[var(--orca-cerulean)] hover:brightness-110 transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Offline Trip Pack (JSON)</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Synchronized Light <-> Dark Mode Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'light' ? 'Switch to Midnight Abyss (Dark)' : 'Switch to Porcelain Sea (Light)'}
            aria-label="Toggle Light and Dark Theme"
            className="orca-glass rounded-lg h-9 w-9 flex items-center justify-center text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Proactive Demo Scenario Alert Strip */}
      {scenario === 'cyclone_bob' && (
        <div className="bg-rose-600/95 dark:bg-rose-900/90 text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="font-semibold">SIMULATION: BAY OF BENGAL CYCLONE ALERT</span>
            <span className="opacity-95">
              Waves 3.2m–4.6m &amp; gusts &gt;75 km/h. Conservative UNSAFE override active for all vessels.
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Check Bay of Bengal cyclone alerts and whether Visakhapatnam PFZs are safe to reach.',
                )
              }
              className="underline font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              Inspect Briefing →
            </button>
          )}
        </div>
      )}

      {scenario === 'imbl_palk_bay' && (
        <div className="bg-[#C84B31] dark:bg-[#9A3412] text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">SIMULATION: CRITICAL IMBL DRIFT (Palk Bay)</span>
            <span className="opacity-95">
              Active vessel track 2.1 km west of India–Sri Lanka IMBL off Rameswaram. Alter course westward.
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Plot the safest A* return route near Rameswaram avoiding the India–Sri Lanka IMBL and Gulf of Mannar MPA.',
                )
              }
              className="underline font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              Open IMBL Map →
            </button>
          )}
        </div>
      )}

      {scenario === 'monsoon_cloud' && (
        <div className="bg-amber-600/95 dark:bg-amber-900/90 text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span className="font-semibold">SIMULATION: MONSOON CLOUD MASK (84%)</span>
            <span className="opacity-95">
              Optical pass occluded — using microwave SST &amp; 72h altimetry eddy persistence.
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Find Potential Fishing Zones off Kochi under monsoon cloud cover and assess tomorrow morning safety.',
                )
              }
              className="underline font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              Check Degraded PFZ →
            </button>
          )}
        </div>
      )}
    </div>
  );
};
