import {
  AgentTraceStep,
  ArtifactBundle,
  ChatMessage,
  DemoScenarioId,
  LanguageCode,
  VesselClass,
} from '../data/types';
import { computeSafeAStarRoute } from '../tools/astarRouter';
import { analyzeOceanEO } from '../tools/eoOcean';
import { evaluateGeofence } from '../tools/geofence';
import { fetchMarineForecast } from '../tools/marineApi';
import { evaluateDeterministicSafety } from '../tools/safetyEngine';
import { runSafetyCriticAgent } from './critic';
import { runPlannerAgent } from './planner';
import { runGeminiSynthesizer } from './synthesizer';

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
): AgentTraceStep {
  return { id, agent, status, detail, durationMs };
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
  recentMessages: ChatMessage[];
  callbacks: OrchestratorCallbacks;
}): Promise<OrchestratorResult> {
  const {
    query,
    selectedLanguage,
    vessel,
    sessionHarborId,
    scenario,
    recentMessages,
    callbacks,
  } = params;

  const t0 = performance.now();
  let steps: AgentTraceStep[] = [
    makeStep(
      'planner',
      'Planner & Language Agent',
      'running',
      'Resolving intent, harbor memory, parameters, and canvas layout…',
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const planner = runPlannerAgent(query, selectedLanguage, sessionHarborId, scenario);
  const plannerMs = Math.max(12, Math.round(performance.now() - t0));

  steps = [
    makeStep('planner', 'Planner & Language Agent', 'done', planner.reasoningNote, plannerMs),
  ];

  if (planner.isConceptual) {
    steps.push(
      makeStep(
        'synthesizer',
        'Gemini Editorial Synthesizer',
        'running',
        `Composing grounded scientific explanation in ${planner.effectiveLanguage.toUpperCase()}…`,
      ),
    );
    callbacks.onTraceUpdate([...steps]);

    const tSynth = performance.now();
    let content = '';
    let synthError: string | undefined;
    try {
      content = await runGeminiSynthesizer({
        userQuery: query,
        planner,
        vessel,
        recentMessages,
      });
      steps[steps.length - 1] = makeStep(
        'synthesizer',
        'Gemini Editorial Synthesizer',
        'done',
        'Rendered conceptual oceanographic explanation (text-only mode).',
        Math.round(performance.now() - tSynth),
      );
    } catch (err) {
      synthError = err instanceof Error ? err.message : 'Unable to reach Gemini synthesis API.';
      steps[steps.length - 1] = makeStep(
        'synthesizer',
        'Gemini Editorial Synthesizer',
        'warning',
        synthError,
        Math.round(performance.now() - tSynth),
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
      'marine',
      'INCOIS OSF & Weather Agent',
      'running',
      `Querying INCOIS THREDDS (WW3/Currents/SST) + Open-Meteo 5d OSF for ${planner.harbor.name}…`,
    ),
    makeStep(
      'eo',
      'Ocean EO & Shelf Transect Agent',
      'running',
      `Sampling INCOIS GeoServer SST/Chl-a & 30d Open-Meteo SST off ${planner.harbor.name}…`,
    ),
    makeStep(
      'georoute',
      'Geospatial & A* Routing Agent',
      'running',
      'Computing Haversine IMBL/MPA buffers & 8-directional A* offshore corridor…',
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tDom = performance.now();
  const [marine, eo] = await Promise.all([
    fetchMarineForecast(planner.harbor, scenario),
    analyzeOceanEO(planner.harbor, scenario),
  ]);
  const safety = evaluateDeterministicSafety(marine, vessel, scenario);
  const geofence = evaluateGeofence(planner.harbor, eo.pfzZones, scenario);
  const targetSample = eo.pfzZones[1] ?? eo.pfzZones[0];
  const route = computeSafeAStarRoute(planner.harbor, targetSample, vessel, marine, scenario);
  const domMs = Math.max(45, Math.round(performance.now() - tDom));

  const eoSourcesTag =
    eo.liveProvenance?.mode === 'live-verified'
      ? `Verified (${eo.liveProvenance.upstreamSources.slice(0, 2).join(' + ')})`
      : 'Upstream EO Unavailable';

  const sourceLabel =
    marine.source === 'incois-thredds+open-meteo'
      ? 'INCOIS THREDDS OSF + Open-Meteo'
      : marine.source === 'open-meteo-live'
        ? 'Live Open-Meteo + GDACS/IMD'
        : marine.source === 'scenario-override'
          ? 'SIMULATED DEMO'
          : 'Unavailable';

  const midSample = eo.pfzZones[1] ?? eo.pfzZones[0];
  const sstStr = midSample.sstC !== null ? `${midSample.sstC}°C` : 'N/A';
  const chlStr = midSample.chlorophyllMgM3 !== null ? `${midSample.chlorophyllMgM3} mg/m³` : 'Masked/Null';

  steps = [
    steps[0],
    makeStep(
      'marine',
      'INCOIS OSF & Weather Agent',
      safety.verdict === 'UNSAFE' ? 'warning' : 'done',
      `${sourceLabel}: Peak ${safety.peakWave24hM}m waves, ${safety.peakWind24hKmh} km/h wind → Verdict ${safety.verdict}`,
      domMs,
    ),
    makeStep(
      'eo',
      'Ocean EO & Shelf Transect Agent',
      midSample.chlorophyllMgM3 === null ? 'warning' : 'done',
      `${eoSourcesTag} · Shelf sample: SST ${sstStr}, Chl-a ${chlStr}, Cloud ${eo.cloudCoverPct ?? 'N/A'}%`,
      Math.round(domMs * 0.4),
    ),
    makeStep(
      'georoute',
      'Geospatial & A* Routing Agent',
      geofence.nearestImblDistanceKm <= 5 ? 'warning' : 'done',
      `IMBL ${geofence.nearestImblDistanceKm} km · A* route ${route.distanceKm} km (${route.distanceNm} NM, ${route.nodesExplored} nodes)`,
      Math.round(domMs * 0.35),
    ),
    makeStep(
      'critic',
      'Grounding & Safety Critic',
      'running',
      'Auditing safety invariants, IMBL buffers, and upstream provenance…',
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tCrit = performance.now();
  const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, scenario);
  const lockedSafety = {
    ...safety,
    verdict: critic.finalVerdict,
    overriddenByHazard: safety.overriddenByHazard || critic.safetyOverrideApplied,
  };

  steps[steps.length - 1] = makeStep(
    'critic',
    'Grounding & Safety Critic',
    critic.safetyOverrideApplied || critic.imblCriticalFlagged || critic.cloudFallbackFlagged
      ? 'warning'
      : 'done',
    critic.overrideReason ??
      (critic.imblCriticalFlagged
        ? `Critical IMBL proximity (${geofence.nearestImblDistanceKm} km) flagged for course alert.`
        : critic.cloudFallbackFlagged
          ? `Optical Chl-a pixel masked/unavailable — displaying verified SST & OSF models only.`
          : `All ${critic.auditChecks.length} grounding checks passed; verdict locked at ${critic.finalVerdict}.`),
    Math.max(8, Math.round(performance.now() - tCrit)),
  );

  steps.push(
    makeStep(
      'synthesizer',
      'Gemini Synthesizer',
      'running',
      `Synthesizing strictly grounded brief in ${planner.effectiveLanguage.toUpperCase()}…`,
    ),
  );
  callbacks.onTraceUpdate([...steps]);

  const tSynth = performance.now();
  let content = '';
  let synthError: string | undefined;
  try {
    content = await runGeminiSynthesizer({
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
    steps[steps.length - 1] = makeStep(
      'synthesizer',
      'Gemini Synthesizer',
      'done',
      'Grounded synthesis complete with exact provenance & locked safety verdict.',
      Math.round(performance.now() - tSynth),
    );
  } catch (err) {
    synthError = err instanceof Error ? err.message : 'Unable to reach Gemini synthesis API.';
    steps[steps.length - 1] = makeStep(
      'synthesizer',
      'Gemini Synthesizer',
      'warning',
      synthError,
      Math.round(performance.now() - tSynth),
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
