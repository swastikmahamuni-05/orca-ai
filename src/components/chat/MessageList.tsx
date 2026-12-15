import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  Loader2,
  ShieldAlert,
  ShieldCheck,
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
import { CausalAnomalyChart } from '../charts/CausalAnomalyChart';
import { SeaStateSafetyChart } from '../charts/SeaStateSafetyChart';

interface MessageListProps {
  messages: ChatMessage[];
  activeTrace: AgentTraceStep[] | null;
  theme: ThemeMode;
  activeArtifactId: string | null;
  onOpenArtifact: (artifact: ArtifactBundle, tab?: ArtifactTabId) => void;
}

const VerdictStrip: React.FC<{ msg: ChatMessage }> = ({ msg }) => {
  if (!msg.safety || !msg.marine) return null;
  const { verdict, vesselName, peakWave24hM, peakWind24hKmh, limitingFactor } = msg.safety;

  const tone =
    verdict === 'UNSAFE'
      ? {
          border: 'border-rose-500/35 dark:border-rose-400/35',
          bg: 'bg-rose-500/[0.07] dark:bg-rose-500/[0.12]',
          text: 'text-rose-700 dark:text-rose-300',
          Icon: ShieldAlert,
          label: 'UNSAFE — DO NOT DEPART',
        }
      : verdict === 'CAUTION'
        ? {
            border: 'border-amber-500/35 dark:border-amber-400/35',
            bg: 'bg-amber-500/[0.08] dark:bg-amber-500/[0.12]',
            text: 'text-amber-800 dark:text-amber-300',
            Icon: AlertTriangle,
            label: 'CAUTION — RESTRICTED WINDOW',
          }
        : {
            border: 'border-emerald-600/30 dark:border-emerald-400/30',
            bg: 'bg-emerald-500/[0.07] dark:bg-emerald-500/[0.11]',
            text: 'text-emerald-800 dark:text-emerald-300',
            Icon: ShieldCheck,
            label: 'SAFE TO OPERATE',
          };

  const Icon = tone.Icon;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 mb-3.5 flex flex-wrap items-center justify-between gap-2 ${tone.border} ${tone.bg}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${tone.text}`} />
        <span className={`text-xs font-semibold tracking-wide ${tone.text}`}>{tone.label}</span>
        <span className="text-xs text-[var(--orca-muted)] hidden sm:inline">·</span>
        <span className="text-xs text-[var(--orca-body)] truncate">{limitingFactor}</span>
      </div>
      <div className="flex items-center gap-2.5 text-xs font-mono-data text-[var(--orca-muted)] shrink-0">
        <span>{vesselName}</span>
        <span>·</span>
        <span>{peakWave24hM.toFixed(2)}m</span>
        <span>·</span>
        <span>{peakWind24hKmh.toFixed(0)} km/h</span>
      </div>
    </div>
  );
};

const ReasoningTraceDrawer: React.FC<{ msg: ChatMessage }> = ({ msg }) => {
  const [open, setOpen] = useState(false);
  if (!msg.trace || msg.trace.length === 0) return null;

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] transition-colors cursor-pointer"
      >
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>View Agent Reasoning &amp; Evidence Trace</span>
        <span className="font-mono-data opacity-70">({msg.trace.length} agents)</span>
      </button>

      {open && (
        <div className="mt-2.5 rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/50 dark:bg-[#0B172A]/70 p-3.5 space-y-2.5 text-xs">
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

          {msg.critic && msg.critic.auditChecks.length > 0 && (
            <div className="pt-2 border-t border-[var(--orca-glass-border)]">
              <div className="font-medium text-[var(--orca-ink)] mb-1">
                Critic Invariants Verified
              </div>
              <ul className="space-y-1 text-[var(--orca-muted)] font-mono-data text-[11px]">
                {msg.critic.auditChecks.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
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
  theme,
  activeArtifactId,
  onOpenArtifact,
}) => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);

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
    <div className="space-y-7 pb-6">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="flex justify-end orca-message-in">
              <div className="max-w-[82%] sm:max-w-[74%] rounded-2xl rounded-br-md px-4 py-3 text-[15px] leading-relaxed bg-[#162A4C] text-[#FAF9F6] dark:bg-[#1982C4]/25 dark:text-[#F1F5F9] dark:border dark:border-[#38BDF8]/25 shadow-sm">
                {msg.content}
              </div>
            </div>
          );
        }

        const isConceptual = Boolean(msg.isConceptual);
        const directives = msg.visualDirectives;
        const isActiveArt = Boolean(msg.artifact && msg.artifact.id === activeArtifactId);

        return (
          <article key={msg.id} className="orca-message-in">
            {/* Deterministic Safety Banner — operational queries only */}
            {!isConceptual && <VerdictStrip msg={msg} />}

            {/* Main Editorial Prose */}
            {msg.error ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
                <p className="font-medium mb-1">Gemini Synthesis Error</p>
                <p className="text-xs opacity-90">{msg.error}</p>
              </div>
            ) : (
              <div className="orca-prose">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
              </div>
            )}

            {/* Voice Readout action */}
            {msg.content && typeof window !== 'undefined' && 'speechSynthesis' in window && (
              <div className="mt-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleToggleSpeech(msg)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-cerulean)] transition-colors cursor-pointer"
                >
                  {speakingId === msg.id ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Stop readout</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Read aloud ({getLanguageConfig(msg.language).speechLocale})</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Inline Interactive Charts — ONLY when operational query benefits from time-series */}
            {!isConceptual &&
              directives?.needsInlineChart &&
              directives.chartType === 'sea_state' &&
              msg.marine &&
              msg.safety && (
                <SeaStateSafetyChart marine={msg.marine} safety={msg.safety} theme={theme} />
              )}

            {!isConceptual &&
              directives?.needsInlineChart &&
              directives.chartType === 'causal_anomaly' &&
              msg.eo &&
              msg.planner && (
                <CausalAnomalyChart eo={msg.eo} harbor={msg.planner.harbor} theme={theme} />
              )}

            {/* Clickable Claude-style Artifact Attachment Card — operational queries only */}
            {!isConceptual && directives?.needsArtifact && msg.artifact && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => onOpenArtifact(msg.artifact!, msg.artifact!.preferredTab)}
                  className={`w-full text-left orca-glass rounded-2xl p-4 flex items-center justify-between gap-4 transition-all duration-200 orca-spring hover:-translate-y-0.5 cursor-pointer group ${
                    isActiveArt
                      ? 'ring-2 ring-[var(--orca-cerulean)]/50'
                      : 'hover:border-[var(--orca-cerulean)]/45'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)] flex items-center justify-center shrink-0">
                      {msg.artifact.preferredTab === 'sea3d' ? (
                        <Waves className="w-5 h-5" />
                      ) : msg.artifact.preferredTab === 'water3d' ? (
                        <Layers className="w-5 h-5" />
                      ) : (
                        <Compass className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[var(--orca-ink)] truncate">
                        {msg.artifact.title}
                      </div>
                      <div className="text-xs text-[var(--orca-muted)] truncate mt-0.5">
                        {msg.artifact.subtitle} · A* {msg.artifact.route.distanceKm} km (
                        {msg.artifact.route.distanceNm} NM)
                      </div>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--orca-cerulean)] shrink-0 whitespace-nowrap group-hover:translate-x-0.5 transition-transform">
                    <span>Open Canvas</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              </div>
            )}

            {/* Collapsible Reasoning & Evidence Trace — operational queries only */}
            {!isConceptual && <ReasoningTraceDrawer msg={msg} />}
          </article>
        );
      })}

      {/* Live Multi-Agent Streaming Step Ticker */}
      {activeTrace && activeTrace.length > 0 && (
        <div className="orca-glass rounded-2xl p-4 space-y-2.5 orca-message-in">
          <div className="text-xs font-medium text-[var(--orca-ink)] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 text-[var(--orca-cerulean)] animate-spin" />
            <span>Collaborating across ORCA marine agents…</span>
          </div>
          <div className="space-y-1.5">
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
                  <span className="font-medium text-[var(--orca-ink)] shrink-0">
                    {step.agent}
                  </span>
                  <span className="truncate">{step.detail}</span>
                </div>
                {typeof step.durationMs === 'number' && (
                  <span className="font-mono-data text-[11px] shrink-0">{step.durationMs}ms</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
