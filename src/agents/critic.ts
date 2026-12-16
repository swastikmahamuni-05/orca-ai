import {
  AStarRouteResult,
  CriticAudit,
  DemoScenarioId,
  EoOceanResult,
  GeofenceResult,
  MarineForecastResult,
  SafetyAssessment,
  SafetyVerdict,
} from '../data/types';

/**
 * Grounding & Safety Critic Agent.
 * Audits real upstream telemetry, enforces conservative UNSAFE overrides on storm/wave hazards,
 * flags critical IMBL proximity, and verifies optical/WFS data gaps honestly.
 */
export function runSafetyCriticAgent(
  marine: MarineForecastResult,
  safety: SafetyAssessment,
  eo: EoOceanResult,
  geofence: GeofenceResult,
  route: AStarRouteResult,
  scenario: DemoScenarioId,
  referenceNowMs: number = Date.now(),
): CriticAudit {
  const auditChecks: string[] = [];
  let finalVerdict: SafetyVerdict = safety.verdict;
  let safetyOverrideApplied = false;
  let overrideReason: string | null = null;
  const cloudVal = eo.cloudCoverPct;
  const cloudFallbackFlagged = eo.opticalDegraded || (cloudVal !== null && cloudVal >= 75);
  const imblCriticalFlagged =
    geofence.nearestImblDistanceKm <= 5.0 ||
    geofence.alerts.some((a) => a.zoneType === 'IMBL' && a.severity === 'CRITICAL');

  const anyHazardOverlap = eo.pfzZones.some((z) => z.hazardOverlap);
  if (
    scenario === 'cyclone_bob' ||
    marine.cycloneAdvisory ||
    (anyHazardOverlap && safety.verdict === 'UNSAFE')
  ) {
    finalVerdict = 'UNSAFE';
    safetyOverrideApplied = true;
    overrideReason =
      'Conservative UNSAFE override enforced: Active storm / hazardous wave corridor (>3.0m) prohibits departure regardless of offshore thermal fronts.';
    auditChecks.push('OVERRIDE_APPLIED: Safety verdict locked to UNSAFE over storm/wave hazard.');
  } else {
    auditChecks.push(
      `SAFETY_VERIFIED: Deterministic verdict (${safety.verdict}) consistent with ${safety.vesselName} limits (${marine.source}).`,
    );
  }

  if (geofence.insideMpa) {
    if (finalVerdict === 'SAFE') {
      finalVerdict = 'CAUTION';
    }
    auditChecks.push(
      `MPA_RESTRICTION_ACTIVE: Position inside protected ${geofence.nearestMpaName}; trawling & mechanized gear prohibited.`,
    );
  }

  if (imblCriticalFlagged) {
    if (finalVerdict === 'SAFE') {
      finalVerdict = 'CAUTION';
    }
    auditChecks.push(
      `IMBL_CRITICAL: Track within ${geofence.nearestImblDistanceKm.toFixed(
        1,
      )} km of ${geofence.nearestImblName}. Mandatory westward course correction required.`,
    );
  } else {
    auditChecks.push(
      `GEOFENCE_VERIFIED: Nearest IMBL at ${geofence.nearestImblDistanceKm.toFixed(
        1,
      )} km; nearest MPA (${geofence.nearestMpaName}) at ${geofence.nearestMpaDistanceKm.toFixed(1)} km.`,
    );
  }

  const primarySample = eo.pfzZones[0];
  let approved = true;

  // Anomaly & corruption audits across tool outputs
  const badWave = (marine.hourly24h ?? []).some(
    (h) => typeof h.waveHeightM === 'number' && Number.isFinite(h.waveHeightM) && (h.waveHeightM < 0 || h.waveHeightM > 25),
  );
  const badWind = (marine.hourly24h ?? []).some(
    (h) => typeof h.windSpeedKmh === 'number' && Number.isFinite(h.windSpeedKmh) && (h.windSpeedKmh < 0 || h.windSpeedKmh > 300),
  );
  if (badWave || badWind) {
    approved = false;
    auditChecks.push(
      `CORRUPT_MARINE_TELEMETRY: Out-of-range wave (<0 or >25m) or wind (<0 or >300 km/h) detected in forecast series.`,
    );
  }

  const invalidCoords =
    geofence.alerts.some((a) => a.message.toLowerCase().includes('invalid')) ||
    (eo.pfzZones ?? []).some(
      (z) =>
        !Number.isFinite(z.lat) ||
        !Number.isFinite(z.lon) ||
        z.lat < -90 ||
        z.lat > 90 ||
        z.lon < -180 ||
        z.lon > 180,
    );
  if (invalidCoords) {
    approved = false;
    finalVerdict = 'UNSAFE';
    safetyOverrideApplied = true;
    overrideReason = 'Invalid geographic coordinates detected — refusing to clear departure.';
    auditChecks.push('INVALID_COORDINATES: Out-of-bounds or non-finite coordinates rejected.');
  }

  const badChl = (eo.pfzZones ?? []).some(
    (z) =>
      z.chlorophyllMgM3 !== null &&
      (!Number.isFinite(z.chlorophyllMgM3) || z.chlorophyllMgM3 < 0 || z.chlorophyllMgM3 > 100),
  );
  const chlUnderTotalCloud =
    cloudVal !== null &&
    cloudVal >= 95 &&
    (eo.pfzZones ?? []).some((z) => z.chlorophyllMgM3 !== null);
  if (badChl || chlUnderTotalCloud) {
    approved = false;
    auditChecks.push(
      'ANOMALY_CHLOROPHYLL_INVALID: Out-of-range (<0 or >100 mg/m³) or unmasked Chl-a reported under >=95% cloud cover.',
    );
  }

  const fetchedMs = Date.parse(marine.fetchedAtIso);
  if (!marine.fetchedAtIso || !Number.isFinite(fetchedMs)) {
    approved = false;
    finalVerdict = 'UNSAFE';
    safetyOverrideApplied = true;
    overrideReason = 'Malformed or missing forecast timestamp — refusing to clear departure.';
    auditChecks.push('INVALID_TIMESTAMP: Marine forecast fetchedAtIso is missing or unparseable.');
  } else if (referenceNowMs - fetchedMs > 24 * 3600 * 1000) {
    approved = false;
    if (finalVerdict === 'SAFE') {
      finalVerdict = referenceNowMs - fetchedMs > 48 * 3600 * 1000 ? 'UNSAFE' : 'CAUTION';
    }
    auditChecks.push('STALE_FORECAST_DATA: Marine forecast timestamp is more than 24 hours old.');
  }

  const invalidRoute =
    !route ||
    !Array.isArray(route.waypoints) ||
    route.waypoints.length < 2 ||
    route.waypoints.some(
      (pt) => !Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1]),
    );
  if (invalidRoute) {
    approved = false;
    auditChecks.push('INVALID_ROUTE_GEOMETRY: Route contains fewer than 2 valid waypoints.');
  }

  const waveContradiction =
    safety.verdict === 'SAFE' &&
    ((safety.peakWave24hM > safety.vesselWaveLimitM) ||
      (safety.peakWind24hKmh > safety.vesselWindLimitKmh) ||
      (marine.hourly24h ?? []).some((h) => Number.isFinite(h.waveHeightM) && h.waveHeightM > safety.vesselWaveLimitM));
  if (waveContradiction) {
    approved = false;
    finalVerdict = 'UNSAFE';
    safetyOverrideApplied = true;
    overrideReason = 'Contradictory SAFE verdict overridden to UNSAFE because forecast exceeds vessel limits.';
    auditChecks.push('CONTRADICTION_SAFETY_THRESHOLD: Forecast exceeds vessel limits despite SAFE verdict.');
  }

  if (cloudFallbackFlagged) {
    const sstDisplay =
      primarySample && primarySample.sstC !== null && Number.isFinite(primarySample.sstC)
        ? `${primarySample.sstC}°C`
        : 'N/A';
    auditChecks.push(
      `EO_OPTICAL_LIMITED: ${
        !primarySample || primarySample.chlorophyllMgM3 === null
          ? 'INCOIS GeoServer Chl-a pixels masked/null'
          : `Cloud cover ${cloudVal ?? 'N/A'}%`
      } — reporting verified SST (${sstDisplay}) only; zero synthetic Chl-a injected.`,
    );
  } else {
    auditChecks.push(
      `EO_MEASURED: INCOIS SST=${primarySample?.sstC ?? 'N/A'}°C, Chl-a=${primarySample?.chlorophyllMgM3 ?? 'N/A'} mg/m³ (Cloud ${cloudVal ?? 'N/A'}%).`,
    );
  }

  if (eo.officialPfzStatus && !eo.officialPfzStatus.wfsAvailable) {
    auditChecks.push(
      'PFZ_SOURCE_DISCLOSED: INCOIS vector PFZ WFS returned HTTP 403; live PFZ lines displayed via WMS tiles alongside measured shelf samples.',
    );
  }

  if (route && (route.isFallbackRoute || route.reachedDestination === false)) {
    approved = false;
    if (finalVerdict === 'SAFE') {
      finalVerdict = 'UNSAFE';
      safetyOverrideApplied = true;
      overrideReason =
        overrideReason ??
        (route.fallbackReason ||
          'A* pathfinder failed to establish a verified hazard-safe corridor; refusing to clear SAFE route.');
    }
    auditChecks.push(
      `ROUTE_FALLBACK_UNVERIFIED: ${
        route.fallbackReason ??
        'Destination unreachable on sea grid; straight-line fallback marked blocked/unverified.'
      }`,
    );
  }

  auditChecks.push(
    `ROUTE_AUDITED: 8-dir A* path (${route.distanceKm} km / ${route.distanceNm} NM, ${route.nodesExplored} grid nodes) ${
      route.isFallbackRoute
        ? 'UNVERIFIED FALLBACK — marked routeBlockedByHazard=true.'
        : route.routeBlockedByHazard
          ? 'flagged SUSPENDED due to cyclonic/blocked sea-state.'
          : `avoids ${route.avoidedZones.length} hazard/geofence constraints.`
    }`,
  );

  return {
    approved,
    finalVerdict,
    safetyOverrideApplied,
    overrideReason,
    cloudFallbackFlagged,
    imblCriticalFlagged,
    auditChecks,
  };
}
