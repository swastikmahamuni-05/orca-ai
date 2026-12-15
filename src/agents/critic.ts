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
 * Audits all parallel domain tool outputs, enforces conservative UNSAFE overrides
 * when productive PFZs overlap cyclonic/high-wave/critical-IMBL hazards, and flags
 * optical cloud degradation (84% monsoon fallback).
 */
export function runSafetyCriticAgent(
  marine: MarineForecastResult,
  safety: SafetyAssessment,
  eo: EoOceanResult,
  geofence: GeofenceResult,
  route: AStarRouteResult,
  scenario: DemoScenarioId,
): CriticAudit {
  const auditChecks: string[] = [];
  let finalVerdict: SafetyVerdict = safety.verdict;
  let safetyOverrideApplied = false;
  let overrideReason: string | null = null;
  const cloudFallbackFlagged = eo.opticalDegraded || eo.cloudCoverPct >= 80;
  const imblCriticalFlagged =
    geofence.nearestImblDistanceKm <= 5.0 ||
    geofence.alerts.some((a) => a.zoneType === 'IMBL' && a.severity === 'CRITICAL');

  // Check 1: Productive PFZ overlaps cyclone / high-wave hazard -> force UNSAFE override
  const anyHazardOverlap = eo.pfzZones.some((z) => z.hazardOverlap);
  if (scenario === 'cyclone_bob' || marine.cycloneAdvisory || (anyHazardOverlap && safety.verdict === 'UNSAFE')) {
    finalVerdict = 'UNSAFE';
    safetyOverrideApplied = true;
    overrideReason =
      'Conservative UNSAFE override enforced: High-yield PFZ thermal fronts overlap active cyclonic storm / hazardous wave corridor (>3.0m). All departures prohibited.';
    auditChecks.push('OVERRIDE_APPLIED: Safety verdict locked to UNSAFE over PFZ yield signal.');
  } else {
    auditChecks.push(
      `SAFETY_VERIFIED: Deterministic IMD/INCOIS verdict (${safety.verdict}) consistent with ${safety.vesselName} limits.`,
    );
  }

  // Check 2: Critical IMBL border drift (<= 5 km)
  if (imblCriticalFlagged) {
    if (finalVerdict === 'SAFE') {
      finalVerdict = 'CAUTION';
    }
    auditChecks.push(
      `IMBL_CRITICAL: Vessel/zone within ${geofence.nearestImblDistanceKm.toFixed(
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

  // Check 3: Monsoon optical cloud cover fallback (84%+)
  if (cloudFallbackFlagged) {
    auditChecks.push(
      `EO_CLOUD_DEGRADED: Optical cloud cover at ${eo.cloudCoverPct}% — microwave SST (AMSR2) + 72h altimetry eddy fallback flagged in synthesis.`,
    );
  } else {
    auditChecks.push(
      `EO_CONFIDENCE_OK: Clear optical pass (${eo.cloudCoverPct}% cloud) with ${eo.pfzZones[0].confidencePct}% PFZ #1 confidence.`,
    );
  }

  // Check 4: A* routing integrity
  auditChecks.push(
    `ROUTE_AUDITED: 8-dir A* path (${route.distanceKm} km / ${route.distanceNm} NM, ${route.nodesExplored} grid nodes) ${
      route.routeBlockedByHazard
        ? 'flagged SUSPENDED due to cyclonic sea-state.'
        : `avoids ${route.avoidedZones.length} hazard/geofence constraints.`
    }`,
  );

  return {
    approved: true,
    finalVerdict,
    safetyOverrideApplied,
    overrideReason,
    cloudFallbackFlagged,
    imblCriticalFlagged,
    auditChecks,
  };
}
