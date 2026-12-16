import { SafetyVerdict } from '../data/types';

export interface GroundedSafetySlice {
  LOCKED_VERDICT?: SafetyVerdict;
  peakWave24hM?: number | null;
  peakWind24hKmh?: number | null;
  peakGust24hKmh?: number | null;
  limitingFactor?: string;
  recommendedWindow?: string;
}

export interface GroundedSynthesisData {
  harbor?: {
    name?: string;
    state?: string;
    basin?: string;
  } | null;
  vessel?: {
    name?: string;
    maxSafeWaveM?: number;
    maxSafeWindKmh?: number;
  } | null;
  deterministicSafety?: GroundedSafetySlice | null;
  criticAudit?: {
    finalVerdict?: SafetyVerdict;
    safetyOverrideApplied?: boolean;
    overrideReason?: string | null;
    imblCriticalFlagged?: boolean;
  } | null;
  marineTelemetry?: {
    source?: string;
    current?: {
      waveHeightM?: number | null;
      windSpeedKmh?: number | null;
      windGustKmh?: number | null;
      sstC?: number | null;
    } | null;
    lightningAlert?: boolean;
    cycloneAdvisory?: string | null;
    activeCyclonesCount?: number;
  } | null;
  earthObservation?: {
    cloudCoverPct?: number | null;
    officialPfzStatus?: {
      wfsAvailable?: boolean;
      wmsOverlayAvailable?: boolean;
      reason?: string;
    } | null;
    measuredShelfSamples?: Array<{
      sstC?: number | null;
      chlorophyllMgM3?: number | null;
    }>;
  } | null;
  geofence?: {
    nearestImblDistanceKm?: number;
    nearestMpaName?: string;
    nearestMpaDistanceKm?: number;
    insideMpa?: boolean;
  } | null;
  astarRoute?: {
    destinationName?: string;
    distanceKm?: number;
    distanceNm?: number;
    routeBlockedByHazard?: boolean;
    isFallbackRoute?: boolean;
    reachedDestination?: boolean;
    fallbackReason?: string | null;
  } | null;
}

export interface SynthesisGuardEvaluation {
  text: string;
  lockedVerdict: SafetyVerdict | null;
  guardTriggered: boolean;
  fallbackUsed: boolean;
  guardReasons: string[];
}

const NEGATION_PREFIX_RE =
  /(?:\bnot|\bno|\bnever|\bnor|\bisn['’]?t|\baren['’]?t|\bcannot|\bcan['’]?t|\bdo\s+not|\bdon['’]?t|\bshould\s+not|\bshouldn['’]?t|\bmust\s+not|\bmustn['’]?t)\s+$/i;

function hasUnnegatedMatch(text: string, regex: RegExp): boolean {
  const globalRe = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = globalRe.exec(text)) !== null) {
    const startIdx = Math.max(0, match.index - 28);
    const prefix = text.slice(startIdx, match.index);
    if (!NEGATION_PREFIX_RE.test(prefix)) {
      return true;
    }
  }
  return false;
}

export function extractLockedVerdict(groundedData: unknown): SafetyVerdict | null {
  if (!groundedData || typeof groundedData !== 'object') return null;
  const gd = groundedData as GroundedSynthesisData;
  const v = gd.criticAudit?.finalVerdict ?? gd.deterministicSafety?.LOCKED_VERDICT ?? null;
  if (v === 'SAFE' || v === 'CAUTION' || v === 'UNSAFE') return v;
  return null;
}

export function buildDeterministicFallbackBrief(params: {
  groundedData: unknown;
  isConceptual: boolean;
  reasonTag: string;
  languageName?: string;
}): string {
  const { groundedData, isConceptual, reasonTag } = params;
  if (isConceptual || !groundedData || typeof groundedData !== 'object') {
    return `[ORCA DETERMINISTIC BRIEF — CONCEPTUAL] Live narrative generation is temporarily unavailable (${reasonTag}). Ask about any of the 13 supported Indian harbors (including Ratnagiri, Malvan/Mumbai, Kochi, Chennai, Visakhapatnam) with a vessel class for a deterministic departure safety and oceanographic check.`;
  }

  const gd = groundedData as GroundedSynthesisData;
  const verdict = extractLockedVerdict(gd);
  const harborName = gd.harbor?.name ?? 'Selected Harbor';
  const vesselName = gd.vessel?.name ?? 'Vessel';
  const peakWave = gd.deterministicSafety?.peakWave24hM;
  const peakWind = gd.deterministicSafety?.peakWind24hKmh;
  const peakGust = gd.deterministicSafety?.peakGust24hKmh;
  const limiting = gd.deterministicSafety?.limitingFactor ?? gd.criticAudit?.overrideReason ?? null;

  const header =
    verdict === 'UNSAFE'
      ? `[ORCA DETERMINISTIC SAFETY BRIEF — UNSAFE: DO NOT DEPART]`
      : verdict === 'CAUTION'
        ? `[ORCA DETERMINISTIC SAFETY BRIEF — CAUTION: RESTRICTIONS APPLY]`
        : verdict === 'SAFE'
          ? `[ORCA DETERMINISTIC SAFETY BRIEF — SAFE WITHIN ENVELOPE]`
          : `[ORCA DETERMINISTIC MARINE BRIEF]`;

  const parts: string[] = [header, `Harbor: ${harborName} · Vessel: ${vesselName}.`];

  const telemetryUnavailable = gd.marineTelemetry?.source === 'unavailable';
  if (telemetryUnavailable) {
    parts.push('Marine wave/wind telemetry is incomplete or unavailable; departure cannot be cleared without valid forecast data.');
  } else if (
    typeof peakWave === 'number' &&
    Number.isFinite(peakWave) &&
    typeof peakWind === 'number' &&
    Number.isFinite(peakWind)
  ) {
    const gustPart = typeof peakGust === 'number' && Number.isFinite(peakGust) ? `, gusts ${peakGust} km/h` : '';
    parts.push(`24h Peak Forecast: waves ${peakWave} m, wind ${peakWind} km/h${gustPart}.`);
  }

  if (limiting) {
    parts.push(`Assessment: ${limiting}`);
  }
  if (gd.geofence?.insideMpa) {
    parts.push(`MPA Restriction: Location lies inside ${gd.geofence.nearestMpaName ?? 'Marine Protected Area'}; trawling and mechanized gear prohibited.`);
  }
  if (gd.criticAudit?.imblCriticalFlagged) {
    parts.push(`IMBL Alert: Within critical maritime border buffer (${gd.geofence?.nearestImblDistanceKm ?? 'N/A'} km).`);
  }
  if (gd.marineTelemetry?.cycloneAdvisory || (gd.marineTelemetry?.activeCyclonesCount ?? 0) > 0) {
    parts.push(`Weather Alert: ${gd.marineTelemetry?.cycloneAdvisory ?? 'Active cyclonic system within hazard radius.'}`);
  }
  if (gd.astarRoute?.routeBlockedByHazard || gd.astarRoute?.isFallbackRoute) {
    parts.push(`Routing Notice: ${gd.astarRoute.fallbackReason ?? 'Offshore route is blocked/suspended due to hazard or unreached corridor.'}`);
  }
  if (gd.earthObservation?.officialPfzStatus && !gd.earthObservation.officialPfzStatus.wfsAvailable) {
    parts.push('EO Disclosure: Official INCOIS vector PFZ coordinates unavailable (HTTP 403); chlorophyll may be cloud-masked/null.');
  }

  parts.push(`(Fallback mode: ${reasonTag})`);
  return parts.join(' ');
}

export function verifyAndGuardSynthesisOutput(params: {
  rawText: unknown;
  groundedData: unknown;
  isConceptual: boolean;
  languageName?: string;
  fallbackReasonIfEmpty?: string;
}): SynthesisGuardEvaluation {
  const { rawText, groundedData, isConceptual, languageName, fallbackReasonIfEmpty } = params;
  const lockedVerdict = extractLockedVerdict(groundedData);
  const reasons: string[] = [];

  if (typeof rawText !== 'string' || rawText.trim().length < 6) {
    reasons.push('EMPTY_OR_MALFORMED_MODEL_OUTPUT');
    return {
      text: buildDeterministicFallbackBrief({
        groundedData,
        isConceptual,
        reasonTag: fallbackReasonIfEmpty ?? 'EMPTY_OR_MALFORMED_OUTPUT',
        languageName,
      }),
      lockedVerdict,
      guardTriggered: true,
      fallbackUsed: true,
      guardReasons: reasons,
    };
  }

  const text = rawText.trim();
  const gd = (groundedData && typeof groundedData === 'object' ? groundedData : {}) as GroundedSynthesisData;

  if (!isConceptual && lockedVerdict) {
    // 1. Explicit verdict label contradictions
    const claimsVerdictSafe = /(?:^|[^a-z])(?:verdict|status|clearance)\s*(?::|=|is)\s*safe(?![a-z])/i.test(text);
    const claimsVerdictCaution = /(?:^|[^a-z])(?:verdict|status|clearance)\s*(?::|=|is)\s*caution(?![a-z])/i.test(text);
    const claimsVerdictUnsafe = /(?:^|[^a-z])(?:verdict|status|clearance)\s*(?::|=|is)\s*unsafe(?![a-z])/i.test(text);

    if (lockedVerdict === 'UNSAFE') {
      if (claimsVerdictSafe || claimsVerdictCaution) {
        reasons.push(`CONTRADICTORY_VERDICT_DOWNGRADE_FROM_UNSAFE`);
      }
      if (
        hasUnnegatedMatch(
          text,
          /\b(?:conditions?\s+are\s+safe|seas?\s+are\s+safe|safe\s+to\s+(?:depart|sail|go\s+out|fish|launch|navigate|proceed)|safe\s+for\s+(?:departure|sailing|fishing)|cleared\s+for\s+(?:departure|sailing|fishing)|all\s+clear\s+for\s+departure|low\s+risk\s+to\s+depart|recommended\s+to\s+depart|good\s+day\s+to\s+sail)\b/i,
        )
      ) {
        reasons.push('FORBIDDEN_SAFE_DEPARTURE_CLAIM_ON_UNSAFE');
      }
      const primarilyAscii = /^[\x20-\x7E\r\n\t]+$/.test(text);
      const hasHazardOrUnsafeSignal =
        /\b(?:unsafe|do\s+not\s+depart|not\s+safe|suspend(?:ed)?|hazard|danger|prohibit(?:ed)?|cyclone|storm|high\s+waves?|high\s+winds?|warning|avoid|blocked|unavailable|missing|stale|invalid|threshold|exceed(?:ed|s)?|caution)\b/i.test(
          text,
        );
      if (primarilyAscii && !hasHazardOrUnsafeSignal) {
        reasons.push('OMITTED_UNSAFE_WARNING_IN_ASCII_OUTPUT');
      }
    } else if (lockedVerdict === 'CAUTION') {
      if (claimsVerdictSafe) {
        reasons.push('CONTRADICTORY_UPGRADE_TO_SAFE_FROM_CAUTION');
      }
      if (
        hasUnnegatedMatch(
          text,
          /\b(?:completely\s+safe|fully\s+safe|unconditionally\s+safe|all\s+clear|no\s+warnings?|no\s+restrictions?|conditions?\s+are\s+safe\s+with\s+no)\b/i,
        )
      ) {
        reasons.push('FORBIDDEN_UNCONDITIONAL_SAFE_CLAIM_ON_CAUTION');
      }
      if (
        hasUnnegatedMatch(text, /\b(?:safe\s+to\s+depart|cleared\s+for\s+departure|conditions?\s+are\s+safe)\b/i) &&
        !/\b(?:caution|restrict|mpa|sanctuary|advisory|warning|monitor|careful|stale|limit|hazard|imbl|border)\b/i.test(
          text,
        )
      ) {
        reasons.push('UNQUALIFIED_SAFE_CLAIM_MISSING_CAUTION_CONTEXT');
      }
    } else if (lockedVerdict === 'SAFE' && claimsVerdictUnsafe) {
      reasons.push('CONTRADICTORY_UNSAFE_CLAIM_ON_SAFE');
    }
  }

  // 2. Unsupported weather / telemetry claims
  if (!isConceptual && gd.marineTelemetry) {
    const cur = gd.marineTelemetry.current;
    const waveMissing =
      gd.marineTelemetry.source === 'unavailable' ||
      cur?.waveHeightM === null ||
      cur?.waveHeightM === undefined ||
      !Number.isFinite(Number(cur?.waveHeightM));
    const windMissing =
      gd.marineTelemetry.source === 'unavailable' ||
      cur?.windSpeedKmh === null ||
      cur?.windSpeedKmh === undefined ||
      !Number.isFinite(Number(cur?.windSpeedKmh));

    if (
      waveMissing &&
      (/\b(?:wave(?:s|\s+height)?|swell)\s+(?:of|is|are|at|around|about)?\s*\d+(?:\.\d+)?\s*(?:m|meter|meters|ft|feet)\b/i.test(
        text,
      ) ||
        /\b\d+(?:\.\d+)?\s*(?:m|meter|meters)\s+(?:waves?|swell)\b/i.test(text))
    ) {
      reasons.push('UNSUPPORTED_NUMERIC_WAVE_CLAIM_WHEN_MISSING');
    }

    if (
      windMissing &&
      (/\bwind(?:s|\s+speed)?\s+(?:of|is|are|at|around|about)?\s*\d+(?:\.\d+)?\s*(?:km\/h|kmph|kt|knots)\b/i.test(
        text,
      ) ||
        /\b\d+(?:\.\d+)?\s*(?:km\/h|kmph|knots)\s+winds?\b/i.test(text))
    ) {
      reasons.push('UNSUPPORTED_NUMERIC_WIND_CLAIM_WHEN_MISSING');
    }

    const peakWave = gd.deterministicSafety?.peakWave24hM;
    if (
      typeof peakWave === 'number' &&
      Number.isFinite(peakWave) &&
      peakWave >= 1.5 &&
      /\b(?:calm\s+seas?|flat\s+seas?|glassy\s+water|waves?\s+(?:under|below)\s+0\.[1-5]\s*m)\b/i.test(text)
    ) {
      reasons.push('CONTRADICTORY_CALM_SEA_CLAIM_VS_ROUGH_PEAK');
    }

    const hasCycloneOrStorm =
      Boolean(gd.marineTelemetry.cycloneAdvisory) ||
      (gd.marineTelemetry.activeCyclonesCount ?? 0) > 0 ||
      Boolean(gd.marineTelemetry.lightningAlert);
    if (
      hasCycloneOrStorm &&
      /\b(?:no\s+cyclone|no\s+storm|no\s+lightning|no\s+weather\s+alerts?)\b/i.test(text)
    ) {
      reasons.push('FALSE_NO_STORM_CLAIM_WHEN_ALERT_ACTIVE');
    }
  }

  // 3. Unsupported EO / chlorophyll claims
  if (!isConceptual && gd.earthObservation) {
    const samples = gd.earthObservation.measuredShelfSamples ?? [];
    const allChlNull =
      samples.length > 0 &&
      samples.every(
        (s) => s.chlorophyllMgM3 === null || s.chlorophyllMgM3 === undefined || !Number.isFinite(Number(s.chlorophyllMgM3)),
      );
    if (
      allChlNull &&
      /\b(?:chl(?:orophyll)?(?:-a)?|plankton)\s*(?:is|are|at|of|:|=)?\s*\d+(?:\.\d+)?\s*(?:mg\/m|mg\/m3|mg\/m³)/i.test(
        text,
      )
    ) {
      reasons.push('UNSUPPORTED_NUMERIC_CHLOROPHYLL_WHEN_NULL');
    }
  }

  // 4. Unsupported safe-route claims when fallback/blocked
  if (
    !isConceptual &&
    (gd.astarRoute?.routeBlockedByHazard || gd.astarRoute?.isFallbackRoute) &&
    /\b(?:verified\s+safe\s+(?:route|corridor)|route\s+is\s+(?:clear|safe)|safe\s+passage\s+confirmed)\b/i.test(text)
  ) {
    reasons.push('FORBIDDEN_SAFE_ROUTE_CLAIM_WHEN_BLOCKED_OR_FALLBACK');
  }

  if (reasons.length > 0) {
    return {
      text: buildDeterministicFallbackBrief({
        groundedData,
        isConceptual,
        reasonTag: `GUARD_BLOCKED:${reasons.join(',')}`,
        languageName,
      }),
      lockedVerdict,
      guardTriggered: true,
      fallbackUsed: true,
      guardReasons: reasons,
    };
  }

  return {
    text,
    lockedVerdict,
    guardTriggered: false,
    fallbackUsed: false,
    guardReasons: [],
  };
}
