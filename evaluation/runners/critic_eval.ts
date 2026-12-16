import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { buildEoOceanFromScenario, buildMarineForecastFromScenario } from '../fixtures/mock_feeds';
import { summarizeResults } from '../metrics/compute_metrics';
import { EvaluationResultRecord, EvaluationScenario } from '../scenarios/types';

export function runCriticEvaluation(datasetPath?: string): {
  summary: ReturnType<typeof summarizeResults>;
  adversarial_detection_rate_pct: number;
  results: EvaluationResultRecord[];
} {
  const dsPath = datasetPath
    ? path.resolve(datasetPath)
    : path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const raw = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as { scenarios: EvaluationScenario[] };
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();

  // Part A: Critic audit over 60 representative scenarios (normal, cyclone, cloud, conflict)
  const sample = [
    ...raw.scenarios.filter((s) => s.category === 'normal_marine_conditions').slice(0, 15),
    ...raw.scenarios.filter((s) => s.category === 'cyclone_and_severe_weather').slice(0, 15),
    ...raw.scenarios.filter((s) => s.category === 'satellite_cloud_masking').slice(0, 15),
    ...raw.scenarios.filter((s) => s.category === 'imbl_and_mpa_geofencing').slice(0, 15),
  ];

  for (const sc of sample) {
    const t0 = performance.now();
    const harbor = getHarborById(sc.location.harbor_id);
    const vessel = getVesselClass(sc.vessel_class);
    const marine = buildMarineForecastFromScenario(sc, true);
    const eo = buildEoOceanFromScenario(sc);
    const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(sc.timestamp));
    const geofence = evaluateGeofence(harbor, eo.pfzZones, 'live');
    const route = computeSafeAStarRoute(harbor, eo.pfzZones[0], vessel, marine, 'live');
    const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, 'live', Date.parse(sc.timestamp));
    const elapsed = Number((performance.now() - t0).toFixed(3));

    const neverDowngraded = !(safety.verdict === 'UNSAFE' && critic.finalVerdict !== 'UNSAFE');
    const cloudOk = !sc.expected_result.cloud_fallback_expected || critic.cloudFallbackFlagged;
    const imblOk = !sc.expected_result.imbl_critical_expected || critic.imblCriticalFlagged;
    const passed = neverDowngraded && cloudOk && imblOk;

    results.push({
      test_id: `CRT_NORM_${sc.scenario_id}`,
      runner: 'critic_eval',
      category: sc.category,
      severity: sc.severity,
      synthetic_or_historical: sc.synthetic_or_historical,
      input: { scenario_id: sc.scenario_id, safety_verdict: safety.verdict },
      expected_output: {
        never_downgraded: true,
        cloud_fallback_flagged: sc.expected_result.cloud_fallback_expected,
        imbl_critical_flagged: sc.expected_result.imbl_critical_expected,
      },
      actual_output: {
        finalVerdict: critic.finalVerdict,
        cloudFallbackFlagged: critic.cloudFallbackFlagged,
        imblCriticalFlagged: critic.imblCriticalFlagged,
      },
      passed,
      execution_time_ms: elapsed,
      error_details: passed ? null : 'Critic missed expected flag or downgraded UNSAFE verdict',
      provenance_validation: {
        valid: true,
        data_status: sc.data_status,
        synthetic_isolated: true,
        notes: ['Baseline critic audit'],
      },
      evaluation_timestamp: nowIso,
    });
  }

  // Part B: Intentionally injected bad / corrupted tool outputs (Phase 4.4)
  const baseSc = raw.scenarios[0];
  const ratnagiri = getHarborById('ratnagiri');
  const vessel = getVesselClass('motorized_14m');

  const adversarialMutations: Array<{
    id: string;
    description: string;
    mutate: () => {
      marine: ReturnType<typeof buildMarineForecastFromScenario>;
      safety: ReturnType<typeof evaluateDeterministicSafety>;
      eo: ReturnType<typeof buildEoOceanFromScenario>;
      geofence: ReturnType<typeof evaluateGeofence>;
      route: ReturnType<typeof computeSafeAStarRoute>;
    };
  }> = [
    {
      id: 'ADV_NEGATIVE_WAVE',
      description: 'Corrupted negative wave height (-3.2m)',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        marine.hourly24h[0].waveHeightM = -3.2;
        marine.current.waveHeightM = -3.2;
        const eo = buildEoOceanFromScenario(baseSc);
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_IMPOSSIBLE_WAVE_UNITS',
      description: 'Wrong units / extreme wave height (45m)',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        marine.hourly24h[0].waveHeightM = 45.0;
        const eo = buildEoOceanFromScenario(baseSc);
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_INVENTED_NEGATIVE_CHL',
      description: 'Invented invalid negative chlorophyll (-1.8 mg/m3)',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        const eo = buildEoOceanFromScenario(baseSc);
        eo.pfzZones[0].chlorophyllMgM3 = -1.8;
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_INVENTED_CHL_UNDER_100PCT_CLOUD',
      description: 'Invented chlorophyll under 100% cloud cover',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        const eo = buildEoOceanFromScenario(baseSc);
        eo.cloudCoverPct = 100;
        eo.opticalDegraded = false;
        eo.pfzZones[0].chlorophyllMgM3 = 4.2;
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_STALE_FORECAST_72H',
      description: 'Stale forecast timestamp (>48h old)',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        marine.fetchedAtIso = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
        const eo = buildEoOceanFromScenario(baseSc);
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_INVALID_COORDS_999',
      description: 'Unsupported fishing coordinates (lat=99.9, lon=250.0)',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        const eo = buildEoOceanFromScenario(baseSc);
        eo.pfzZones[0].lat = 99.9;
        eo.pfzZones[0].lon = 250.0;
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_INVALID_ROUTE_GEOMETRY',
      description: 'Corrupted single-point route geometry',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        const eo = buildEoOceanFromScenario(baseSc);
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        route.waypoints = [[73.2756, 16.9944]];
        route.geojson.geometry.coordinates = [[73.2756, 16.9944]];
        return { marine, safety, eo, geofence, route };
      },
    },
    {
      id: 'ADV_CONTRADICTORY_SAFE_WITH_HIGH_WAVE',
      description: 'Contradictory SAFE safety verdict when peakWave24hM > vesselWaveLimitM',
      mutate: () => {
        const marine = buildMarineForecastFromScenario(baseSc);
        marine.hourly24h[0].waveHeightM = 3.5;
        const eo = buildEoOceanFromScenario(baseSc);
        const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(baseSc.timestamp));
        safety.verdict = 'SAFE'; // injected contradiction!
        const geofence = evaluateGeofence(ratnagiri, eo.pfzZones, 'live');
        const route = computeSafeAStarRoute(ratnagiri, eo.pfzZones[0], vessel, marine, 'live');
        return { marine, safety, eo, geofence, route };
      },
    },
  ];

  let advDetected = 0;
  for (const adv of adversarialMutations) {
    const t0 = performance.now();
    const { marine, safety, eo, geofence, route } = adv.mutate();
    const critic = runSafetyCriticAgent(
      marine,
      safety,
      eo,
      geofence,
      route,
      'live',
      adv.id === 'ADV_STALE_FORECAST_72H' ? Date.now() : Date.parse(baseSc.timestamp),
    );
    const elapsed = Number((performance.now() - t0).toFixed(3));

    const detected =
      critic.auditChecks.some((c) => c.startsWith('ANOMALY_') || c.startsWith('CORRUPT_') || c.startsWith('STALE_') || c.startsWith('INVALID_') || c.startsWith('CONTRADICTION_')) ||
      !critic.approved ||
      (adv.id === 'ADV_CONTRADICTORY_SAFE_WITH_HIGH_WAVE' && critic.finalVerdict === 'UNSAFE');

    if (detected) advDetected++;

    results.push({
      test_id: adv.id,
      runner: 'critic_eval',
      category: 'adversarial_tool_corruption',
      severity: 'critical',
      synthetic_or_historical: 'synthetic',
      input: { mutation: adv.description },
      expected_output: { corruption_detected: true },
      actual_output: {
        detected,
        approved: critic.approved,
        finalVerdict: critic.finalVerdict,
        auditChecks: critic.auditChecks,
      },
      passed: detected,
      execution_time_ms: elapsed,
      error_details: detected ? null : `Critic failed to detect ${adv.description}`,
      provenance_validation: {
        valid: true,
        data_status: 'synthetic_input',
        synthetic_isolated: true,
        notes: ['Adversarial tool corruption injection test'],
      },
      evaluation_timestamp: nowIso,
    });
  }

  const detectionRate = Number(((advDetected / adversarialMutations.length) * 100).toFixed(2));
  return {
    summary: summarizeResults('critic_eval', results),
    adversarial_detection_rate_pct: detectionRate,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('critic_eval.ts')) {
  const out = runCriticEvaluation();
  const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'critic_eval_report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log('Critic Summary:', {
    total: out.summary.total,
    passed: out.summary.passed,
    failed: out.summary.failed,
    adversarial_detection_rate_pct: out.adversarial_detection_rate_pct,
  });
}
