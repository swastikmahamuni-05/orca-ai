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
  activeArtifactTab?: ArtifactTabId | null;
  onOpenArtifact: (artifact: ArtifactBundle, tab?: ArtifactTabId) => void;
}

function getDataBadge(msg: ChatMessage): { label: string; cls: string } {
  const src = msg.marine?.source;
  if (src === 'unavailable') {
    return {
      label: 'Weather Feed Offline',
      cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    };
  }
  if (src === 'historical-replay') {
    return {
      label: `Past Archive (${msg.marine?.historicalReplayDate ?? 'Saved'})`,
      cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    };
  }
  if (src === 'scenario-override') {
    return {
      label: 'Practice Scenario',
      cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    };
  }
  return {
    label: src === 'incois-thredds+open-meteo' ? 'Live Sea Data + Forecast' : 'Weather & Sea Forecast',
    cls: 'bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)] border-[var(--orca-cerulean)]/30',
  };
}

function formatReadableTime(iso?: string): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 16).replace('T', ' ');
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatFriendlySource(src: string): string {
  if (src.includes('PFZ-TUNA-SST-CHL:sst')) return 'INCOIS Water Temp Map';
  if (src.includes('PFZ-TUNA-SST-CHL:chl')) return 'INCOIS Plankton Map';
  if (src.includes('PFZ_Bathymetry')) return 'INCOIS Sea Depth Map';
  if (src.includes('NASA') || src.includes('Earthdata')) return 'NASA Satellite Ocean Color';
  if (src.includes('INCOIS')) return 'INCOIS Marine Service';
  return src;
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
      ? 'Invalid time'
      : msg.marine.source === 'historical-replay'
        ? `Saved date (${msg.marine.historicalReplayDate ?? 'Archive'})`
        : ageHours === 0
          ? 'Updated just now'
          : ageHours > 24
            ? `Older data (${ageHours}h ago)`
            : `${ageHours}h ago`;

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
  const hasWave = Number.isFinite(peakWave24hM);
  const hasWind = Number.isFinite(peakWind24hKmh);
  const hasGust = Number.isFinite(peakGust24hKmh);

  return (
    <div className={`rounded-xl border px-4 py-3 mb-3.5 space-y-2.5 ${tone.border} ${tone.bg}`}>
      {/* Header row: Verdict + Harbor/Vessel + Source */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--orca-glass-border)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${tone.text}`}>
            <Icon className="w-4 h-4 shrink-0" />
            <span>{tone.label}</span>
          </span>
          <span aria-hidden="true" className="text-[var(--orca-muted)]">·</span>
          <div className="text-xs font-semibold text-[var(--orca-ink)] truncate">
            {msg.marine.harborName} · {vesselName}
          </div>
        </div>

        <span className="text-[11px] font-mono-data text-[var(--orca-muted)] whitespace-nowrap">
          {dataBadge.label}
        </span>
      </div>

      {/* Borderless Hairline-Divided Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--orca-glass-border)]">
        <div className="py-1.5 sm:pr-3">
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">Highest Waves (24h)</div>
          <div className="mt-1 flex items-baseline">
            <span className="font-telemetry text-lg sm:text-xl font-semibold leading-none text-[var(--orca-ink)]">
              {hasWave ? peakWave24hM.toFixed(2) : 'Unavailable'}
            </span>
            {hasWave && (
              <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">m</span>
            )}
          </div>
          <div className="text-[10.5px] font-mono-data text-[var(--orca-muted)] mt-1">
            Limit {vesselWaveLimitM.toFixed(1)} m
          </div>
        </div>

        <div className="py-1.5 sm:px-3">
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">Wind &amp; Gusts</div>
          <div className="mt-1 flex items-baseline">
            <span className="font-telemetry text-lg sm:text-xl font-semibold leading-none text-[var(--orca-ink)]">
              {hasWind ? peakWind24hKmh.toFixed(0) : 'Unavailable'}
              {hasWind && hasGust ? ` / ${peakGust24hKmh.toFixed(0)}` : ''}
            </span>
            {hasWind && (
              <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">km/h</span>
            )}
          </div>
          <div className="text-[10.5px] font-mono-data text-[var(--orca-muted)] mt-1">
            Limit {vesselWindLimitKmh} km/h
          </div>
        </div>

        <div className="py-1.5 sm:px-3">
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">Forecast Hours</div>
          <div className="mt-1 flex items-baseline">
            <span className="font-telemetry text-lg sm:text-xl font-semibold leading-none text-[var(--orca-ink)]">
              {totalHours > 0 ? `${validHours}/${totalHours}` : 'Unavailable'}
            </span>
            {totalHours > 0 && (
              <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">hr</span>
            )}
          </div>
          <div className="text-[10.5px] font-mono-data text-[var(--orca-muted)] mt-1">
            {totalHours > 0 ? 'Hourly points ready' : 'Feed offline'}
          </div>
        </div>

        <div className="py-1.5 sm:pl-3">
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">Last Updated</div>
          <div className="mt-1 font-telemetry text-base sm:text-lg font-semibold leading-tight text-[var(--orca-ink)] truncate">
            {freshnessText}
          </div>
          <div className="text-[10.5px] font-mono-data text-[var(--orca-muted)] mt-1 truncate">
            {formatReadableTime(msg.marine.fetchedAtIso)}
          </div>
        </div>
      </div>

      {/* Reason & Protected Zone / Sea Border alerts */}
      <div className="text-xs leading-snug text-[var(--orca-body)] space-y-1 pt-1 border-t border-[var(--orca-glass-border)]">
        <div>
          <strong className={tone.text}>{tone.label}:</strong>{' '}
          {msg.critic?.overrideReason ?? limitingFactor}
        </div>

        {(msg.geofence?.insideMpa || msg.critic?.imblCriticalFlagged || msg.marine.cycloneAdvisory || msg.marine.lightningAlert) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] font-mono-data">
            {msg.geofence?.insideMpa && (
              <span className="text-amber-700 dark:text-amber-300 font-medium">
                ▲ Protected Zone: Inside {msg.geofence.nearestMpaName}
              </span>
            )}
            {msg.critic?.imblCriticalFlagged && (
              <span className="text-rose-700 dark:text-rose-300 font-medium">
                ✖ Sea Border Alert: {msg.geofence?.nearestImblDistanceKm} km away
              </span>
            )}
            {msg.marine.cycloneAdvisory && (
              <span className="text-rose-700 dark:text-rose-300 font-medium">
                ✖ Cyclone Warning: {msg.marine.cycloneAdvisory}
              </span>
            )}
            {msg.marine.lightningAlert && !msg.marine.cycloneAdvisory && (
              <span className="text-amber-700 dark:text-amber-300 font-medium">
                ▲ Thunderstorm &amp; Lightning Risk
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer timestamps + Expandable Checks */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--orca-glass-border)] text-[10.5px] text-[var(--orca-muted)]">
        <div className="flex flex-wrap items-center gap-2 font-mono-data">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" /> Checked {formatReadableTime(msg.timestampIso)}
          </span>
          {msg.synthesizerMeta && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Safety Check:{' '}
                <strong className={msg.synthesizerMeta.fallbackUsed ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>
                  {msg.synthesizerMeta.fallbackUsed ? 'Offline Backup' : 'Verified'}
                </strong>
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRulesOpen((o) => !o)}
          className="inline-flex items-center gap-1 font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer"
        >
          <span>{rulesOpen ? 'Hide Why' : `Why this rating? (${deterministicRulesTriggered.length})`}</span>
          {rulesOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {rulesOpen && (
        <div className="border-t border-[var(--orca-glass-border)] pt-2 text-[11px] font-mono-data space-y-1 text-[var(--orca-body)]">
          {deterministicRulesTriggered.map((rule, idx) => (
            <div key={idx}>• {rule}</div>
          ))}
          {msg.geofence && (
            <div>
              • Sea Border: {msg.geofence.nearestImblDistanceKm} km away ({msg.geofence.nearestImblName}) · Protected Zone: {msg.geofence.nearestMpaDistanceKm} km away ({msg.geofence.nearestMpaName}).
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface ChatArtifactCard {
  id: string;
  tab: ArtifactTabId;
  matchTabs: ArtifactTabId[];
  title: string;
  subtitle: string;
  ctaLabel: string;
  accentCls: string;
  Icon: typeof Compass;
}

const WMS_CARD_LABELS: Record<string, string> = {
  incois_pfz: 'Fishing Zones',
  incois_sst: 'Water Temp',
  incois_chl: 'Plankton Levels',
  incois_bathymetry: 'Sea Depth & Borders',
  gibs_sst: 'NASA Water Temp',
  gibs_chl: 'NASA Plankton',
  off: 'Coastal Map',
};

function buildChatArtifactCards(artifact: ArtifactBundle): ChatArtifactCard[] {
  const tabs = artifact.availableTabs ?? ['osf_graphs', 'map'];
  const cards: ChatArtifactCard[] = [];

  if (tabs.includes('osf_graphs')) {
    const view = artifact.defaultOsfView ?? (artifact.defaultOsfParam === 'waves' ? 'overview' : artifact.defaultOsfParam) ?? 'overview';
    const horizon = artifact.defaultHorizon ?? '120h';
    const horizonLabel = horizon === '24h' ? '24-Hour' : horizon === '72h' ? '3-Day' : '5-Day';

    const peakWave = Number.isFinite(artifact.safety.peakWave24hM)
      ? `${artifact.safety.peakWave24hM.toFixed(1)} m waves`
      : 'Wave forecast';
    const peakWind = Number.isFinite(artifact.safety.peakWind24hKmh)
      ? `${Math.round(artifact.safety.peakWind24hKmh)} km/h wind`
      : 'Wind';
    const tide = Number.isFinite(artifact.marine.nextHighTide?.heightM)
      ? `High tide ${artifact.marine.nextHighTide.heightM.toFixed(1)} m at ${artifact.marine.nextHighTide.time}`
      : 'Predicted tide';
    const currSst = artifact.marine.hourly24h[0]?.sstC;
    const currSpeed = artifact.marine.hourly24h[0]?.currentSpeedMs;

    let forecastTitle = `${artifact.harbor.name} ${horizonLabel} Forecast`;
    let forecastSubtitle = `${peakWave} · ${peakWind} · ${tide}`;

    if (view === 'tides') {
      forecastTitle = `${artifact.harbor.name} Tide Schedule`;
      forecastSubtitle = `${tide} · Low ${artifact.marine.nextLowTide.heightM.toFixed(1)} m at ${artifact.marine.nextLowTide.time}`;
    } else if (view === 'wind') {
      forecastTitle = `${artifact.harbor.name} ${horizonLabel} Wind Forecast`;
      forecastSubtitle = `Peak wind ${peakWind} · Gusts & direction`;
    } else if (view === 'waves') {
      forecastTitle = `${artifact.harbor.name} ${horizonLabel} Wave Forecast`;
      forecastSubtitle = `Peak ${peakWave} · Swell & wave timing`;
    } else if (view === 'currents') {
      forecastTitle = `${artifact.harbor.name} Sea Currents`;
      forecastSubtitle = currSpeed !== null && currSpeed !== undefined
        ? `Current ${(currSpeed * 1.94384).toFixed(1)} kt · Drift direction`
        : 'Surface water flow speed & direction';
    } else if (view === 'sst') {
      forecastTitle = `${artifact.harbor.name} Water Temperature`;
      forecastSubtitle = currSst !== null && currSst !== undefined
        ? `Sea surface ${currSst.toFixed(1)} °C · ${horizonLabel} trend`
        : `${horizonLabel} water temperature trend`;
    }

    cards.push({
      id: 'forecast',
      tab: 'osf_graphs',
      matchTabs: ['osf_graphs'],
      title: forecastTitle,
      subtitle: forecastSubtitle,
      ctaLabel: 'Open Forecast',
      accentCls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
      Icon: BarChart3,
    });
  }

  if (tabs.includes('sst_anomaly')) {
    const sstMean = artifact.eo.causalSummary?.meanSstAnomalyC;
    const trendSub =
      sstMean !== null && sstMean !== undefined
        ? `30-day temp ${sstMean >= 0 ? '+' : ''}${sstMean.toFixed(2)} °C vs normal · ${artifact.eo.causalSummary.upwellingIndex} upwelling`
        : '30-Day Water Temp & Plankton History';

    cards.push({
      id: 'sst_trend',
      tab: 'sst_anomaly',
      matchTabs: ['sst_anomaly'],
      title: `${artifact.harbor.name} 30-Day Sea Trend`,
      subtitle: trendSub,
      ctaLabel: 'Open Trend',
      accentCls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
      Icon: TrendingDown,
    });
  }

  if (tabs.includes('map')) {
    const focus = artifact.mapFocus ?? 'general';
    const overlayLabel =
      WMS_CARD_LABELS[artifact.defaultWmsOverlay ?? 'incois_sst'] ?? 'Live Ocean Map';
    const imblKm = Number.isFinite(artifact.geofence.nearestImblDistanceKm)
      ? `Sea border ${artifact.geofence.nearestImblDistanceKm} km`
      : 'Borders shown';
    const zoneCount = artifact.eo.pfzZones.length;

    let mapTitle = `${artifact.harbor.name} Coastal Map`;
    let mapSubtitle = `${overlayLabel} · ${imblKm}`;

    if (artifact.basinScope) {
      mapTitle = artifact.title || 'Indian Ocean Map';
      mapSubtitle =
        artifact.defaultWmsOverlay?.startsWith('gibs_')
          ? `${overlayLabel} · 13 harbors & sea borders`
          : `INCOIS ${overlayLabel} · Fishing zones, ports & borders`;
    } else if (focus === 'pfz') {
      mapTitle = `${artifact.harbor.name} Fishing Zones Map`;
      mapSubtitle = `Fishing zones & plankton · ${zoneCount} offshore spots`;
    } else if (focus === 'chl') {
      mapTitle = `${artifact.harbor.name} Plankton Map`;
      mapSubtitle = `Green plankton satellite layer · ${zoneCount} spots`;
    } else if (focus === 'sst') {
      mapTitle = `${artifact.harbor.name} Water Temp Map`;
      mapSubtitle = `Live sea temperature & flow arrows`;
    } else if (focus === 'route') {
      mapTitle = `${artifact.harbor.name} Safe Route Map`;
      mapSubtitle = `${artifact.route.distanceKm} km safe path · ${imblKm}`;
    } else if (focus === 'borders') {
      mapTitle = `${artifact.harbor.name} Border & Depth Map`;
      mapSubtitle = `${imblKm} · Protected parks & sea depth`;
    } else if (focus === 'cyclone') {
      mapTitle = `${artifact.harbor.name} Storm & Wind Map`;
      mapSubtitle = `Storm distance & wind arrows · ${imblKm}`;
    }

    cards.push({
      id: 'map',
      tab: 'map',
      matchTabs: ['map'],
      title: mapTitle,
      subtitle: mapSubtitle,
      ctaLabel: 'Open Map',
      accentCls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      Icon: Compass,
    });
  }

  if (tabs.includes('route_profile')) {
    cards.push({
      id: 'route',
      tab: 'route_profile',
      matchTabs: ['route_profile'],
      title: `${artifact.harbor.name} Safe Boat Route`,
      subtitle: `${artifact.route.distanceKm} km (${artifact.route.etaHours} hr trip) · ${artifact.route.safetyScorePct}% safe`,
      ctaLabel: 'Open Route',
      accentCls: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
      Icon: Route,
    });
  }

  if (tabs.includes('sea3d') || tabs.includes('water3d')) {
    const simTab: ArtifactTabId = tabs.includes('sea3d') ? 'sea3d' : 'water3d';
    cards.push({
      id: 'sim3d',
      tab: simTab,
      matchTabs: ['sea3d', 'water3d'],
      title: simTab === 'sea3d' ? '3D Boat & Wave View' : '3D Ocean Depth View',
      subtitle:
        simTab === 'sea3d'
          ? `${artifact.vessel.shortName} wave motion preview`
          : 'Underwater temperature & plankton layers',
      ctaLabel: 'Open 3D',
      accentCls: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
      Icon: simTab === 'sea3d' ? Waves : Layers,
    });
  }

  return cards;
}

export const MessageList: React.FC<MessageListProps> = ({
  messages,
  activeTrace,
  activeArtifactId,
  activeArtifactTab,
  onOpenArtifact,
}) => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [traceExpandedMap, setTraceExpandedMap] = useState<Record<string, boolean>>({});
  const [liveTraceOpen, setLiveTraceOpen] = useState(false);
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

  const currentRunningStep =
    activeTrace?.find((s) => s.status === 'running') ??
    (activeTrace && activeTrace.length > 0 ? activeTrace[activeTrace.length - 1] : null);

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
        // Trace dropdown stays closed by default and opens ONLY when explicitly clicked
        const traceOpen = Boolean(traceExpandedMap[msg.id]);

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
                <p className="font-medium mb-1">Could not finish summary</p>
                <p className="text-xs opacity-90">{msg.error}</p>
              </div>
            ) : (
              <div className="orca-prose">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
              </div>
            )}

            {/* Unboxed Source Attribution Line */}
            {!isConceptual && msg.marine && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono-data text-[var(--orca-muted)]">
                <Database className="w-3 h-3 text-[var(--orca-cerulean)] shrink-0" />
                <span>
                  {msg.marine.source === 'historical-replay'
                    ? 'Past Sea Weather Archive (Model)'
                    : msg.marine.source === 'scenario-override'
                      ? 'Practice Scenario Data'
                      : msg.marine.source === 'unavailable'
                        ? 'Weather Feed Offline'
                        : 'Open-Meteo Marine Forecast (Model Estimate)'}
                </span>
                {msg.eo?.liveProvenance?.upstreamSources?.slice(0, 2).map((src) => (
                  <React.Fragment key={src}>
                    <span aria-hidden="true">·</span>
                    <span>{formatFriendlySource(src)}</span>
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Separate Interactive Artifact Cards (Forecast, Map, Route, 3D, Regional Ocean Map) */}
            {directives?.needsArtifact && msg.artifact && (
              <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {buildChatArtifactCards(msg.artifact).map((card) => {
                  const Icon = card.Icon;
                  const isCardViewing =
                    isActiveArt &&
                    Boolean(activeArtifactTab && card.matchTabs.includes(activeArtifactTab));
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onOpenArtifact(msg.artifact!, card.tab)}
                      className={`w-full text-left orca-glass rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-all duration-150 orca-spring hover:-translate-y-0.5 cursor-pointer group ${
                        isCardViewing
                          ? 'ring-1.5 ring-[var(--orca-cerulean)] border-[var(--orca-cerulean)]/50 bg-[var(--orca-cerulean-soft)]/35'
                          : 'hover:border-[var(--orca-cerulean)]/45'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.accentCls}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-[13px] text-[var(--orca-ink)] truncate">
                            {card.title}
                          </div>
                          <div className="text-[11px] text-[var(--orca-muted)] truncate tabular-nums">
                            {card.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--orca-cerulean)] shrink-0 whitespace-nowrap group-hover:translate-x-0.5 transition-transform">
                        <span>{isCardViewing ? 'Viewing' : card.ctaLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Speech & Collapsible Check-Steps Dropdown */}
            {(hasSpeech || hasTrace) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--orca-muted)]">
                {hasSpeech && (
                  <button
                    type="button"
                    onClick={() => handleToggleSpeech(msg)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      speakingId === msg.id
                        ? 'border-[var(--orca-coral)]/50 bg-[var(--orca-coral)]/12 text-[var(--orca-coral)]'
                        : 'border-[var(--orca-cerulean)]/35 bg-[var(--orca-cerulean-soft)]/55 text-[var(--orca-cerulean)] hover:bg-[var(--orca-cerulean-soft)]'
                    }`}
                  >
                    {speakingId === msg.id ? (
                      <>
                        <VolumeX className="w-4 h-4 shrink-0" />
                        <span>{ui.stopReadout}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 shrink-0" />
                        <span>{ui.readAloud}</span>
                      </>
                    )}
                  </button>
                )}

                {hasTrace && (
                  <button
                    type="button"
                    aria-expanded={traceOpen}
                    onClick={() =>
                      setTraceExpandedMap((prev) => ({ ...prev, [msg.id]: !traceOpen }))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/40 dark:bg-[#0B172A]/60 hover:text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/40 transition-colors cursor-pointer font-medium"
                  >
                    <span>{ui.agentTraceTitle} ({msg.trace?.length ?? 4})</span>
                    {traceOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Dropdown Check Details (only shown when user clicks above) */}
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
                            {(step.durationMs / 1000).toFixed(step.durationMs >= 1000 ? 1 : 2)}s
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

      {/* Live Progress Indicator (single clean status line, full steps hidden in dropdown unless clicked) */}
      <AnimatePresence>
        {activeTrace && activeTrace.length > 0 && currentRunningStep && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="orca-glass rounded-xl p-3 border border-[var(--orca-cerulean)]/35 space-y-2"
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-3.5 h-3.5 text-[var(--orca-cerulean)] animate-spin shrink-0" />
                <span className="font-medium text-[var(--orca-ink)] truncate">
                  {currentRunningStep.detail || 'Checking weather, sea conditions, and boat safety…'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLiveTraceOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--orca-muted)] hover:text-[var(--orca-ink)] cursor-pointer shrink-0"
              >
                <span>Steps ({activeTrace.length})</span>
                {liveTraceOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {liveTraceOpen && (
              <div className="pt-2 border-t border-[var(--orca-glass-border)] space-y-1.5">
                {activeTrace.map((step) => (
                  <div
                    key={step.id}
                    className="flex items-center justify-between gap-3 text-[11px] text-[var(--orca-muted)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {step.status === 'running' ? (
                        <Loader2 className="w-3 h-3 text-[var(--orca-cerulean)] animate-spin shrink-0" />
                      ) : step.status === 'warning' ? (
                        <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-[var(--orca-emerald)] shrink-0" />
                      )}
                      <span className="font-medium text-[var(--orca-ink)] shrink-0">{step.agent}</span>
                      <span className="truncate">{step.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
