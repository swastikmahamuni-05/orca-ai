import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Database,
  Layers,
  Loader2,
  Route,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { getLanguageConfig } from '../../data/languages';
import {
  AgentTraceStep,
  ArtifactBundle,
  ArtifactTabId,
  ChatMessage,
  ThemeMode,
} from '../../data/types';
import { getUiStrings } from '../../data/uiStrings';

interface MessageListProps {
  messages: ChatMessage[];
  activeTrace: AgentTraceStep[] | null;
  theme: ThemeMode;
  activeArtifactId: string | null;
  onOpenArtifact: (artifact: ArtifactBundle, tab?: ArtifactTabId) => void;
}

function getDataBadge(msg: ChatMessage): { label: string; cls: string } {
  const src = msg.marine?.source;
  if (src === 'unavailable') {
    return {
      label: 'UNAVAILABLE TELEMETRY',
      cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    };
  }
  if (src === 'historical-replay') {
    return {
      label: `HISTORICAL REPLAY (${msg.marine?.historicalReplayDate ?? 'Archive'})`,
      cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    };
  }
  if (src === 'scenario-override') {
    return {
      label: 'DEMO SCENARIO',
      cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    };
  }
  return {
    label: src === 'incois-thredds+open-meteo' ? 'LIVE INCOIS + MODEL ESTIMATE' : 'MODEL ESTIMATE (Open-Meteo)',
    cls: 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)] border-[var(--orca-cerulean)]/30',
  };
}

const DecisionResultPanel: React.FC<{ msg: ChatMessage }> = ({ msg }) => {
  const [rulesOpen, setRulesOpen] = useState(false);
  if (!msg.safety || !msg.marine) return null;

  const {
    verdict,
    vesselName,
    vesselWaveLimitM,
    vesselWindLimitKmh,
    peakWave24hM,
    peakWind24hKmh,
    peakGust24hKmh,
    limitingFactor,
    deterministicRulesTriggered,
  } = msg.safety;

  const ui = getUiStrings(msg.language);
  const dataBadge = getDataBadge(msg);
  const validHours = msg.marine.hourly24h.filter((h) => Number.isFinite(h.waveHeightM)).length;
  const totalHours = msg.marine.hourly24h.length;
  const fetchedMs = Date.parse(msg.marine.fetchedAtIso);
  const refMs =
    msg.marine.source === 'historical-replay'
      ? fetchedMs
      : Date.parse(msg.timestampIso) || Date.now();
  const ageHours = Number.isFinite(fetchedMs)
    ? Math.max(0, Math.round((refMs - fetchedMs) / 3600000))
    : null;
  const freshnessText =
    ageHours === null
      ? 'Invalid timestamp'
      : msg.marine.source === 'historical-replay'
        ? `Replay baseline (${msg.marine.historicalReplayDate ?? 'Stored archive'})`
        : ageHours > 24
          ? `Stale (${ageHours}h old)`
          : `Fresh (${ageHours}h old)`;

  const tone =
    verdict === 'UNSAFE'
      ? {
          border: 'border-rose-500/40 dark:border-rose-400/40',
          bg: 'bg-rose-500/[0.06] dark:bg-rose-500/[0.11]',
          badgeBg: 'bg-rose-600 text-white',
          text: 'text-rose-700 dark:text-rose-300',
          Icon: ShieldAlert,
          label: ui.verdictUnsafe,
        }
      : verdict === 'CAUTION'
        ? {
            border: 'border-amber-500/40 dark:border-amber-400/40',
            bg: 'bg-amber-500/[0.07] dark:bg-amber-500/[0.11]',
            badgeBg: 'bg-amber-600 text-white',
            text: 'text-amber-800 dark:text-amber-300',
            Icon: AlertTriangle,
            label: ui.verdictCaution,
          }
        : {
            border: 'border-emerald-600/35 dark:border-emerald-400/35',
            bg: 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.10]',
            badgeBg: 'bg-emerald-600 text-white',
            text: 'text-emerald-800 dark:text-emerald-300',
            Icon: ShieldCheck,
            label: ui.verdictSafe,
          };

  const Icon = tone.Icon;
  const fmtWave = Number.isFinite(peakWave24hM) ? `${peakWave24hM.toFixed(2)} m` : 'Unavailable';
  const fmtWind = Number.isFinite(peakWind24hKmh) ? `${peakWind24hKmh.toFixed(0)} km/h` : 'Unavailable';
  const fmtGust = Number.isFinite(peakGust24hKmh) ? `${peakGust24hKmh.toFixed(0)} km/h` : 'Unavailable';

  return (
    <div className={`rounded-xl border px-4 py-3 mb-3.5 space-y-2.5 ${tone.border} ${tone.bg}`}>
      {/* Header row: Verdict + Harbor/Vessel + Data Class */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold tracking-wide ${tone.badgeBg}`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{verdict}</span>
          </span>
          <div className="text-xs font-semibold text-[var(--orca-ink)] truncate">
            {msg.marine.harborName} · {vesselName}
          </div>
        </div>

        <span
          className={`text-[10px] font-mono-data font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${dataBadge.cls}`}
        >
          {dataBadge.label}
        </span>
      </div>

      {/* Verdict Summary + Telemetry Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded-lg bg-[var(--orca-canvas)]/75 border border-[var(--orca-glass-border)] px-2.5 py-1.5">
          <div className="text-[10px] text-[var(--orca-muted)]">24h Peak Wave</div>
          <div className="font-telemetry font-semibold text-[var(--orca-ink)]">
            {fmtWave} <span className="text-[10px] font-normal text-[var(--orca-muted)]">/ {vesselWaveLimitM}m</span>
          </div>
        </div>
        <div className="rounded-lg bg-[var(--orca-canvas)]/75 border border-[var(--orca-glass-border)] px-2.5 py-1.5">
          <div className="text-[10px] text-[var(--orca-muted)]">Wind / Gusts</div>
          <div className="font-telemetry font-semibold text-[var(--orca-ink)]">
            {fmtWind} · {fmtGust} <span className="text-[10px] font-normal text-[var(--orca-muted)]">/ {vesselWindLimitKmh}</span>
          </div>
        </div>
        <div className="rounded-lg bg-[var(--orca-canvas)]/75 border border-[var(--orca-glass-border)] px-2.5 py-1.5">
          <div className="text-[10px] text-[var(--orca-muted)]">Data Completeness</div>
          <div className="font-telemetry font-semibold text-[var(--orca-ink)]">
            {totalHours > 0 ? `${validHours}/${totalHours} hrs` : '0/24 (Empty)'}
          </div>
        </div>
        <div className="rounded-lg bg-[var(--orca-canvas)]/75 border border-[var(--orca-glass-border)] px-2.5 py-1.5">
          <div className="text-[10px] text-[var(--orca-muted)]">Freshness</div>
          <div className="font-telemetry font-semibold text-[var(--orca-ink)] truncate">
            {freshnessText}
          </div>
        </div>
      </div>

      {/* Reason & MPA / Alert disclosure */}
      <div className="text-xs leading-snug text-[var(--orca-body)] space-y-1">
        <div>
          <strong className={tone.text}>{tone.label}:</strong>{' '}
          {msg.critic?.overrideReason ?? limitingFactor}
        </div>

        {(msg.geofence?.insideMpa || msg.critic?.imblCriticalFlagged || msg.marine.cycloneAdvisory || msg.marine.lightningAlert) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10.5px] font-mono-data">
            {msg.geofence?.insideMpa && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                MPA RESTRICTION: Inside {msg.geofence.nearestMpaName}
              </span>
            )}
            {msg.critic?.imblCriticalFlagged && (
              <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35">
                IMBL ALERT: {msg.geofence?.nearestImblDistanceKm} km
              </span>
            )}
            {msg.marine.cycloneAdvisory && (
              <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35">
                CYCLONE: {msg.marine.cycloneAdvisory}
              </span>
            )}
            {msg.marine.lightningAlert && !msg.marine.cycloneAdvisory && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                THUNDERSTORM / LIGHTNING RISK
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer timestamps + Expandable Rules */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--orca-glass-border)] text-[10.5px] text-[var(--orca-muted)]">
        <div className="flex flex-wrap items-center gap-3 font-mono-data">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" /> Assessed: {msg.timestampIso.slice(0, 19).replace('T', ' ')}Z
          </span>
          <span>Forecast: {msg.marine.fetchedAtIso.slice(0, 19).replace('T', ' ')}</span>
          {msg.synthesizerMeta && (
            <span>
              Guard:{' '}
              <strong className={msg.synthesizerMeta.fallbackUsed ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>
                {msg.synthesizerMeta.fallbackUsed ? 'Fallback Active' : 'Verified'}
              </strong>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRulesOpen((o) => !o)}
          className="inline-flex items-center gap-1 font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
        >
          <span>{rulesOpen ? 'Hide Safety Rules' : `Safety Rules (${deterministicRulesTriggered.length})`}</span>
          {rulesOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {rulesOpen && (
        <div className="rounded-lg bg-[var(--orca-canvas)]/80 border border-[var(--orca-glass-border)] p-2.5 text-[11px] font-mono-data space-y-1 text-[var(--orca-body)]">
          {deterministicRulesTriggered.map((rule, idx) => (
            <div key={idx}>• {rule}</div>
          ))}
          {msg.geofence && (
            <div>
              • Geofence: Nearest IMBL {msg.geofence.nearestImblDistanceKm} km ({msg.geofence.nearestImblName}); Nearest MPA {msg.geofence.nearestMpaDistanceKm} km ({msg.geofence.nearestMpaName}).
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const MessageList: React.FC<MessageListProps> = ({
  messages,
  activeTrace,
  activeArtifactId,
  onOpenArtifact,
}) => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [traceExpandedMap, setTraceExpandedMap] = useState<Record<string, boolean>>({});
  const prefersReduced = useReducedMotion();

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null;

  const handleToggleSpeech = (msg: ChatMessage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = msg.content.replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = getLanguageConfig(msg.language).speechLocale;
    utter.rate = 1.0;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="space-y-6 pb-5">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          return (
            <motion.div
              key={msg.id}
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex justify-end"
            >
              <div className="max-w-[82%] sm:max-w-[74%] rounded-2xl rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed bg-[#0F223E] text-[#F8FAFC] dark:bg-[#0273B6]/25 dark:text-[#F1F5F9] dark:border dark:border-[#38BDF8]/25">
                {msg.content}
              </div>
            </motion.div>
          );
        }

        const isConceptual = Boolean(msg.isConceptual);
        const directives = msg.visualDirectives;
        const isActiveArt = Boolean(msg.artifact && msg.artifact.id === activeArtifactId);
        const ui = getUiStrings(msg.language);
        const hasSpeech =
          Boolean(msg.content) && typeof window !== 'undefined' && 'speechSynthesis' in window;
        const hasTrace = Boolean(msg.trace && msg.trace.length > 0);
        // Auto-expand trace on the latest operational message so collaborative architecture is immediately visible
        const traceOpen =
          traceExpandedMap[msg.id] !== undefined
            ? traceExpandedMap[msg.id]
            : !isConceptual && msg.id === lastAssistantId;

        const showDecisionPanel = !isConceptual && Boolean(msg.safety && msg.marine);

        return (
          <motion.article
            key={msg.id}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Decision Intelligence Result Panel */}
            {showDecisionPanel && <DecisionResultPanel msg={msg} />}

            {/* Structured Final Answer */}
            {msg.error ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
                <p className="font-medium mb-1">ORCA Synthesis Error</p>
                <p className="text-xs opacity-90">{msg.error}</p>
              </div>
            ) : (
              <div className="orca-prose">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
              </div>
            )}

            {/* Source Attribution Strip */}
            {!isConceptual && msg.marine && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-mono-data text-[var(--orca-muted)]">
                <Database className="w-3 h-3 text-[var(--orca-cerulean)] shrink-0" />
                <span>Sources:</span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--orca-seafoam)]/70 dark:bg-[#0D213B]">
                  {msg.marine.source === 'historical-replay'
                    ? 'Open-Meteo Marine & ERA5 Historical Archive (Model Estimate)'
                    : msg.marine.source === 'scenario-override'
                      ? 'Demo Scenario Override'
                      : msg.marine.source === 'unavailable'
                        ? 'Marine Telemetry Unavailable'
                        : 'Open-Meteo Marine/ERA5 (Model Estimate)'}
                </span>
                {msg.eo?.liveProvenance?.upstreamSources?.slice(0, 2).map((src) => (
                  <span
                    key={src}
                    className="px-1.5 py-0.5 rounded bg-[var(--orca-seafoam)]/70 dark:bg-[#0D213B]"
                  >
                    {src}
                  </span>
                ))}
              </div>
            )}

            {/* Single Clean Artifact Launcher Card */}
            {!isConceptual && directives?.needsArtifact && msg.artifact && (
              <div className="mt-3.5">
                <button
                  type="button"
                  onClick={() => onOpenArtifact(msg.artifact!, msg.artifact!.preferredTab)}
                  className={`w-full text-left orca-glass rounded-xl px-4 py-3 flex items-center justify-between gap-3 transition-all duration-150 orca-spring hover:-translate-y-0.5 cursor-pointer group ${
                    isActiveArt
                      ? 'ring-1 ring-[var(--orca-cerulean)]/60 border-[var(--orca-cerulean)]/40'
                      : 'hover:border-[var(--orca-cerulean)]/45'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)] flex items-center justify-center shrink-0">
                      {msg.artifact.preferredTab === 'sea3d' ? (
                        <Waves className="w-4 h-4" />
                      ) : msg.artifact.preferredTab === 'water3d' ? (
                        <Layers className="w-4 h-4" />
                      ) : msg.artifact.preferredTab === 'osf_graphs' ? (
                        <BarChart3 className="w-4 h-4" />
                      ) : msg.artifact.preferredTab === 'route_profile' ? (
                        <Route className="w-4 h-4" />
                      ) : msg.artifact.preferredTab === 'sst_anomaly' ? (
                        <TrendingDown className="w-4 h-4" />
                      ) : (
                        <Compass className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[var(--orca-ink)] truncate">
                        {msg.artifact.title}
                      </div>
                      <div className="text-xs text-[var(--orca-muted)] truncate">
                        {msg.artifact.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--orca-cerulean)] shrink-0 whitespace-nowrap group-hover:translate-x-0.5 transition-transform">
                    <span>{ui.openCanvas}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              </div>
            )}

            {/* Speech & Trace Toggle Controls */}
            {(hasSpeech || hasTrace) && (
              <div className="mt-2.5 flex items-center gap-4 text-[11.5px] text-[var(--orca-muted)]">
                {hasSpeech && (
                  <button
                    type="button"
                    onClick={() => handleToggleSpeech(msg)}
                    className="inline-flex items-center gap-1.5 hover:text-[var(--orca-ink)] transition-colors cursor-pointer"
                  >
                    {speakingId === msg.id ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>{ui.stopReadout}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{ui.readAloud}</span>
                      </>
                    )}
                  </button>
                )}

                {hasTrace && (
                  <button
                    type="button"
                    onClick={() =>
                      setTraceExpandedMap((prev) => ({ ...prev, [msg.id]: !traceOpen }))
                    }
                    className="inline-flex items-center gap-1 hover:text-[var(--orca-ink)] transition-colors cursor-pointer font-medium"
                  >
                    {traceOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>4-Stage Multi-Agent Execution Trace</span>
                  </button>
                )}
              </div>
            )}

            {/* Structured 4-Stage Collaborative Execution Trace */}
            <AnimatePresence initial={false}>
              {hasTrace && traceOpen && msg.trace && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-2.5 rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/80 p-3.5 space-y-3 text-xs"
                >
                  {msg.trace.map((step) => (
                    <div
                      key={step.id}
                      className="rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]/70 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2 min-w-0">
                          {step.status === 'warning' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--orca-emerald)] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--orca-ink)]">{step.agent}</div>
                            <div className="text-[var(--orca-muted)] mt-0.5 leading-snug">
                              {step.detail}
                            </div>
                          </div>
                        </div>
                        {typeof step.durationMs === 'number' && (
                          <span className="font-mono-data text-[10.5px] text-[var(--orca-muted)] shrink-0">
                            {step.durationMs}ms
                          </span>
                        )}
                      </div>

                      {step.subItems && step.subItems.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-[var(--orca-glass-border)]/70">
                          {step.subItems.map((sub) => (
                            <div
                              key={sub.label}
                              className="flex items-start gap-1.5 text-[11px] bg-[var(--orca-seafoam)]/40 dark:bg-[#0F223E]/60 rounded px-2 py-1"
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${
                                  sub.status === 'unavailable'
                                    ? 'bg-rose-500'
                                    : sub.status === 'warning'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                }`}
                              />
                              <div className="min-w-0">
                                <span className="font-medium text-[var(--orca-ink)]">{sub.label}:</span>{' '}
                                <span className="text-[var(--orca-muted)]">{sub.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.article>
        );
      })}

      {/* Live Multi-Agent Progress Indicator */}
      <AnimatePresence>
        {activeTrace && activeTrace.length > 0 && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="orca-glass rounded-xl p-3.5 space-y-2 border border-[var(--orca-cerulean)]/35"
          >
            {activeTrace.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between gap-3 text-xs text-[var(--orca-muted)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {step.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-[var(--orca-cerulean)] animate-spin shrink-0" />
                  ) : step.status === 'warning' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--orca-emerald)] shrink-0" />
                  )}
                  <span className="font-semibold text-[var(--orca-ink)] shrink-0">{step.agent}</span>
                  <span className="truncate">{step.detail}</span>
                </div>
                {typeof step.durationMs === 'number' && (
                  <span className="font-mono-data text-[11px] shrink-0">{step.durationMs}ms</span>
                )}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
