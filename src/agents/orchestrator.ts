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
      '1. Understanding Request',
      'running',
      'Identifying harbor, boat type, language, and needed checks…',
      undefined,
      1,
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const planner = runPlannerAgent(query, selectedLanguage, sessionHarborId, scenario);
  const plannerMs = Math.max(8, Math.round(performance.now() - t0));
  const toolList = [
    planner.domainsToRun.marineSafety ? 'Waves & Safety' : null,
    planner.domainsToRun.eoOcean ? 'Water Temp & Plankton' : null,
    planner.domainsToRun.geofenceAndRouting ? 'Borders & Safe Route' : null,
  ]
    .filter(Boolean)
    .join(', ');

  steps = [
    makeStep(
      'planner',
      '1. Understanding Request',
      'done',
      `${planner.harbor.name} · ${vessel.shortName} · ${planner.effectiveLanguage.toUpperCase()}`,
      plannerMs,
      1,
      [
        { label: 'Question Type', status: 'done', detail: planner.intent.replace(/_/g, ' ') },
        { label: 'Harbor', status: 'done', detail: `${planner.harbor.name} (${planner.harborSource})` },
        { label: 'Boat Limits', status: 'done', detail: `${vessel.name} (max ${vessel.maxSafeWaveM}m waves / ${vessel.maxSafeWindKmh} km/h wind)` },
        { label: 'Language', status: 'done', detail: planner.effectiveLanguage.toUpperCase() },
        { label: 'Checks Selected', status: 'done', detail: planner.isConceptual ? 'General coastal guide' : toolList || 'All sea & safety checks' },
      ],
    ),
  ];

  if (planner.isConceptual) {
    steps.push(
      makeStep(
        'synthesizer',
        '4. Writing Your Answer',
        'running',
        `Writing a clear reply in ${planner.effectiveLanguage.toUpperCase()}…`,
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
        '4. Writing Your Answer',
        synthMeta.fallbackUsed ? 'warning' : 'done',
        synthMeta.fallbackUsed
          ? `Backup reply shown (${synthMeta.guardReasons.join(', ') || 'AI service busy'}).`
          : `Reply prepared in ${synthMeta.language}.`,
        Math.round(performance.now() - tSynth),
        4,
        [
          { label: 'Language', status: 'done', detail: synthMeta.language },
          { label: 'Summary', status: synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.fallbackUsed ? 'Backup summary used' : 'Completed' },
          { label: 'Accuracy Check', status: synthMeta.guardTriggered ? 'warning' : 'done', detail: synthMeta.guardTriggered ? synthMeta.guardReasons.join(', ') : 'Passed' },
        ],
      );
    } catch (err) {
      synthError = err instanceof Error ? err.message : 'Unable to reach AI summary service.';
      steps[steps.length - 1] = makeStep(
        'synthesizer',
        '4. Writing Your Answer',
        'warning',
        synthError,
        Math.round(performance.now() - tSynth),
        4,
      );
    }
    callbacks.onTraceUpdate([...steps]);

    const basinArtifact: ArtifactBundle | undefined =
      planner.visualDirectives.needsArtifact && planner.visualDirectives.basinScope
        ? {
            id: `art_${Date.now()}`,
            title: planner.visualDirectives.artifactTitle,
            subtitle: planner.visualDirectives.artifactSubtitle,
            availableTabs: planner.visualDirectives.availableTabs,
            preferredTab: planner.visualDirectives.preferredTab,
            defaultOsfParam: planner.visualDirectives.defaultOsfParam,
            defaultOsfView: planner.visualDirectives.defaultOsfView,
            defaultHorizon: planner.visualDirectives.defaultHorizon,
            defaultWmsOverlay: planner.visualDirectives.defaultWmsOverlay,
            mapFocus: 'basin',
            basinScope: planner.visualDirectives.basinScope,
            showRoute: false,
            harbor: planner.harbor,
            vessel,
            scenario,
            marine: {
              harborId: planner.harbor.id,
              harborName: planner.harbor.name,
              source: 'open-meteo-live',
              fetchedAtIso: new Date().toISOString(),
              timezone: 'Asia/Kolkata',
              current: {
                timeIso: new Date().toISOString().slice(0, 16),
                hourLabel: '--:--',
                dayHourLabel: 'Regional View',
                waveHeightM: 0,
                wavePeriodS: 0,
                waveDirectionDeg: 0,
                swellHeightM: 0,
                windSpeedKmh: 0,
                windGustKmh: 0,
                windDirectionDeg: 0,
                currentSpeedMs: null,
                currentDirectionDeg: null,
                sstC: null,
                cloudCoverPct: null,
                tideHeightM: 0,
                weatherCode: 0,
                precipitationProb: 0,
                thunderstormRisk: false,
              },
              hourly24h: [],
              hourly120h: [],
              incoisOsf: null,
              tideSourceNote: 'Regional view',
              tomorrowMorningWindow: {
                label: 'Regional view',
                maxWaveM: 0,
                maxWindKmh: 0,
                maxGustKmh: 0,
                avgPeriodS: 0,
                thunderstormHours: 0,
              },
              nextHighTide: { time: '--:--', heightM: 0 },
              nextLowTide: { time: '--:--', heightM: 0 },
              lightningAlert: false,
              cycloneAdvisory: null,
            },
            safety: {
              verdict: 'SAFE',
              vesselId: vessel.id,
              vesselName: vessel.name,
              vesselWaveLimitM: vessel.maxSafeWaveM,
              vesselWindLimitKmh: vessel.maxSafeWindKmh,
              peakWave24hM: 0,
              peakWind24hKmh: 0,
              peakGust24hKmh: 0,
              limitingFactor: 'Regional basin view',
              recommendedWindow: 'Regional basin map',
              deterministicRulesTriggered: [],
              overriddenByHazard: false,
            },
            eo: {
              harborId: planner.harbor.id,
              satellitePassIso: new Date().toISOString(),
              cloudCoverPct: null,
              opticalDegraded: false,
              officialPfzStatus: {
                wfsAvailable: false,
                wmsOverlayAvailable: true,
                reason: 'Regional satellite raster layers active.',
              },
              sensorFallbackNote: null,
              pfzZones: [],
              causalSeries30d: [],
              causalSummary: {
                meanSstAnomalyC: null,
                meanChlChangePct: null,
                upwellingIndex: 'Normal',
                primaryDriver: 'Regional satellite view',
                ecologicalMechanism: 'Basin-wide water temperature and plankton patterns',
              },
            },
            geofence: {
              nearestImblName: 'Indian Maritime Boundaries',
              nearestImblDistanceKm: 0,
              nearestImblPoint: [planner.harbor.lon, planner.harbor.lat],
              nearestMpaName: 'Protected Marine Parks',
              nearestMpaDistanceKm: 0,
              insideMpa: false,
              alerts: [],
            },
            route: {
              originHarborId: planner.harbor.id,
              destinationPfzId: 'basin',
              destinationName: planner.visualDirectives.artifactTitle,
              waypoints: [],
              geojson: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [] },
              },
              distanceKm: 0,
              distanceNm: 0,
              etaHours: 0,
              estimatedFuelLiters: 0,
              avoidedZones: [],
              nodesExplored: 0,
              safetyScorePct: 100,
              routeBlockedByHazard: false,
            },
            critic: {
              approved: true,
              finalVerdict: 'SAFE',
              safetyOverrideApplied: false,
              overrideReason: null,
              cloudFallbackFlagged: false,
              imblCriticalFlagged: false,
              auditChecks: [],
            },
            createdAtIso: new Date().toISOString(),
          }
        : undefined;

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
      artifact: basinArtifact,
      trace: steps,
    };

    return {
      assistantMessage,
      resolvedHarborId: planner.harbor.id,
      shouldAutoOpenArtifact: Boolean(basinArtifact && planner.visualDirectives.autoOpenArtifact),
    };
  }

  steps = [
    ...steps,
    makeStep(
      'domains',
      '2. Checking Sea & Weather Data',
      'running',
      `Checking waves, wind, water temp, sea borders & safe route for ${planner.harbor.name}…`,
      undefined,
      2,
      [
        { label: 'Waves & Swell', status: 'running', detail: 'Checking wave height & sea currents…' },
        { label: 'Wind & Gusts', status: 'running', detail: 'Checking coastal winds & storms…' },
        { label: 'Satellite Ocean', status: 'running', detail: 'Checking water temp & green plankton…' },
        { label: 'Storm Alerts', status: 'running', detail: 'Checking cyclone & lightning warnings…' },
        { label: 'Sea Borders', status: 'running', detail: 'Checking international border & sanctuaries…' },
        { label: 'Safe Route', status: 'running', detail: 'Finding safest path offshore…' },
      ],
    ),
  ];
  callbacks.onTraceUpdate([...steps]);

  const tDom = performance.now();
  const [marineRes, eo] = await Promise.all([
    fetchMarineForecast(planner.harbor, scenario, historicalReplayDate).catch((err: unknown): MarineForecastResult => {
      const reason = err instanceof Error ? err.message : 'Weather service unreachable';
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
      ? 'INCOIS + Open-Meteo Forecast'
      : marine.source === 'open-meteo-live'
        ? 'Live Forecast + Storm Alerts'
        : marine.source === 'historical-replay'
          ? `Past Weather Archive (${marine.historicalReplayDate ?? historicalReplayDate})`
          : marine.source === 'scenario-override'
            ? 'Practice Scenario Data'
            : 'Unavailable';

  const midSample = eo.pfzZones[1] ?? eo.pfzZones[0];
  const sstStr = midSample.sstC !== null ? `${midSample.sstC}°C` : 'Unavailable';
  const chlStr = midSample.chlorophyllMgM3 !== null ? `${midSample.chlorophyllMgM3} mg/m³` : 'Cloudy / Blank';
  const marineUnavailable = marine.source === 'unavailable';
  const domainSubItems: AgentTraceSubItem[] = [
    {
      label: 'Waves & Swell',
      status: marineUnavailable ? 'unavailable' : 'done',
      detail: marineUnavailable
        ? 'Feed offline — no wave data guessed'
        : `Highest wave ${safety.peakWave24hM}m (${sourceLabel})`,
    },
    {
      label: 'Wind & Gusts',
      status: marineUnavailable ? 'unavailable' : 'done',
      detail: marineUnavailable
        ? 'Wind forecast unavailable'
        : `Wind ${safety.peakWind24hKmh} km/h · Gusts ${safety.peakGust24hKmh} km/h`,
    },
    {
      label: 'Satellite Ocean',
      status: midSample.chlorophyllMgM3 === null ? 'warning' : 'done',
      detail: `Water Temp ${sstStr} · Plankton ${chlStr} · Cloud ${eo.cloudCoverPct ?? 'N/A'}%`,
    },
    {
      label: 'Storm Alerts',
      status: marine.cycloneAdvisory || marine.lightningAlert || (marine.activeCyclones?.length ?? 0) > 0 ? 'warning' : 'done',
      detail:
        marine.cycloneAdvisory ??
        (marine.lightningAlert
          ? 'Thunderstorm / lightning warning active'
          : 'No active cyclone nearby'),
    },
    {
      label: 'Sea Borders',
      status: geofence.insideMpa || geofence.nearestImblDistanceKm <= 5 ? 'warning' : 'done',
      detail: geofence.insideMpa
        ? `Inside ${geofence.nearestMpaName}`
        : `Sea border ${geofence.nearestImblDistanceKm} km · Sanctuary ${geofence.nearestMpaDistanceKm} km`,
    },
    {
      label: 'Safe Route',
      status: route.routeBlockedByHazard || route.isFallbackRoute ? 'warning' : 'done',
      detail: route.isFallbackRoute
        ? `Route blocked (${route.distanceKm} km)`
        : route.routeBlockedByHazard
          ? `Blocked by rough hazard (${route.distanceKm} km)`
          : `${route.distanceKm} km safe path`,
    },
  ];

  steps = [
    steps[0],
    makeStep(
      'domains',
      '2. Checking Sea & Weather Data',
      marineUnavailable || route.routeBlockedByHazard || geofence.insideMpa ? 'warning' : 'done',
      `${sourceLabel} · Safety: ${safety.verdict} · Water Temp ${sstStr} · Route ${route.distanceKm} km`,
      domMs,
      2,
      domainSubItems,
    ),
    makeStep(
      'critic',
      '3. Safety Rule Verification',
      'running',
      'Double-checking boat limits, data freshness, sea borders & storms…',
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
      ? 'Invalid time'
      : ageHours > 24
        ? `Older data (${ageHours}h ago)`
        : scenario === 'historical_replay'
          ? `Saved archive (${marine.historicalReplayDate ?? historicalReplayDate})`
          : ageHours <= 0
            ? 'Updated just now'
            : `${ageHours}h ago`;
  const validHourCount = marine.hourly24h.filter((h) => Number.isFinite(h.waveHeightM)).length;
  const conflictTriggered = safety.deterministicRulesTriggered.some((r) => r.includes('CONFLICT'));

  steps[steps.length - 1] = makeStep(
    'critic',
    '3. Safety Rule Verification',
    critic.safetyOverrideApplied || critic.imblCriticalFlagged || geofence.insideMpa || !critic.approved
      ? 'warning'
      : 'done',
    critic.overrideReason ?? `Final safety rating locked at ${critic.finalVerdict} (${critic.auditChecks.length} checks passed).`,
    Math.max(8, Math.round(performance.now() - tCrit)),
    3,
    [
      { label: 'Boat Limits', status: lockedSafety.verdict === 'SAFE' ? 'done' : 'warning', detail: `${vessel.name}: max ${vessel.maxSafeWaveM}m waves / ${vessel.maxSafeWindKmh} km/h wind` },
      { label: 'Forecast Hours', status: validHourCount < 18 ? 'warning' : 'done', detail: `${validHourCount}/${marine.hourly24h.length || 24} hours ready` },
      { label: 'Last Updated', status: ageHours > 24 ? 'warning' : 'done', detail: criticFreshness },
      { label: 'Sea Borders', status: geofence.insideMpa || critic.imblCriticalFlagged ? 'warning' : 'done', detail: geofence.insideMpa ? `Inside ${geofence.nearestMpaName}` : `Sea border ${geofence.nearestImblDistanceKm} km` },
      { label: 'Source Check', status: conflictTriggered ? 'warning' : 'done', detail: conflictTriggered ? 'Using stricter peak reading' : 'Sources agree' },
      { label: 'Final Rating', status: lockedSafety.verdict === 'UNSAFE' ? 'warning' : 'done', detail: lockedSafety.verdict },
    ],
  );

  steps.push(
    makeStep(
      'synthesizer',
      '4. Writing Your Briefing',
      'running',
      `Preparing plain-language coastal briefing in ${planner.effectiveLanguage.toUpperCase()}…`,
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
      '4. Writing Your Briefing',
      synthMeta.guardTriggered || synthMeta.fallbackUsed ? 'warning' : 'done',
      synthMeta.fallbackUsed
        ? `Backup safety briefing shown (${synthMeta.credentialMissing ? 'AI key missing' : synthMeta.guardReasons.join(', ') || 'service busy'}) — ${lockedSafety.verdict} rating kept.`
        : `Briefing checked and written in ${synthMeta.language} (${lockedSafety.verdict}).`,
      Math.round(performance.now() - tSynth),
      4,
      [
        { label: 'Language', status: 'done', detail: synthMeta.language },
        { label: 'Briefing', status: synthMeta.credentialMissing || synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.credentialMissing ? 'Backup used (no key)' : synthMeta.fallbackUsed ? 'Backup used' : 'Completed' },
        { label: 'Safety Check', status: synthMeta.guardTriggered ? 'warning' : 'done', detail: synthMeta.guardTriggered ? `Corrected (${synthMeta.guardReasons.join(', ')})` : `Matches ${lockedSafety.verdict}` },
        { label: 'Mode', status: synthMeta.fallbackUsed ? 'warning' : 'done', detail: synthMeta.fallbackUsed ? 'Offline backup note' : 'Live AI summary' },
      ],
    );
  } catch (err) {
    synthError = err instanceof Error ? err.message : 'Unable to reach AI briefing service.';
    steps[steps.length - 1] = makeStep(
      'synthesizer',
      '4. Writing Your Briefing',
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
    defaultOsfView: planner.visualDirectives.defaultOsfView,
    defaultHorizon: planner.visualDirectives.defaultHorizon,
    defaultWmsOverlay: planner.visualDirectives.defaultWmsOverlay,
    mapFocus: planner.visualDirectives.mapFocus,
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
