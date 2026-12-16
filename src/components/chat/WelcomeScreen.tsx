import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Play,
  WifiOff,
} from 'lucide-react';
import {
  DEMO_QUESTIONS,
  PreconfiguredDemoScenario,
  PRECONFIGURED_DEMO_SCENARIOS,
} from '../../data/demoScenarios';
import { getHarborById } from '../../data/harbors';
import { DemoScenarioId, LanguageCode, VesselClass } from '../../data/types';
import { Composer } from './Composer';
import { MissionOverviewMap } from './MissionOverviewMap';

interface ServiceStatusItem {
  id: string;
  name: string;
  category: string;
  status: string;
  detail: string;
}

interface DemoStatusPayload {
  checkedAtIso: string;
  primaryGeography: string;
  services: ServiceStatusItem[];
  historicalArchive: {
    available: boolean;
    dateRange: [string, string] | null;
  };
}

interface WelcomeScreenProps {
  language: LanguageCode;
  vessel: VesselClass;
  harborId: string | null;
  scenario: DemoScenarioId;
  isBusy: boolean;
  onSelectHarbor: (harborId: string | null) => void;
  onSelectScenarioMode: (mode: DemoScenarioId) => void;
  onRunPreconfiguredDemo: (demo: PreconfiguredDemoScenario) => void;
  onSend: (query: string) => void;
}

function statusIndicator(status: string): { symbol: string; label: string; cls: string } {
  switch (status) {
    case 'OPERATIONAL':
      return { symbol: '●', label: 'Ready', cls: 'text-emerald-700 dark:text-emerald-400' };
    case 'LIVE_VALIDATED':
      return { symbol: '●', label: 'Live Ready', cls: 'text-emerald-700 dark:text-emerald-400' };
    case 'GUARDED_ACTIVE':
      return { symbol: '●', label: 'Safety Lock On', cls: 'text-emerald-700 dark:text-emerald-400' };
    case 'CONFIGURED':
      return { symbol: '●', label: 'Ready', cls: 'text-[var(--orca-cerulean)]' };
    case 'FALLBACK_ONLY':
      return { symbol: '▲', label: 'Backup Mode', cls: 'text-amber-700 dark:text-amber-400' };
    case 'AWAITING_CREDENTIALS':
      return { symbol: '▲', label: 'Key Needed', cls: 'text-amber-700 dark:text-amber-400' };
    case 'ACCESS_BLOCKED':
    default:
      return { symbol: '✖', label: 'Restricted', cls: 'text-rose-700 dark:text-rose-400' };
  }
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  language,
  vessel,
  harborId,
  scenario,
  isBusy,
  onSelectHarbor,
  onSelectScenarioMode,
  onRunPreconfiguredDemo,
  onSend,
}) => {
  const prefersReduced = useReducedMotion();
  const [statusData, setStatusData] = useState<DemoStatusPayload | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/demo/status')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: DemoStatusPayload) => {
        if (!cancelled) setStatusData(json);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusError(err instanceof Error ? err.message : 'Status API unreachable');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const harbor = harborId ? getHarborById(harborId) : null;
  const enterTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const };

  const modeLabel =
    scenario === 'live'
      ? 'Live Weather + Forecast'
      : scenario === 'historical_replay'
        ? 'Past Weather Archive (2024–2026)'
        : 'Test Mode';

  return (
    <div className="flex-1 overflow-y-auto orca-scroll px-4 sm:px-6 lg:px-8 py-6 relative z-10">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={enterTransition}
        className="mx-auto w-full max-w-[1260px] space-y-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (7 cols): Clean Editorial Intro, Pipeline Ribbon, Composer & Prompts */}
          <div className="lg:col-span-7 space-y-5">
            {/* Editorial Headline & Unboxed Telemetry Metadata */}
            <header className="space-y-3 pb-4 border-b border-[var(--orca-glass-border)]">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--orca-muted)]">
                <span className="font-medium text-[var(--orca-cerulean)]">Indian Coastal &amp; Maritime Safety Guide</span>
                <span aria-hidden="true">·</span>
                <span>{harbor ? `${harbor.name}, ${harbor.state}` : '13 Harbors · Indian Seas'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-data">{modeLabel}</span>
              </div>

              <h1
                className="font-editorial text-2xl sm:text-[32px] font-semibold tracking-tight text-[var(--orca-ink)] leading-[1.16]"
                style={{ textWrap: 'balance' }}
              >
                Sea safety, weather forecasts, and route guidance for Indian waters.
              </h1>

              <p className="text-sm leading-relaxed text-[var(--orca-body)] max-w-[64ch]">
                Built for fishermen, boat captains, voyagers, and marine officers. Checks waves, wind, tides, sea borders, and fishing zones against your boat&apos;s safe limits in plain coastal language or voice readout.
              </p>

              {/* Hairline-Separated 4-Stage Pipeline */}
              <div className="grid grid-cols-2 sm:grid-cols-4 pt-2 border-t border-[var(--orca-glass-border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--orca-glass-border)]">
                {[
                  { num: '01', name: 'Understand', desc: 'Harbor, boat & language' },
                  { num: '02', name: 'Sea & Weather', desc: 'Waves, wind, tides & maps' },
                  { num: '03', name: 'Safety Check', desc: 'Wave, storm & border rules' },
                  { num: '04', name: 'Clear Advice', desc: 'Plain words + voice audio' },
                ].map((stage, idx) => (
                  <div
                    key={stage.num}
                    className={`py-2 ${idx === 0 ? 'sm:pr-3' : 'sm:px-3'}`}
                  >
                    <div className="text-[11px] font-mono-data text-[var(--orca-cerulean)] font-semibold">
                      {stage.num}. {stage.name}
                    </div>
                    <div className="text-[11.5px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                      {stage.desc}
                    </div>
                  </div>
                ))}
              </div>
            </header>

            {/* Focused Primary Composer */}
            <div className="space-y-3">
              <Composer
                language={language}
                vessel={vessel}
                activeHarborName={harbor ? harbor.name : null}
                disabled={isBusy}
                onSubmit={onSend}
                centered
              />

              {/* Clean Unboxed Suggested Prompts */}
              <div className="pt-1">
                <div className="text-xs font-medium text-[var(--orca-muted)] mb-1.5">
                  {harbor ? `Quick questions for ${harbor.name} or any Indian coast` : 'Tap a question below, or speak in your language'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-[var(--orca-glass-border)]">
                  {DEMO_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSend(q)}
                      className="text-left border-b border-[var(--orca-glass-border)] sm:odd:border-r sm:odd:pr-3 sm:even:pl-3 py-2.5 flex items-start justify-between gap-2 hover:bg-[var(--orca-cerulean-soft)]/45 px-1.5 transition-colors cursor-pointer group"
                    >
                      <span className="text-[12.5px] leading-snug text-[var(--orca-ink)] group-hover:text-[var(--orca-cerulean)]">
                        {q}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--orca-muted)] group-hover:text-[var(--orca-cerulean)] shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scenario Runs (Single-Elevation Cards) */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--orca-ink)]">
                  Quick Guided Checks
                </span>
                {scenario !== 'historical_replay' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectHarbor('ratnagiri');
                      onSelectScenarioMode('historical_replay');
                    }}
                    className="text-xs font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
                  >
                    Try Past Date Replay (Dec 14)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectScenarioMode('live')}
                    className="text-xs font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
                  >
                    Back to Live Weather
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {PRECONFIGURED_DEMO_SCENARIOS.map((demo) => (
                  <button
                    key={demo.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRunPreconfiguredDemo(demo)}
                    className="orca-panel text-left rounded-xl p-3.5 hover:border-[var(--orca-cerulean)]/55 transition-colors cursor-pointer group flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono-data text-[var(--orca-cerulean)] font-semibold">
                        <span>{demo.badge}</span>
                        <Play className="w-3 h-3 opacity-70 group-hover:opacity-100" />
                      </div>
                      <div className="text-[13.5px] font-semibold text-[var(--orca-ink)] mt-1 leading-snug">
                        {demo.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--orca-muted)] mt-1 leading-snug">
                        {demo.subtitle}
                      </div>
                    </div>
                    <div className="text-[10.5px] font-mono-data text-[var(--orca-muted)] border-t border-[var(--orca-glass-border)] pt-2">
                      {demo.preferredViewNote}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Coastal Surveillance Map + Clean Hairline Feed Matrix */}
          <div className="lg:col-span-5 space-y-4">
            <MissionOverviewMap selectedHarborId={harborId} onSelectHarbor={onSelectHarbor} />

            {/* Clean Hairline-Divided Feed Readiness List */}
            <div className="orca-panel rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--orca-ink)]">
                  <Activity className="w-4 h-4 text-[var(--orca-cerulean)]" />
                  <span>Live Data Sources</span>
                </div>
                <span className="font-mono-data text-[11px] text-[var(--orca-muted)]">
                  Live Check
                </span>
              </div>

              {statusError ? (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span>Source check offline ({statusError}). Built-in safety rules remain active.</span>
                </div>
              ) : !statusData ? (
                <div className="text-xs text-[var(--orca-muted)] py-2">
                  Checking weather forecasts &amp; satellite feeds…
                </div>
              ) : (
                <div className="divide-y divide-[var(--orca-glass-border)]">
                  {statusData.services.map((svc) => {
                    const ind = statusIndicator(svc.status);
                    return (
                      <div
                        key={svc.id}
                        className="py-2 flex items-start justify-between gap-3 text-xs first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--orca-ink)] truncate">
                            {svc.name}
                          </div>
                          <div className="text-[11px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                            {svc.detail}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium shrink-0 whitespace-nowrap ${ind.cls}`}
                        >
                          {ind.symbol} {ind.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="text-[11px] text-[var(--orca-muted)] border-t border-[var(--orca-glass-border)] pt-2 flex flex-wrap gap-x-2 gap-y-0.5">
                <span>Live: Satellites &amp; Ocean Maps</span>
                <span aria-hidden="true">·</span>
                <span>Forecast: Weather Model &amp; Tide Estimate</span>
                <span aria-hidden="true">·</span>
                <span>Archive: 2024–2026</span>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
