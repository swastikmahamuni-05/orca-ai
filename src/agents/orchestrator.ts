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
 * 2. Parallel Domain Agents (Marine & Safety, Ocean EO & Causal, Geofence & A* Routing)
 * 3. Grounding & Safety Critic Agent
 * 4. Gemini Synthesizer Agent (gemini-2.5-flash via server proxy)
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
    makeStep('planner', 'Planner & Language Agent', 'running', 'Resolving intent, harbor memory, and visual directives…'),
  ];
  callbacks.onTraceUpdate([...steps]);

  // Step 1: Planner & Language Agent
  const planner = runPlannerAgent(query, selectedLanguage, sessionHarborId, scenario);
  const plannerMs = Math.max(12, Math.round(performance.now() - t0));

  steps = [
    makeStep('planner', 'Planner & Language Agent', 'done', planner.reasoningNote, plannerMs),
  ];

  // Conceptual fast path: pure editorial prose, zero telemetry clutter, zero charts/artifacts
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

  // Step 2: Parallel Domain Agents
  steps = [
    ...steps,
    makeStep(
      'marine',
      'Weather & Safety Agent',
      'running',
      `Fetching Open-Meteo marine & weather feeds for ${planner.harbor.name} (${vessel.shortName})…`,
    ),
    makeStep(
      'eo',
      'Ocean EO & Causal Agent',
      'running',
      `Ranking EOS-06 PFZ fronts & 30-day SST/Chl-a anomaly off ${planner.harbor.name}…`,
    ),
    makeStep(
      'georoute',
      'Geospatial & A* Routing Agent',
      'running',
      'Computing Haversine IMBL/MPA buffers & 8-directional A* ocean corridor…',
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tDom = performance.now();
  const [marine, eo] = await Promise.all([
    fetchMarineForecast(planner.harbor, scenario),
    Promise.resolve(analyzeOceanEO(planner.harbor, scenario)),
  ]);
  const safety = evaluateDeterministicSafety(marine, vessel, scenario);
  const geofence = evaluateGeofence(planner.harbor, eo.pfzZones, scenario);
  const route = computeSafeAStarRoute(planner.harbor, eo.pfzZones[0], vessel, marine, scenario);
  const domMs = Math.max(45, Math.round(performance.now() - tDom));

  steps = [
    steps[0],
    makeStep(
      'marine',
      'Weather & Safety Agent',
      safety.verdict === 'UNSAFE' ? 'warning' : 'done',
      `${marine.source === 'open-meteo-live' ? 'Live Open-Meteo' : 'Telemetry'}: Peak ${safety.peakWave24hM}m waves, ${safety.peakWind24hKmh} km/h wind → Verdict ${safety.verdict}`,
      domMs,
    ),
    makeStep(
      'eo',
      'Ocean EO & Causal Agent',
      eo.opticalDegraded ? 'warning' : 'done',
      `Top PFZ: ${eo.pfzZones[0].distanceKm} km ${eo.pfzZones[0].bearingCompass} (Chl-a ${eo.pfzZones[0].chlorophyllMgM3} mg/m³, Cloud ${eo.cloudCoverPct}%)`,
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
      'Auditing cross-agent safety invariants, IMBL drift, and optical cloud degradation…',
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  // Step 3: Grounding & Safety Critic Agent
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
        ? `Critical IMBL proximity (${geofence.nearestImblDistanceKm} km) flagged for immediate course alert.`
        : critic.cloudFallbackFlagged
          ? `Optical cloud occlusion (${eo.cloudCoverPct}%) flagged with microwave fallback.`
          : `All ${critic.auditChecks.length} grounding checks passed; verdict locked at ${critic.finalVerdict}.`),
    Math.max(8, Math.round(performance.now() - tCrit)),
  );

  // Step 4: Gemini Synthesizer Agent
  steps.push(
    makeStep(
      'synthesizer',
      'Gemini Synthesizer',
      'running',
      `Synthesizing grounded operational brief in ${planner.effectiveLanguage.toUpperCase()}…`,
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
      'Grounded synthesis complete with deterministic safety verdict preserved.',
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
    preferredTab: planner.visualDirectives.preferredTab,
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
    artifact,
    trace: steps,
  };

  return {
    assistantMessage,
    resolvedHarborId: planner.harbor.id,
    shouldAutoOpenArtifact: planner.visualDirectives.autoOpenArtifact,
  };
}
