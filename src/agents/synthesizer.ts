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
  VesselClass,
} from '../data/types';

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

/**
 * Calls the server-side Gemini synthesis proxy (/api/synthesize),
 * supplying ONLY grounded tool JSON, critic audit directives, recent chat history,
 * selected language, and regional maritime glossary.
 */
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
    .slice(-6)
    .filter((m) => m.content && !m.isStreaming)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 700),
    }));

  const groundedData = planner.isConceptual
    ? null
    : {
        harbor: {
          name: planner.harbor.name,
          state: planner.harbor.state,
          basin: planner.harbor.basin,
          coordinates: [planner.harbor.lat, planner.harbor.lon],
        },
        vessel: {
          name: vessel.name,
          lengthM: vessel.lengthM,
          maxSafeWaveM: vessel.maxSafeWaveM,
          maxSafeWindKmh: vessel.maxSafeWindKmh,
        },
        deterministicSafety: safety
          ? {
              LOCKED_VERDICT: critic?.finalVerdict ?? safety.verdict,
              baseVerdict: safety.verdict,
              peakWave24hM: safety.peakWave24hM,
              peakWind24hKmh: safety.peakWind24hKmh,
              peakGust24hKmh: safety.peakGust24hKmh,
              limitingFactor: safety.limitingFactor,
              recommendedWindow: safety.recommendedWindow,
              rules: safety.deterministicRulesTriggered,
            }
          : null,
        marineTelemetry: marine
          ? {
              source: marine.source,
              current: {
                waveHeightM: marine.current.waveHeightM,
                wavePeriodS: marine.current.wavePeriodS,
                windSpeedKmh: marine.current.windSpeedKmh,
                windGustKmh: marine.current.windGustKmh,
                tideHeightM: marine.current.tideHeightM,
              },
              tomorrowMorning: marine.tomorrowMorningWindow,
              nextHighTide: marine.nextHighTide,
              nextLowTide: marine.nextLowTide,
              lightningAlert: marine.lightningAlert,
              cycloneAdvisory: marine.cycloneAdvisory,
            }
          : null,
        earthObservation: eo
          ? {
              cloudCoverPct: eo.cloudCoverPct,
              opticalDegraded: eo.opticalDegraded,
              sensorFallbackNote: eo.sensorFallbackNote,
              rankedPFZs: eo.pfzZones,
              causal30dSummary: eo.causalSummary,
              latestDayAnomaly: eo.causalSeries30d[eo.causalSeries30d.length - 1],
            }
          : null,
        geofence: geofence
          ? {
              nearestImblName: geofence.nearestImblName,
              nearestImblDistanceKm: geofence.nearestImblDistanceKm,
              nearestMpaName: geofence.nearestMpaName,
              nearestMpaDistanceKm: geofence.nearestMpaDistanceKm,
              insideMpa: geofence.insideMpa,
              alerts: geofence.alerts,
              driftPoint: geofence.driftPoint,
            }
          : null,
        astarRoute: route
          ? {
              destinationName: route.destinationName,
              distanceKm: route.distanceKm,
              distanceNm: route.distanceNm,
              etaHours: route.etaHours,
              estimatedFuelLiters: route.estimatedFuelLiters,
              avoidedZones: route.avoidedZones,
              routeBlockedByHazard: route.routeBlockedByHazard,
            }
          : null,
        criticAudit: critic,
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

  const res = await fetch('/api/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let errText = `Gemini synthesis server returned HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.error) errText = errJson.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errText);
  }

  const data = await res.json();
  if (!data?.text || typeof data.text !== 'string') {
    throw new Error('Empty synthesis response received from server.');
  }

  return data.text;
}
