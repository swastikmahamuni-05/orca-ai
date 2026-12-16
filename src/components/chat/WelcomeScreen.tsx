import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Compass,
  Play,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  DEMO_QUESTIONS,
  PreconfiguredDemoScenario,
  PRECONFIGURED_DEMO_SCENARIOS,
} from '../../data/demoScenarios';
import { getHarborById } from '../../data/harbors';
import { DemoScenarioId, LanguageCode, VesselClass } from '../../data/types';
import { WhaleTailEmblem } from './BrandArt';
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
  harborId: string;
  scenario: DemoScenarioId;
  isBusy: boolean;
  onSelectHarbor: (harborId: string) => void;
  onSelectScenarioMode: (mode: DemoScenarioId) => void;
  onRunPreconfiguredDemo: (demo: PreconfiguredDemoScenario) => void;
  onSend: (query: string) => void;
}

function statusPillStyle(status: string): string {
  switch (status) {
    case 'OPERATIONAL':
    case 'LIVE_VALIDATED':
    case 'GUARDED_ACTIVE':
    case 'CONFIGURED':
      return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'FALLBACK_ONLY':
    case 'AWAITING_CREDENTIALS':
      return 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'ACCESS_BLOCKED':
    default:
      return 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30';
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

  const harbor = getHarborById(harborId);
  const enterTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <div className="flex-1 overflow-y-auto orca-scroll px-4 sm:px-6 lg:px-8 py-5 relative z-10">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={enterTransition}
        className="mx-auto w-full max-w-[1280px] space-y-5"
      >
        {/* Top Hero & Dual-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (7 cols): Identity, 4-Stage Pipeline, Composer, 6 Questions */}
          <div className="lg:col-span-7 space-y-4">
            {/* Mission Identity Card */}
            <div className="orca-glass rounded-xl p-5 border border-[var(--orca-glass-border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <WhaleTailEmblem className="w-10 h-10 shrink-0" />
                  <div>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orca-ink)] leading-none">
                      ORCA
                    </h1>
                    <p className="text-xs sm:text-sm font-medium text-[var(--orca-cerulean)] mt-1">
                      Marine Ecosystem Reasoning with Collaborative Agents
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-data">
                  <span className="px-2 py-0.5 rounded border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/70 dark:bg-[#0D213B] text-[var(--orca-ink)]">
                    Region: {harbor.name}, {harbor.state}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      scenario === 'historical_replay'
                        ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                        : scenario === 'live'
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {scenario === 'live'
                      ? 'LIVE + MODEL ESTIMATE'
                      : scenario === 'historical_replay'
                        ? 'HISTORICAL REPLAY'
                        : 'DEMO SCENARIO'}
                  </span>
                </div>
              </div>

              <p className="text-xs sm:text-[13.5px] leading-relaxed text-[var(--orca-body)]">
                An intelligent marine decision-support platform combining oceanographic data,
                collaborative AI agents, geospatial intelligence, and deterministic maritime safety
                assessment.
              </p>

              {/* 4-Stage Collaborative Architecture Flow */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {[
                  { stage: 'Stage 1', name: 'Planner Agent', desc: 'Intent, harbor, vessel, language', Icon: Sparkles },
                  { stage: 'Stage 2', name: 'Parallel Tools', desc: 'Open-Meteo, NASA, INCOIS, A*', Icon: Compass },
                  { stage: 'Stage 3', name: 'Safety Critic', desc: 'Deterministic envelope & MPA lock', Icon: ShieldCheck },
                  { stage: 'Stage 4', name: 'Guarded Gemini', desc: '11-language synthesis + guard', Icon: Bot },
                ].map(({ stage, name, desc, Icon }) => (
                  <div
                    key={stage}
                    className="rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]/70 px-2.5 py-2"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-data uppercase text-[var(--orca-cerulean)] font-semibold">
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{stage}</span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--orca-ink)] mt-0.5">{name}</div>
                    <div className="text-[10.5px] text-[var(--orca-muted)] leading-tight mt-0.5">
                      {desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Marine Assistant Composer */}
            <div className="orca-glass rounded-xl p-4 border border-[var(--orca-glass-border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--orca-ink)]">
                  Conversational Marine Assistant
                </span>
                <div className="flex items-center gap-2 text-[11px] text-[var(--orca-muted)]">
                  <span>Harbor: <strong className="text-[var(--orca-ink)]">{harbor.name}</strong></span>
                  <span>·</span>
                  <span>Vessel: <strong className="text-[var(--orca-ink)]">{vessel.shortName}</strong></span>
                </div>
              </div>

              <Composer
                language={language}
                vessel={vessel}
                activeHarborName={harbor.name}
                disabled={isBusy}
                onSubmit={onSend}
                centered
              />

              {/* 6 Prepopulated Demonstration Questions */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-medium text-[var(--orca-muted)]">
                  Demonstration Queries ({harbor.name} Focus):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {DEMO_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSend(q)}
                      className="text-left rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]/70 hover:border-[var(--orca-cerulean)]/55 hover:bg-[var(--orca-cerulean-soft)]/45 px-3 py-2 flex items-start justify-between gap-2 transition cursor-pointer group"
                    >
                      <span className="text-[12px] leading-snug text-[var(--orca-ink)] group-hover:text-[var(--orca-cerulean)]">
                        {q}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--orca-muted)] group-hover:text-[var(--orca-cerulean)] shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3 Preconfigured One-Click Demonstration Scenarios */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--orca-muted)]">
                  Preconfigured Demonstration Scenarios (One-Click Execution)
                </span>
                {scenario !== 'historical_replay' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectHarbor('ratnagiri');
                      onSelectScenarioMode('historical_replay');
                    }}
                    className="text-[11px] font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
                  >
                    Switch to Historical Replay (2026-12-14)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectScenarioMode('live')}
                    className="text-[11px] font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
                  >
                    Switch to Live Feeds
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PRECONFIGURED_DEMO_SCENARIOS.map((demo) => (
                  <button
                    key={demo.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRunPreconfiguredDemo(demo)}
                    className="orca-glass text-left rounded-xl p-3.5 border border-[var(--orca-glass-border)] hover:border-[var(--orca-cerulean)]/60 hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-mono-data uppercase font-semibold text-[var(--orca-cerulean)]">
                          {demo.badge}
                        </span>
                        <Play className="w-3.5 h-3.5 text-[var(--orca-cerulean)] opacity-75 group-hover:opacity-100" />
                      </div>
                      <div className="text-[13px] font-semibold text-[var(--orca-ink)] mt-1">
                        {demo.title}
                      </div>
                      <div className="text-[11px] text-[var(--orca-muted)] mt-1 leading-snug">
                        {demo.subtitle}
                      </div>
                    </div>
                    <div className="text-[10px] font-mono-data text-[var(--orca-muted)] border-t border-[var(--orca-glass-border)] pt-1.5">
                      {demo.preferredViewNote}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Coastal Surveillance Map + Per-Service Status Matrix */}
          <div className="lg:col-span-5 space-y-4">
            <MissionOverviewMap selectedHarborId={harborId} onSelectHarbor={onSelectHarbor} />

            {/* Live Per-Service Integration Status Panel */}
            <div className="orca-glass rounded-xl p-3.5 border border-[var(--orca-glass-border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--orca-ink)]">
                  <Activity className="w-4 h-4 text-[var(--orca-cerulean)]" />
                  <span>Connected Data-Source &amp; Agent Status</span>
                </div>
                <span className="font-mono-data text-[10px] text-[var(--orca-muted)]">
                  Per-Service Verification
                </span>
              </div>

              {statusError ? (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span>Backend status probe unavailable ({statusError}). Offline fallback remains functional.</span>
                </div>
              ) : !statusData ? (
                <div className="text-xs text-[var(--orca-muted)] py-2">
                  Probing Express, Python &amp; satellite integration readiness…
                </div>
              ) : (
                <div className="space-y-1.5">
                  {statusData.services.map((svc) => (
                    <div
                      key={svc.id}
                      className="rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]/60 px-2.5 py-2 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-[var(--orca-cerulean)] shrink-0" />
                          <span className="font-medium text-[var(--orca-ink)] truncate">
                            {svc.name}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[var(--orca-muted)] mt-0.5 leading-snug">
                          {svc.detail}
                        </div>
                      </div>
                      <span
                        className={`text-[9.5px] font-mono-data font-semibold px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap ${statusPillStyle(
                          svc.status,
                        )}`}
                      >
                        {svc.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="text-[10.5px] text-[var(--orca-muted)] border-t border-[var(--orca-glass-border)] pt-2 flex flex-wrap gap-x-3 gap-y-1">
                <span><strong>LIVE:</strong> NASA OB_CLOUD &amp; WMS</span>
                <span><strong>MODEL ESTIMATE:</strong> Open-Meteo/ERA5 &amp; Harmonic Tides</span>
                <span><strong>HISTORICAL:</strong> 2024–2026 Archive</span>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
