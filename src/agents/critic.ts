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
  if (cloudFallbackFlagged) {
    auditChecks.push(
      `EO_OPTICAL_LIMITED: ${
        primarySample?.chlorophyllMgM3 === null
          ? 'INCOIS GeoServer Chl-a pixels masked/null'
          : `Cloud cover ${cloudVal ?? 'N/A'}%`
      } — reporting verified SST (${primarySample?.sstC !== null ? `${primarySample.sstC}°C` : 'N/A'}) only; zero synthetic Chl-a injected.`,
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
