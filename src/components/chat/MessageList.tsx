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
  Compass,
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

const VerdictStrip: React.FC<{ msg: ChatMessage }> = ({ msg }) => {
  if (!msg.safety || !msg.marine) return null;
  const { verdict, peakWave24hM, peakWind24hKmh } = msg.safety;
  const ui = getUiStrings(msg.language);

  const tone =
    verdict === 'UNSAFE'
      ? {
          border: 'border-rose-500/35 dark:border-rose-400/35',
          bg: 'bg-rose-500/[0.06] dark:bg-rose-500/[0.11]',
          text: 'text-rose-700 dark:text-rose-300',
          Icon: ShieldAlert,
          label: ui.verdictUnsafe,
        }
      : verdict === 'CAUTION'
        ? {
            border: 'border-amber-500/35 dark:border-amber-400/35',
            bg: 'bg-amber-500/[0.07] dark:bg-amber-500/[0.11]',
            text: 'text-amber-800 dark:text-amber-300',
            Icon: AlertTriangle,
            label: ui.verdictCaution,
          }
        : {
            border: 'border-emerald-600/30 dark:border-emerald-400/30',
            bg: 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.10]',
            text: 'text-emerald-800 dark:text-emerald-300',
            Icon: ShieldCheck,
            label: ui.verdictSafe,
          };

  const Icon = tone.Icon;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2 mb-3 flex items-center justify-between gap-3 ${tone.border} ${tone.bg}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${tone.text}`} />
        <span className={`text-xs font-semibold tracking-wide truncate ${tone.text}`}>
          {tone.label}
        </span>
      </div>
      <div className="text-xs font-telemetry text-[var(--orca-muted)] shrink-0">
        {peakWave24hM.toFixed(2)} m · {peakWind24hKmh.toFixed(0)} km/h
      </div>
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
  const [openTraceId, setOpenTraceId] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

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
        const traceOpen = openTraceId === msg.id;
        const hasSpeech =
          Boolean(msg.content) && typeof window !== 'undefined' && 'speechSynthesis' in window;
        const hasTrace = !isConceptual && Boolean(msg.trace && msg.trace.length > 0);

        const intent = msg.planner?.intent;
        const showVerdictStrip =
          !isConceptual &&
          (msg.safety?.verdict === 'UNSAFE' ||
            Boolean(msg.critic?.imblCriticalFlagged) ||
            intent === 'safety_tomorrow' ||
            intent === 'cyclone_alerts' ||
            intent === 'tides_weather' ||
            intent === 'safe_route' ||
            intent === 'hazards_geofence' ||
            intent === 'general_operational');

        return (
          <motion.article
            key={msg.id}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Compact Safety Verdict — shown for safety/weather/route queries or active alerts */}
            {showVerdictStrip && <VerdictStrip msg={msg} />}

            {/* Direct Concise Answer */}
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

            {/* Quiet Single-Line Secondary Controls */}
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
                    onClick={() => setOpenTraceId(traceOpen ? null : msg.id)}
                    className="inline-flex items-center gap-1 hover:text-[var(--orca-ink)] transition-colors cursor-pointer"
                  >
                    {traceOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>{ui.agentTraceTitle}</span>
                  </button>
                )}
              </div>
            )}

            {/* On-Demand Reasoning & Provenance Drawer */}
            <AnimatePresence initial={false}>
              {hasTrace && traceOpen && msg.trace && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-2.5 rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 p-3.5 space-y-2 text-xs"
                >
                  {msg.trace.map((step) => (
                    <div key={step.id} className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0">
                        {step.status === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--orca-coral)] shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--orca-emerald)] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--orca-ink)]">{step.agent}</div>
                          <div className="text-[var(--orca-muted)] mt-0.5 leading-relaxed">
                            {step.detail}
                          </div>
                        </div>
                      </div>
                      {typeof step.durationMs === 'number' && (
                        <span className="font-mono-data text-[11px] text-[var(--orca-muted)] shrink-0">
                          {step.durationMs}ms
                        </span>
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
            className="orca-glass rounded-xl p-3.5 space-y-1.5"
          >
            {activeTrace.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between gap-3 text-xs text-[var(--orca-muted)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {step.status === 'running' ? (
                    <Loader2 className="w-3 h-3 text-[var(--orca-cerulean)] animate-spin shrink-0" />
                  ) : step.status === 'warning' ? (
                    <AlertTriangle className="w-3 h-3 text-[var(--orca-coral)] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 text-[var(--orca-emerald)] shrink-0" />
                  )}
                  <span className="font-medium text-[var(--orca-ink)] shrink-0">{step.agent}</span>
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
