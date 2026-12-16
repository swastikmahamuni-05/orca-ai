import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Anchor,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  FlaskConical,
  Globe,
  History,
  Moon,
  Play,
  RotateCcw,
  ShieldAlert,
  Ship,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { PreconfiguredDemoScenario, PRECONFIGURED_DEMO_SCENARIOS } from '../../data/demoScenarios';
import { INDIAN_HARBORS } from '../../data/harbors';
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
  harborId: string;
  scenario: DemoScenarioId;
  historicalDate: string;
  hasMessages: boolean;
  labMode?: boolean;
  onToggleLab?: () => void;
  onToggleTheme: () => void;
  onLanguageChange: (lang: LanguageCode) => void;
  onHarborChange: (harborId: string) => void;
  onVesselChange: (id: VesselClassId) => void;
  onScenarioChange: (scenario: DemoScenarioId) => void;
  onHistoricalDateChange: (dateStr: string) => void;
  onRunPreconfiguredDemo: (demo: PreconfiguredDemoScenario) => void;
  onDownloadOfflinePack: () => void;
  onNewChat: () => void;
  onQuickPrompt?: (prompt: string) => void;
}

const SCENARIO_OPTIONS: Array<{
  id: DemoScenarioId;
  badge: string;
  label: string;
  description: string;
}> = [
  {
    id: 'live',
    badge: 'LIVE / MODEL',
    label: 'Live Feeds (INCOIS + NASA + Open-Meteo)',
    description: 'Real-time Open-Meteo marine/weather, NASA L3m Chl-a, INCOIS WMS & GDACS/IMD alerts',
  },
  {
    id: 'historical_replay',
    badge: 'HISTORICAL REPLAY',
    label: 'Historical Replay (Ratnagiri Archive)',
    description: 'Stored 2024–2026 ERA5 reanalysis + real NASA Earthdata archive (zero future leakage)',
  },
  {
    id: 'cyclone_bob',
    badge: 'DEMO SCENARIO',
    label: 'Simulation: Cyclone Override',
    description: 'Synthetic storm waves (3.2m–4.6m) for UNSAFE safety override verification',
  },
  {
    id: 'imbl_palk_bay',
    badge: 'DEMO SCENARIO',
    label: 'Simulation: Palk Bay IMBL Drift',
    description: 'Synthetic 2.1 km maritime border breach corridor check',
  },
  {
    id: 'monsoon_cloud',
    badge: 'DEMO SCENARIO',
    label: 'Simulation: Monsoon Cloud Mask (84%)',
    description: 'Synthetic optical occlusion verifying zero Chl-a fabrication',
  },
];

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  language,
  vesselId,
  harborId,
  scenario,
  historicalDate,
  hasMessages,
  labMode = false,
  onToggleLab,
  onToggleTheme,
  onLanguageChange,
  onHarborChange,
  onVesselChange,
  onScenarioChange,
  onHistoricalDateChange,
  onRunPreconfiguredDemo,
  onDownloadOfflinePack,
  onNewChat,
  onQuickPrompt,
}) => {
  const [openMenu, setOpenMenu] = useState<'harbor' | 'lang' | 'vessel' | 'controls' | null>(null);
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
  const activeHarbor = INDIAN_HARBORS.find((h) => h.id === harborId) ?? INDIAN_HARBORS[5];

  return (
    <div ref={navRef} className="relative z-40 shrink-0">
      <header className="orca-glass border-x-0 border-t-0 px-4 sm:px-6 h-14 flex items-center justify-between gap-2.5">
        {/* Zone 1: Brand Wordmark + DEMO MODE badge + Reset */}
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

          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono-data uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--orca-cerulean)]/35 bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)] font-semibold whitespace-nowrap">
            DEMO MODE
          </span>

          {hasMessages && (
            <button
              type="button"
              onClick={onNewChat}
              title="Reset Demonstration Session"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>

        {/* Zone 2: Quick Harbor, Vessel, Language, Demo Scenarios & ORCA LAB */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Harbor Selector (Ratnagiri Primary) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'harbor' ? null : 'harbor'))}
              className="orca-glass rounded-lg h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer whitespace-nowrap"
              aria-expanded={openMenu === 'harbor'}
              aria-label="Select coastal harbor"
            >
              <Anchor className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
              <span className="max-w-[90px] truncate">{activeHarbor.name}</span>
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)] shrink-0" />
            </button>

            <AnimatePresence>
              {openMenu === 'harbor' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="orca-glass-strong absolute right-0 mt-2 w-64 max-h-[340px] overflow-y-auto orca-scroll rounded-xl p-1.5 z-50"
                >
                  {INDIAN_HARBORS.map((h) => {
                    const selected = h.id === harborId;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          onHarborChange(h.id);
                          setOpenMenu(null);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-ink)] font-semibold'
                            : 'text-[var(--orca-body)] hover:bg-[var(--orca-cerulean-soft)]/50'
                        }`}
                      >
                        <div className="text-left min-w-0">
                          <div className="truncate">{h.name}</div>
                          <div className="text-[10px] text-[var(--orca-muted)]">
                            {h.state} · {h.basin}
                          </div>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />}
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
              className="orca-glass rounded-lg h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer whitespace-nowrap"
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
                  transition={{ duration: 0.14 }}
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

          {/* Language Selector (11 Languages) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
              className="orca-glass rounded-lg h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer whitespace-nowrap"
              aria-expanded={openMenu === 'lang'}
              aria-label="Select language"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
              <span className="hidden lg:inline max-w-[110px] truncate">{activeLang.nativeLabel}</span>
              <ChevronDown className="w-3 h-3 text-[var(--orca-muted)] shrink-0" />
            </button>

            <AnimatePresence>
              {openMenu === 'lang' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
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

          {/* Demo Scenarios & Data Modes Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'controls' ? null : 'controls'))}
              className={`orca-glass rounded-lg h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                scenario !== 'live'
                  ? 'border-amber-500/60 text-amber-700 dark:text-amber-300'
                  : 'text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45'
              }`}
              aria-expanded={openMenu === 'controls'}
              aria-label="Open Demo Scenarios and Data Modes"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Demo Scenarios</span>
            </button>

            <AnimatePresence>
              {openMenu === 'controls' && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="orca-glass-strong absolute right-0 mt-2 w-88 sm:w-96 rounded-xl p-3 z-50 space-y-3 max-h-[82vh] overflow-y-auto orca-scroll"
                >
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--orca-muted)] px-1 mb-1.5">
                      Preconfigured 5-Min Demo Scenarios
                    </div>
                    <div className="space-y-1.5">
                      {PRECONFIGURED_DEMO_SCENARIOS.map((demo) => (
                        <button
                          key={demo.id}
                          type="button"
                          onClick={() => {
                            onRunPreconfiguredDemo(demo);
                            setOpenMenu(null);
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-lg border border-[var(--orca-glass-border)] hover:border-[var(--orca-cerulean)]/50 hover:bg-[var(--orca-cerulean-soft)]/50 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--orca-ink)]">
                              {demo.badge}: {demo.title}
                            </span>
                            <Play className="w-3 h-3 text-[var(--orca-cerulean)] shrink-0" />
                          </div>
                          <div className="text-[11px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                            {demo.subtitle}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--orca-glass-border)]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--orca-muted)] px-1 mb-1.5">
                      Data Feed Mode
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
                              if (opt.id === 'historical_replay') {
                                onHarborChange('ratnagiri');
                              }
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
                            <div className="text-[10.5px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                              {opt.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {scenario === 'historical_replay' && (
                      <div className="mt-2 px-2 py-2 rounded-lg bg-[var(--orca-seafoam)]/60 dark:bg-[#0D213B] text-xs flex items-center justify-between gap-2">
                        <span className="text-[var(--orca-muted)]">Replay Window:</span>
                        <select
                          value={historicalDate}
                          onChange={(e) => onHistoricalDateChange(e.target.value)}
                          className="rounded border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] px-2 py-1 text-xs font-mono-data"
                        >
                          <option value="2026-12-14">2026-12-14 (Post-Monsoon + VIIRS Chl-a)</option>
                          <option value="2026-07-15">2026-07-15 (SW Monsoon High Seas)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[var(--orca-glass-border)]">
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

          {/* ORCA LAB Toggle */}
          {onToggleLab && (
            <button
              type="button"
              onClick={onToggleLab}
              aria-pressed={labMode}
              className={`rounded-lg h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                labMode
                  ? 'bg-[var(--orca-cerulean)] text-white'
                  : 'orca-glass text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">ORCA LAB</span>
            </button>
          )}

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'light' ? 'Switch to Midnight Ocean (Dark)' : 'Switch to Coastal Light'}
            aria-label="Toggle Light and Dark Theme"
            className="orca-glass rounded-lg h-9 w-9 flex items-center justify-center text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45 transition cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Active Data Mode / Simulation Alert Banners */}
      {scenario === 'historical_replay' && (
        <div className="bg-[#0F2F56] text-white px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-sky-400/20">
          <div className="flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="font-semibold">HISTORICAL REPLAY ACTIVE ({historicalDate})</span>
            <span className="opacity-90">
              Replaying stored Ratnagiri Open-Meteo ERA5 reanalysis &amp; NASA VIIRS archive (explicitly NOT live feed).
            </span>
          </div>
          <div className="flex items-center gap-3">
            <select
              aria-label="Select historical replay date"
              value={historicalDate}
              onChange={(e) => onHistoricalDateChange(e.target.value)}
              className="rounded border border-sky-300/35 bg-[#081A33] px-2 py-0.5 text-[11px] font-mono-data text-white"
            >
              <option value="2026-12-14">2026-12-14 (Calm + NASA VIIRS)</option>
              <option value="2026-07-15">2026-07-15 (SW Monsoon Rough)</option>
            </select>
            <button
              type="button"
              onClick={() => onScenarioChange('live')}
              className="underline font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              Return to Live Mode
            </button>
          </div>
        </div>
      )}

      {scenario === 'cyclone_bob' && (
        <div className="bg-rose-700/95 text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="font-semibold">DEMO SCENARIO: CYCLONE OVERRIDE SIMULATION</span>
            <span className="opacity-95">
              Synthetic storm waves (3.2m–4.6m) &amp; gusts (&gt;75 km/h). Deterministic UNSAFE override active.
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt('Check cyclone alerts and whether vessels can depart safely.')
              }
              className="underline font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              Inspect Briefing →
            </button>
          )}
        </div>
      )}

      {scenario === 'imbl_palk_bay' && (
        <div className="bg-[#B84A27] text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">DEMO SCENARIO: CRITICAL IMBL DRIFT (Palk Bay)</span>
            <span className="opacity-95">
              Synthetic vessel track 2.1 km west of India–Sri Lanka IMBL off Rameswaram.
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
        <div className="bg-amber-700/95 text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span className="font-semibold">DEMO SCENARIO: MONSOON CLOUD MASK (84%)</span>
            <span className="opacity-95">
              Synthetic optical cloud occlusion — verifying null Chlorophyll-a disclosure.
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Find Potential Fishing Zones under monsoon cloud cover and assess tomorrow morning safety.',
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
