import { getLanguageConfig } from '../data/languages';
import {
  AStarRouteResult,
  ChatMessage,
  CriticAudit,
  EoOceanResult,
  GeofenceResult,
  LanguageCode,
  MarineForecastResult,
  PlannerOutput,
  SafetyAssessment,
  SynthesizerRunMeta,
  VesselClass,
} from '../data/types';
import {
  buildDeterministicFallbackBrief,
  extractLockedVerdict,
  verifyAndGuardSynthesisOutput,
} from './synthesisGuard';

export interface SynthesisPayload {
  userQuery: string;
  languageCode: LanguageCode;
  languageName: string;
  glossary: Record<string, string>;
  isConceptual: boolean;
  intent: string;
  recentHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
  groundedData: Record<string, unknown> | null;
}

export interface SynthesizerDetailedOutput {
  text: string;
  meta: SynthesizerRunMeta;
}

export async function runGeminiSynthesizerDetailed(params: {
  userQuery: string;
  planner: PlannerOutput;
  vessel: VesselClass;
  recentMessages: ChatMessage[];
  marine?: MarineForecastResult;
  safety?: SafetyAssessment;
  eo?: EoOceanResult;
  geofence?: GeofenceResult;
  route?: AStarRouteResult;
  critic?: CriticAudit;
}): Promise<SynthesizerDetailedOutput> {
  const {
    userQuery,
    planner,
    vessel,
    recentMessages,
    marine,
    safety,
    eo,
    geofence,
    route,
    critic,
  } = params;

  const langCfg = getLanguageConfig(planner.effectiveLanguage);
  const recentHistory = recentMessages
    .slice(-10)
    .filter((m) => m.content && !m.isStreaming)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1200),
    }));

  const includeEo =
    planner.intent === 'causal_decline' ||
    planner.intent === 'chl_sst_high' ||
    planner.intent === 'pfz_advisory' ||
    planner.intent === 'fishery_info' ||
    planner.visualDirectives.defaultOsfParam === 'sst';

  const includeRoute =
    planner.intent === 'safe_route' ||
    planner.intent === 'hazards_geofence' ||
    Boolean(critic?.imblCriticalFlagged);

  const includeTides =
    planner.intent === 'tides_weather' ||
    planner.visualDirectives.defaultOsfParam === 'tides' ||
    planner.intent === 'safety_tomorrow';

  const includeSafety =
    Boolean(critic?.safetyOverrideApplied) ||
    Boolean(critic?.imblCriticalFlagged) ||
    critic?.finalVerdict === 'UNSAFE' ||
    critic?.finalVerdict === 'CAUTION' ||
    safety?.verdict === 'UNSAFE' ||
    safety?.verdict === 'CAUTION' ||
    planner.intent === 'safety_tomorrow' ||
    planner.intent === 'cyclone_alerts' ||
    planner.intent === 'tides_weather' ||
    planner.intent === 'safe_route' ||
    planner.intent === 'hazards_geofence' ||
    planner.intent === 'general_operational';

  const groundedData = planner.isConceptual
    ? null
    : {
        harbor: {
          name: planner.harbor.name,
          state: planner.harbor.state,
          basin: planner.harbor.basin,
          shelfDepthM: planner.harbor.shelfDepthM,
          typicalLocalFish: planner.harbor.targetSpecies,
          coordinates: [planner.harbor.lat, planner.harbor.lon],
        },
        vessel: {
          name: vessel.name,
          maxSafeWaveM: vessel.maxSafeWaveM,
          maxSafeWindKmh: vessel.maxSafeWindKmh,
        },
        deterministicSafety:
          includeSafety && safety
            ? {
                LOCKED_VERDICT: critic?.finalVerdict ?? safety.verdict,
                peakWave24hM: safety.peakWave24hM,
                peakWind24hKmh: safety.peakWind24hKmh,
                peakGust24hKmh: safety.peakGust24hKmh,
                limitingFactor: safety.limitingFactor,
                recommendedWindow: safety.recommendedWindow,
              }
            : null,
        marineTelemetry: marine
          ? {
              source: marine.source,
              current: {
                ...(includeSafety
                  ? {
                      waveHeightM: marine.current.waveHeightM,
                      swellHeightM: marine.current.swellHeightM,
                      wavePeriodS: marine.current.wavePeriodS,
                      windSpeedKmh: marine.current.windSpeedKmh,
                      windGustKmh: marine.current.windGustKmh,
                    }
                  : {}),
                currentSpeedMs: marine.current.currentSpeedMs,
                sstC: marine.current.sstC,
                ...(includeTides ? { tideHeightM_harmonicEstimate: marine.current.tideHeightM } : {}),
              },
              ...(includeSafety ? { tomorrowMorning: marine.tomorrowMorningWindow } : {}),
              ...(includeTides
                ? {
                    nextHighTide_harmonicEstimate: marine.nextHighTide,
                    nextLowTide_harmonicEstimate: marine.nextLowTide,
                  }
                : {}),
              ...(marine.lightningAlert || marine.cycloneAdvisory || marine.activeCyclones?.length
                ? {
                    lightningAlert: marine.lightningAlert,
                    cycloneAdvisory: marine.cycloneAdvisory,
                    imdBulletinTitle: marine.imdBulletinTitle,
                    activeCyclonesCount: marine.activeCyclones?.length ?? 0,
                  }
                : {}),
            }
          : null,
        earthObservation:
          includeEo && eo
            ? {
                cloudCoverPct: eo.cloudCoverPct,
                officialPfzStatus: eo.officialPfzStatus,
                measuredShelfSamples: eo.pfzZones,
                causal30dSummary: eo.causalSummary,
                latestDaySstAnomaly:
                  eo.causalSeries30d.length > 0
                    ? eo.causalSeries30d[eo.causalSeries30d.length - 1]
                    : null,
              }
            : null,
        geofence:
          includeRoute && geofence
            ? {
                nearestImblName: geofence.nearestImblName,
                nearestImblDistanceKm: geofence.nearestImblDistanceKm,
                nearestMpaName: geofence.nearestMpaName,
                nearestMpaDistanceKm: geofence.nearestMpaDistanceKm,
                insideMpa: geofence.insideMpa,
                alerts: geofence.alerts,
              }
            : null,
        astarRoute:
          includeRoute && route
            ? {
                destinationName: route.destinationName,
                distanceKm: route.distanceKm,
                distanceNm: route.distanceNm,
                etaHours: route.etaHours,
                estimatedFuelLiters: route.estimatedFuelLiters,
                avoidedZones: route.avoidedZones,
                routeBlockedByHazard: route.routeBlockedByHazard,
                isFallbackRoute: Boolean(route.isFallbackRoute),
                reachedDestination: route.reachedDestination ?? true,
                fallbackReason: route.fallbackReason ?? null,
              }
            : null,
        criticAudit: critic
          ? {
              finalVerdict: critic.finalVerdict,
              safetyOverrideApplied: critic.safetyOverrideApplied,
              overrideReason: critic.overrideReason,
              imblCriticalFlagged: critic.imblCriticalFlagged,
            }
          : null,
      };

  const payload: SynthesisPayload = {
    userQuery,
    languageCode: planner.effectiveLanguage,
    languageName: langCfg.nativeLabel,
    glossary: langCfg.glossary,
    isConceptual: planner.isConceptual,
    intent: planner.intent,
    recentHistory,
    groundedData,
  };

  const lockedVerdict = extractLockedVerdict(groundedData);

  try {
    const ac = new AbortController();
    const fetchTimer = setTimeout(() => ac.abort(), 62000);
    let res: Response;
    try {
      res = await fetch('/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ac.signal,
      });
    } finally {
      clearTimeout(fetchTimer);
    }

    if (!res.ok) {
      return {
        text: buildDeterministicFallbackBrief({
          groundedData,
          isConceptual: planner.isConceptual,
          reasonTag: `HTTP_${res.status}`,
          languageName: langCfg.nativeLabel,
        }),
        meta: {
          language: langCfg.nativeLabel,
          languageCode: planner.effectiveLanguage,
          guardTriggered: true,
          fallbackUsed: true,
          credentialMissing: false,
          guardReasons: [`HTTP_${res.status}`],
          lockedVerdict,
        },
      };
    }

    const data = await res.json();
    const clientGuarded = verifyAndGuardSynthesisOutput({
      rawText: data?.text,
      groundedData,
      isConceptual: planner.isConceptual,
      languageName: langCfg.nativeLabel,
      fallbackReasonIfEmpty: 'CLIENT_EMPTY_OR_MALFORMED_RESPONSE',
    });

    const serverGuardTriggered = Boolean(data?.guardTriggered);
    const serverFallbackUsed = Boolean(data?.fallbackUsed);
    const serverReasons = Array.isArray(data?.guardReasons) ? (data.guardReasons as string[]) : [];

    return {
      text: clientGuarded.text,
      meta: {
        language: langCfg.nativeLabel,
        languageCode: planner.effectiveLanguage,
        guardTriggered: serverGuardTriggered || clientGuarded.guardTriggered,
        fallbackUsed: serverFallbackUsed || clientGuarded.fallbackUsed,
        credentialMissing: Boolean(data?.credentialMissing),
        guardReasons: Array.from(new Set([...serverReasons, ...clientGuarded.guardReasons])),
        lockedVerdict: clientGuarded.lockedVerdict ?? lockedVerdict,
      },
    };
  } catch (err: unknown) {
    const reasonTag = err instanceof Error ? err.message.slice(0, 60) : 'SYNTHESIS_NETWORK_ERROR';
    return {
      text: buildDeterministicFallbackBrief({
        groundedData,
        isConceptual: planner.isConceptual,
        reasonTag,
        languageName: langCfg.nativeLabel,
      }),
      meta: {
        language: langCfg.nativeLabel,
        languageCode: planner.effectiveLanguage,
        guardTriggered: true,
        fallbackUsed: true,
        credentialMissing: false,
        guardReasons: [reasonTag],
        lockedVerdict,
      },
    };
  }
}

export async function runGeminiSynthesizer(params: {
  userQuery: string;
  planner: PlannerOutput;
  vessel: VesselClass;
  recentMessages: ChatMessage[];
  marine?: MarineForecastResult;
  safety?: SafetyAssessment;
  eo?: EoOceanResult;
  geofence?: GeofenceResult;
  route?: AStarRouteResult;
  critic?: CriticAudit;
}): Promise<string> {
  const out = await runGeminiSynthesizerDetailed(params);
  return out.text;
}
