import {
  AgentTraceStep,
  AgentTraceSubItem,
  ArtifactBundle,
  ChatMessage,
  DemoScenarioId,
  LanguageCode,
  MarineForecastResult,
  VesselClass,
} from '../data/types';
import { computeSafeAStarRoute } from '../tools/astarRouter';
import { analyzeOceanEO } from '../tools/eoOcean';
import { evaluateGeofence } from '../tools/geofence';
import { fetchMarineForecast } from '../tools/marineApi';
import { evaluateDeterministicSafety } from '../tools/safetyEngine';
import { runSafetyCriticAgent } from './critic';
import { runPlannerAgent } from './planner';
import { runGeminiSynthesizerDetailed } from './synthesizer';

export interface OrchestratorCallbacks {
  onTraceUpdate: (steps: AgentTraceStep[]) => void;
}

export interface OrchestratorResult {
  assistantMessage: ChatMessage;
  resolvedHarborId: string;
  shouldAutoOpenArtifact: boolean;
}

function makeStep(
  id: string,
  agent: string,
  status: AgentTraceStep['status'],
  detail: string,
  durationMs?: number,
  stageIndex?: 1 | 2 | 3 | 4,
  subItems?: AgentTraceSubItem[],
): AgentTraceStep {
  return { id, stageIndex, agent, status, detail, durationMs, subItems };
}

/**
 * Collaborative Multi-Agent Pipeline Orchestrator:
 * 1. Planner & Language Agent
 * 2. Parallel Domain Agents (INCOIS THREDDS OSF + Open-Meteo Safety, Honest EO Transect, IMBL/MPA A* Routing)
 * 3. Grounding & Safety Critic Agent
 * 4. Gemini Synthesizer Agent (gemini-3.5-flash-lite via /api/synthesize)
 */
export async function executeOrcaPipeline(params: {
  query: string;
  selectedLanguage: LanguageCode;
  vessel: VesselClass;
  sessionHarborId: string | null;
  scenario: DemoScenarioId;
  historicalReplayDate?: string;
  recentMessages: ChatMessage[];
  callbacks: OrchestratorCallbacks;
}): Promise<OrchestratorResult> {
  const {
    query,
    selectedLanguage,
    vessel,
    sessionHarborId,
    scenario,
    historicalReplayDate = '2026-12-14',
    recentMessages,
    callbacks,
  } = params;

  const t0 = performance.now();
  let steps: AgentTraceStep[] = [
    makeStep(
      'planner',
      'Stage 1 — Planner Agent',
      'running',
      'Resolving intent, harbor, vessel class, language & domain tools…',
      undefined,
      1,
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const planner = runPlannerAgent(query, selectedLanguage, sessionHarborId, scenario);
  const plannerMs = Math.max(8, Math.round(performance.now() - t0));
  const toolList = [
    planner.domainsToRun.marineSafety ? 'Marine+Safety' : null,
    planner.domainsToRun.eoOcean ? 'EO/NASA' : null,
    planner.domainsToRun.geofenceAndRouting ? 'Geofence+A*' : null,
  ]
    .filter(Boolean)
    .join(', ');

  steps = [
    makeStep(
      'planner',
      'Stage 1 — Planner Agent',
      'done',
      `Intent=${planner.intent} · Harbor=${planner.harbor.name} · Vessel=${vessel.shortName} · Lang=${planner.effectiveLanguage.toUpperCase()}`,
      plannerMs,
      1,
      [
        { label: 'Intent', status: 'done', detail: planner.intent },
        { label: 'Harbor', status: 'done', detail: `${planner.harbor.name} (${planner.harborSource})` },
        { label: 'Vessel Class', status: 'done', detail: `${vessel.name} (max ${vessel.maxSafeWaveM}m / ${vessel.maxSafeWindKmh} km/h)` },
        { label: 'Language', status: 'done', detail: planner.effectiveLanguage.toUpperCase() },
        { label: 'Domain Tools', status: 'done', detail: planner.isConceptual ? 'Conceptual (zero telemetry)' : toolList || 'All Domain Tools' },
      ],
    ),
  ];

  if (planner.isConceptual) {
    steps.push(
      makeStep(
        'synthesizer',
        'Stage 4 — Gemini Synthesizer',
        'running',
        `Composing grounded explanation in ${planner.effectiveLanguage.toUpperCase()}…`,
        undefined,
        4,
      ),
    );
    callbacks.onTraceUpdate([...steps]);

    const tSynth = performance.now();
    let content = '';
    let synthMeta;
    let synthError: string | undefined;
    try {
      const out = await runGeminiSynthesizerDetailed({
        userQuery: query,
        planner,
        vessel,
        recentMessages,
      });
      content = out.text;
      synthMeta = out.meta;
      steps[steps.length - 1] = makeStep(
        'synthesizer',
        'Stage 4 — Gemini Synthesizer',
        synthMeta.fallbackUsed ? 'warning' : 'done',
        synthMeta.fallbackUsed
          ? `Fallback response used (${synthMeta.guardReasons.join(', ') || 'API unavailable'}).`
          : `Conceptual explanation synthesized in ${synthMeta.language}.`,
        Math.round(performance.now() - tSynth),
        4,
        [
          { label: 'Language', status: 'done', detail: synthMeta.language },
          { label: 'Synthesis', status: synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.fallbackUsed ? 'Deterministic fallback' : 'Gemini completed' },
          { label: 'Guard Check', status: synthMeta.guardTriggered ? 'warning' : 'done', detail: synthMeta.guardTriggered ? synthMeta.guardReasons.join(', ') : 'Passed' },
        ],
      );
    } catch (err) {
      synthError = err instanceof Error ? err.message : 'Unable to reach Gemini synthesis API.';
      steps[steps.length - 1] = makeStep(
        'synthesizer',
        'Stage 4 — Gemini Synthesizer',
        'warning',
        synthError,
        Math.round(performance.now() - tSynth),
        4,
      );
    }
    callbacks.onTraceUpdate([...steps]);

    const assistantMessage: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'assistant',
      content,
      error: synthError,
      timestampIso: new Date().toISOString(),
      language: planner.effectiveLanguage,
      isConceptual: true,
      planner,
      synthesizerMeta: synthMeta,
      visualDirectives: planner.visualDirectives,
      trace: steps,
    };

    return {
      assistantMessage,
      resolvedHarborId: planner.harbor.id,
      shouldAutoOpenArtifact: false,
    };
  }

  steps = [
    ...steps,
    makeStep(
      'domains',
      'Stage 2 — Parallel Domain Tools',
      'running',
      `Fetching marine/weather, Earth observation, alerts, geofence & A* routing for ${planner.harbor.name}…`,
      undefined,
      2,
      [
        { label: 'Marine Conditions', status: 'running', detail: 'Querying waves, swell & currents…' },
        { label: 'Weather Conditions', status: 'running', detail: 'Querying wind, gusts & pressure…' },
        { label: 'Earth Observation', status: 'running', detail: 'Checking NASA L3m & INCOIS WMS…' },
        { label: 'Alerts & Hazards', status: 'running', detail: 'Checking GDACS / IMD cyclones…' },
        { label: 'Geospatial Restrictions', status: 'running', detail: 'Evaluating IMBL & MPA polygons…' },
        { label: 'Route Planning', status: 'running', detail: 'Computing 8-dir A* corridor…' },
      ],
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tDom = performance.now();
  const [marineRes, eo] = await Promise.all([
    fetchMarineForecast(planner.harbor, scenario, historicalReplayDate).catch((err: unknown): MarineForecastResult => {
      const reason = err instanceof Error ? err.message : 'Upstream marine API unreachable';
      return {
        harborId: planner.harbor.id,
        harborName: planner.harbor.name,
        source: 'unavailable' as const,
        fetchedAtIso: new Date().toISOString(),
        timezone: 'Asia/Kolkata',
        current: {
          timeIso: new Date().toISOString().slice(0, 16),
          hourLabel: '--:--',
          dayHourLabel: 'Unavailable',
          waveHeightM: Number.NaN,
          wavePeriodS: 0,
          waveDirectionDeg: 0,
          swellHeightM: 0,
          windSpeedKmh: Number.NaN,
          windGustKmh: Number.NaN,
          windDirectionDeg: 0,
          currentSpeedMs: null,
          currentDirectionDeg: null,
          sstC: null,
          cloudCoverPct: null,
          tideHeightM: 0,
          weatherCode: 0,
          precipitationProb: 0,
          thunderstormRisk: false,
          waveSource: 'unavailable' as const,
        },
        hourly24h: [],
        hourly120h: [],
        incoisOsf: null,
        tideSourceNote: reason,
        tomorrowMorningWindow: {
          label: 'Unavailable',
          maxWaveM: Number.NaN,
          maxWindKmh: Number.NaN,
          maxGustKmh: Number.NaN,
          avgPeriodS: 0,
          thunderstormHours: 0,
        },
        nextHighTide: { time: '--:--', heightM: 0 },
        nextLowTide: { time: '--:--', heightM: 0 },
        lightningAlert: false,
        cycloneAdvisory: null,
      };
    }),
    analyzeOceanEO(planner.harbor, scenario, historicalReplayDate),
  ]);
  const marine = marineRes;
  const referenceNowMs =
    scenario === 'historical_replay' ? Date.parse(marine.fetchedAtIso) : Date.now();
  const safety = evaluateDeterministicSafety(marine, vessel, scenario, referenceNowMs);
  const geofence = evaluateGeofence(planner.harbor, eo.pfzZones, scenario);
  const targetSample = eo.pfzZones[1] ?? eo.pfzZones[0];
  const route = computeSafeAStarRoute(planner.harbor, targetSample, vessel, marine, scenario);
  const domMs = Math.max(45, Math.round(performance.now() - tDom));

  const sourceLabel =
    marine.source === 'incois-thredds+open-meteo'
      ? 'INCOIS THREDDS OSF + Open-Meteo'
      : marine.source === 'open-meteo-live'
        ? 'Live Open-Meteo + GDACS/IMD'
        : marine.source === 'historical-replay'
          ? `HISTORICAL REPLAY (${marine.historicalReplayDate ?? historicalReplayDate})`
          : marine.source === 'scenario-override'
            ? 'DEMO SCENARIO OVERRIDE'
            : 'Unavailable';

  const midSample = eo.pfzZones[1] ?? eo.pfzZones[0];
  const sstStr = midSample.sstC !== null ? `${midSample.sstC}°C` : 'Unavailable';
  const chlStr = midSample.chlorophyllMgM3 !== null ? `${midSample.chlorophyllMgM3} mg/m³` : 'Masked/Null';
  const marineUnavailable = marine.source === 'unavailable';
  const domainSubItems: AgentTraceSubItem[] = [
    {
      label: 'Marine Conditions',
      status: marineUnavailable ? 'unavailable' : 'done',
      detail: marineUnavailable
        ? 'Feed offline — zero synthetic wave data'
        : `Peak wave ${safety.peakWave24hM}m (${sourceLabel})`,
    },
    {
      label: 'Weather Conditions',
      status: marineUnavailable ? 'unavailable' : 'done',
      detail: marineUnavailable
        ? 'Wind/gust telemetry unavailable'
        : `Wind ${safety.peakWind24hKmh} km/h · Gusts ${safety.peakGust24hKmh} km/h`,
    },
    {
      label: 'Earth Observation',
      status: midSample.chlorophyllMgM3 === null ? 'warning' : 'done',
      detail: `SST ${sstStr} · Chl-a ${chlStr} · Cloud ${eo.cloudCoverPct ?? 'N/A'}%`,
    },
    {
      label: 'Alerts & Hazards',
      status: marine.cycloneAdvisory || marine.lightningAlert || (marine.activeCyclones?.length ?? 0) > 0 ? 'warning' : 'done',
      detail:
        marine.cycloneAdvisory ??
        (marine.lightningAlert
          ? 'Thunderstorm / lightning threshold active'
          : 'No active GDACS/cyclone threat in range'),
    },
    {
      label: 'Geospatial Restrictions',
      status: geofence.insideMpa || geofence.nearestImblDistanceKm <= 5 ? 'warning' : 'done',
      detail: geofence.insideMpa
        ? `Inside ${geofence.nearestMpaName}`
        : `IMBL ${geofence.nearestImblDistanceKm} km · MPA ${geofence.nearestMpaDistanceKm} km`,
    },
    {
      label: 'Route Planning',
      status: route.routeBlockedByHazard || route.isFallbackRoute ? 'warning' : 'done',
      detail: route.isFallbackRoute
        ? `Fallback unverified corridor (${route.distanceKm} km, blocked)`
        : route.routeBlockedByHazard
          ? `Suspended by hazard (${route.distanceKm} km)`
          : `${route.distanceKm} km (${route.nodesExplored} grid nodes)`,
    },
  ];

  steps = [
    steps[0],
    makeStep(
      'domains',
      'Stage 2 — Parallel Domain Tools',
      marineUnavailable || route.routeBlockedByHazard || geofence.insideMpa ? 'warning' : 'done',
      `${sourceLabel} · Safety pre-check=${safety.verdict} · EO SST=${sstStr} · Route=${route.distanceKm} km`,
      domMs,
      2,
      domainSubItems,
    ),
    makeStep(
      'critic',
      'Stage 3 — Safety Critic',
      'running',
      'Auditing vessel envelope, completeness, freshness, geofence & conflicts…',
      undefined,
      3,
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tCrit = performance.now();
  const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, scenario, referenceNowMs);
  const lockedSafety = {
    ...safety,
    verdict: critic.finalVerdict,
    overriddenByHazard: safety.overriddenByHazard || critic.safetyOverrideApplied,
  };

  const ageHours = Math.round((referenceNowMs - Date.parse(marine.fetchedAtIso)) / 3600000);
  const criticFreshness =
    !marine.fetchedAtIso || !Number.isFinite(Date.parse(marine.fetchedAtIso))
      ? 'Invalid timestamp'
      : ageHours > 24
        ? `Stale (${ageHours}h old)`
        : scenario === 'historical_replay'
          ? `Historical baseline (${marine.historicalReplayDate ?? historicalReplayDate})`
          : `Fresh (${Math.max(0, ageHours)}h old)`;
  const validHourCount = marine.hourly24h.filter((h) => Number.isFinite(h.waveHeightM)).length;
  const conflictTriggered = safety.deterministicRulesTriggered.some((r) => r.includes('CONFLICT'));

  steps[steps.length - 1] = makeStep(
    'critic',
    'Stage 3 — Safety Critic',
    critic.safetyOverrideApplied || critic.imblCriticalFlagged || geofence.insideMpa || !critic.approved
      ? 'warning'
      : 'done',
    critic.overrideReason ?? `Deterministic verdict locked at ${critic.finalVerdict} (${critic.auditChecks.length} checks).`,
    Math.max(8, Math.round(performance.now() - tCrit)),
    3,
    [
      { label: 'Vessel Envelope', status: lockedSafety.verdict === 'SAFE' ? 'done' : 'warning', detail: `${vessel.name}: max ${vessel.maxSafeWaveM}m / ${vessel.maxSafeWindKmh} km/h` },
      { label: 'Data Completeness', status: validHourCount < 18 ? 'warning' : 'done', detail: `${validHourCount}/${marine.hourly24h.length || 24} valid hours` },
      { label: 'Data Freshness', status: ageHours > 24 ? 'warning' : 'done', detail: criticFreshness },
      { label: 'Geofence Restrictions', status: geofence.insideMpa || critic.imblCriticalFlagged ? 'warning' : 'done', detail: geofence.insideMpa ? `MPA Active (${geofence.nearestMpaName})` : `IMBL ${geofence.nearestImblDistanceKm} km` },
      { label: 'Conflicting Data', status: conflictTriggered ? 'warning' : 'done', detail: conflictTriggered ? 'Conservative max divergence guard triggered' : 'No critical source conflict' },
      { label: 'Locked Verdict', status: lockedSafety.verdict === 'UNSAFE' ? 'warning' : 'done', detail: lockedSafety.verdict },
    ],
  );

  steps.push(
    makeStep(
      'synthesizer',
      'Stage 4 — Gemini Synthesizer',
      'running',
      `Synthesizing grounded brief in ${planner.effectiveLanguage.toUpperCase()} with post-generation guard…`,
      undefined,
      4,
    ),
  );
  callbacks.onTraceUpdate([...steps]);

  const tSynth = performance.now();
  let content = '';
  let synthMeta;
  let synthError: string | undefined;
  try {
    const out = await runGeminiSynthesizerDetailed({
      userQuery: query,
      planner,
      vessel,
      recentMessages,
      marine,
      safety: lockedSafety,
      eo,
      geofence,
      route,
      critic,
    });
    content = out.text;
    synthMeta = out.meta;
    steps[steps.length - 1] = makeStep(
      'synthesizer',
      'Stage 4 — Gemini Synthesizer',
      synthMeta.guardTriggered || synthMeta.fallbackUsed ? 'warning' : 'done',
      synthMeta.fallbackUsed
        ? `Deterministic fallback narrative served (${synthMeta.credentialMissing ? 'GEMINI_API_KEY missing' : synthMeta.guardReasons.join(', ') || 'fallback'}) — verdict ${lockedSafety.verdict} preserved.`
        : `Gemini output verified by post-generation guard in ${synthMeta.language}; verdict ${lockedSafety.verdict} locked.`,
      Math.round(performance.now() - tSynth),
      4,
      [
        { label: 'Language', status: 'done', detail: synthMeta.language },
        { label: 'Synthesis', status: synthMeta.credentialMissing || synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.credentialMissing ? 'Missing credential -> fallback' : synthMeta.fallbackUsed ? 'Timeout/Error fallback' : 'Gemini completed' },
        { label: 'Guard Verification', status: synthMeta.guardTriggered ? 'warning' : 'done', detail: synthMeta.guardTriggered ? `Triggered (${synthMeta.guardReasons.join(', ')})` : `Verified consistent with ${lockedSafety.verdict}` },
        { label: 'Fallback Status', status: synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.fallbackUsed ? 'Active (deterministic brief)' : 'Not needed' },
      ],
    );
  } catch (err) {
    synthError = err instanceof Error ? err.message : 'Unable to reach Gemini synthesis API.';
    steps[steps.length - 1] = makeStep(
      'synthesizer',
      'Stage 4 — Gemini Synthesizer',
      'warning',
      synthError,
      Math.round(performance.now() - tSynth),
      4,
    );
  }
  callbacks.onTraceUpdate([...steps]);

  const artifact: ArtifactBundle = {
    id: `art_${Date.now()}`,
    title: planner.visualDirectives.artifactTitle,
    subtitle: planner.visualDirectives.artifactSubtitle,
    availableTabs: planner.visualDirectives.availableTabs,
    preferredTab: planner.visualDirectives.preferredTab,
    defaultOsfParam: planner.visualDirectives.defaultOsfParam,
    defaultWmsOverlay: planner.visualDirectives.defaultWmsOverlay,
    showRoute: planner.visualDirectives.showRoute ?? false,
    harbor: planner.harbor,
    vessel,
    scenario,
    marine,
    safety: lockedSafety,
    eo,
    geofence,
    route,
    critic,
    createdAtIso: new Date().toISOString(),
  };

  const assistantMessage: ChatMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    role: 'assistant',
    content,
    error: synthError,
    timestampIso: new Date().toISOString(),
    language: planner.effectiveLanguage,
    isConceptual: false,
    planner,
    safety: lockedSafety,
    marine,
    eo,
    geofence,
    route,
    critic,
    synthesizerMeta: synthMeta,
    visualDirectives: planner.visualDirectives,
    artifact: planner.visualDirectives.needsArtifact ? artifact : undefined,
    trace: steps,
  };

  return {
    assistantMessage,
    resolvedHarborId: planner.harbor.id,
    shouldAutoOpenArtifact: planner.visualDirectives.autoOpenArtifact,
  };
}
