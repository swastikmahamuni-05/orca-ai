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
  harborId: string | null;
  scenario: DemoScenarioId;
  historicalDate: string;
  hasMessages: boolean;
  labMode?: boolean;
  onToggleLab?: () => void;
  onToggleTheme: () => void;
  onLanguageChange: (lang: LanguageCode) => void;
  onHarborChange: (harborId: string | null) => void;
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
    label: 'Live Weather & Sea Data',
    description: 'Current waves, wind forecast, satellite water temperature, plankton & storm alerts',
  },
  {
    id: 'historical_replay',
    badge: 'PAST ARCHIVE',
    label: 'Past Weather Archive (Ratnagiri)',
    description: 'Saved 2024–2026 weather and satellite records for testing past dates',
  },
  {
    id: 'cyclone_bob',
    badge: 'TEST MODE',
    label: 'Test: Storm & Cyclone Warning',
    description: 'Simulates 3.2m–4.6m storm waves to test the Do Not Depart safety lock',
  },
  {
    id: 'imbl_palk_bay',
    badge: 'TEST MODE',
    label: 'Test: Near Sea Border (Palk Bay)',
    description: 'Simulates a boat 2.1 km from the international sea border',
  },
  {
    id: 'monsoon_cloud',
    badge: 'TEST MODE',
    label: 'Test: Heavy Cloud Cover (84%)',
    description: 'Simulates thick monsoon clouds hiding satellite plankton readings',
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
  const activeHarbor = harborId ? INDIAN_HARBORS.find((h) => h.id === harborId) ?? null : null;

  return (
    <div ref={navRef} className="relative z-40 shrink-0">
      <header className="bg-[var(--orca-surface-elevated)] border-b border-[var(--orca-glass-border)] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Clean Single-Line Brand Wordmark + Optional Reset */}
        <div className="flex items-center gap-3 shrink-0 min-w-0">
          <button
            type="button"
            onClick={onNewChat}
            className="flex items-center gap-2 text-left group cursor-pointer focus-visible:outline-none shrink-0 whitespace-nowrap"
          >
            <WhaleTailEmblem className="w-6 h-6 transition-transform duration-200 orca-spring group-hover:scale-105 shrink-0" />
            <span className="font-editorial text-[20px] font-semibold tracking-tight text-[var(--orca-ink)] whitespace-nowrap">
              ORCA
            </span>
          </button>

          {hasMessages && (
            <>
              <span aria-hidden="true" className="text-[var(--orca-glass-border)] hidden sm:inline">|</span>
              <button
                type="button"
                onClick={onNewChat}
                title="Start New Session"
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Session</span>
              </button>
            </>
          )}
        </div>

        {/* Zone 2: Harbor, Vessel, Language, Scenarios, ORCA LAB & Theme */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Harbor Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'harbor' ? null : 'harbor'))}
              className="rounded-lg h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]/70 transition cursor-pointer whitespace-nowrap shrink-0"
              aria-expanded={openMenu === 'harbor'}
              aria-label="Select coastal harbor"
            >
              <Anchor className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
              <span className="max-w-[96px] truncate">{activeHarbor ? activeHarbor.name : 'All Coasts'}</span>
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
                  <button
                    type="button"
                    onClick={() => {
                      onHarborChange(null);
                      setOpenMenu(null);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition cursor-pointer mb-1 border-b border-[var(--orca-glass-border)] ${
                      harborId === null
                        ? 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-ink)] font-semibold'
                        : 'text-[var(--orca-body)] hover:bg-[var(--orca-cerulean-soft)]/50'
                    }`}
                  >
                    <div className="text-left min-w-0">
                      <div className="truncate">All Coasts (Auto)</div>
                      <div className="text-[10px] text-[var(--orca-muted)]">
                        General marine chat + auto-detect port
                      </div>
                    </div>
                    {harborId === null && <Check className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />}
                  </button>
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
              className="rounded-lg h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]/70 transition cursor-pointer whitespace-nowrap shrink-0"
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
              className="rounded-lg h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]/70 transition cursor-pointer whitespace-nowrap shrink-0"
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
              className={`rounded-lg h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                scenario !== 'live'
                  ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]/70'
              }`}
              aria-expanded={openMenu === 'controls'}
              aria-label="Open Demo Scenarios and Data Modes"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Scenarios</span>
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
                      Quick Guided Tests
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
                      Weather &amp; Data Mode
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
                        <span className="text-[var(--orca-muted)]">Saved Date:</span>
                        <select
                          value={historicalDate}
                          onChange={(e) => onHistoricalDateChange(e.target.value)}
                          className="rounded border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] px-2 py-1 text-xs font-mono-data"
                        >
                          <option value="2026-12-14">2026-12-14 (Calm + Clear Sky)</option>
                          <option value="2026-07-15">2026-07-15 (Monsoon Rough Seas)</option>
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
                      <span>Save Offline Trip File</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ORCA LAB Primary Toggle */}
          {onToggleLab && (
            <button
              type="button"
              onClick={onToggleLab}
              aria-pressed={labMode}
              className={`rounded-lg h-8 px-3 flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 border ${
                labMode
                  ? 'bg-[var(--orca-cerulean)] border-[var(--orca-cerulean)] text-white'
                  : 'border-[var(--orca-glass-border)] text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/50 hover:bg-[var(--orca-cerulean-soft)]/50'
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
            className="rounded-lg h-9 w-9 flex items-center justify-center text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:bg-[var(--orca-cerulean-soft)]/70 transition cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Active Data Mode / Simulation Alert Ribbons */}
      {scenario === 'historical_replay' && (
        <div className="bg-[var(--orca-seafoam)] dark:bg-[#0D213B] text-[var(--orca-ink)] px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-[var(--orca-cerulean)]/30">
          <div className="flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[var(--orca-cerulean)] shrink-0" />
            <span className="font-semibold">Past Weather Replay ({historicalDate})</span>
            <span className="text-[var(--orca-muted)] hidden md:inline">
              Saved Ratnagiri 2024–2026 weather &amp; satellite records (not live weather)
            </span>
          </div>
          <div className="flex items-center gap-3">
            <select
              aria-label="Select historical replay date"
              value={historicalDate}
              onChange={(e) => onHistoricalDateChange(e.target.value)}
              className="rounded border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] px-2 py-0.5 text-[11px] font-mono-data text-[var(--orca-ink)]"
            >
              <option value="2026-12-14">2026-12-14 (Calm + Clear Sky)</option>
              <option value="2026-07-15">2026-07-15 (Monsoon Rough Seas)</option>
            </select>
            <button
              type="button"
              onClick={() => onScenarioChange('live')}
              className="text-[var(--orca-cerulean)] font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Back to Live Weather
            </button>
          </div>
        </div>
      )}

      {scenario === 'cyclone_bob' && (
        <div className="bg-rose-500/10 text-rose-800 dark:text-rose-200 px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-rose-500/30">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="font-semibold">Storm Warning Test Mode</span>
            <span className="opacity-85 hidden md:inline">
              Simulating 3.2–4.6 m storm waves &amp; strong gusts (&gt;75 km/h) · Departure locked Unsafe
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt('Check storm alerts and whether boats can safely leave harbor.')
              }
              className="font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Check Safety →
            </button>
          )}
        </div>
      )}

      {scenario === 'imbl_palk_bay' && (
        <div className="bg-amber-500/10 text-amber-900 dark:text-amber-200 px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-amber-500/30">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-semibold">Sea Border Test Mode</span>
            <span className="opacity-85 hidden md:inline">
              Simulating a boat 2.1 km from the India–Sri Lanka sea border near Rameswaram
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Plot the safest return route near Rameswaram avoiding the India–Sri Lanka sea border and protected marine park.',
                )
              }
              className="font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Open Border Map →
            </button>
          )}
        </div>
      )}

      {scenario === 'monsoon_cloud' && (
        <div className="bg-amber-500/10 text-amber-900 dark:text-amber-200 px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-amber-500/30">
          <div className="flex items-center gap-2">
            <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-semibold">Heavy Cloud Test Mode (84%)</span>
            <span className="opacity-85 hidden md:inline">
              Testing how cloudy days leave satellite plankton readings blank instead of guessing
            </span>
          </div>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  'Check fishing zones under monsoon cloud cover and tomorrow morning boat safety.',
                )
              }
              className="font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Check Cloud Impact →
            </button>
          )}
        </div>
      )}
    </div>
  );
};
