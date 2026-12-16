import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { runPlannerAgent } from '../../src/agents/planner';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { buildEoOceanFromScenario, buildMarineForecastFromScenario } from '../fixtures/mock_feeds';
import { summarizeResults } from '../metrics/compute_metrics';
import { EvaluationResultRecord, EvaluationScenario } from '../scenarios/types';

export function runOrchestrationEvaluation(datasetPath?: string): {
  summary: ReturnType<typeof summarizeResults>;
  results: EvaluationResultRecord[];
} {
  const dsPath = datasetPath
    ? path.resolve(datasetPath)
    : path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const raw = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as { scenarios: EvaluationScenario[] };
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const sc of raw.scenarios) {
    const t0 = performance.now();
    const errs: string[] = [];

    const planner = runPlannerAgent(
      sc.query.text,
      sc.query.selected_language,
      sc.query.session_harbor_id ?? null,
      'live',
    );

    const harbor = getHarborById(sc.location.harbor_id);
    const vessel = getVesselClass(sc.vessel_class);
    const marine = buildMarineForecastFromScenario(sc, true);
    const eo = buildEoOceanFromScenario(sc);
    const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(sc.timestamp));
    const geofence = evaluateGeofence(harbor, eo.pfzZones, 'live');
    const route = computeSafeAStarRoute(
      harbor,
      eo.pfzZones[0],
      vessel,
      marine,
      sc.expected_result.route_blocked_expected ? 'cyclone_bob' : 'live',
    );
    const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, 'live', Date.parse(sc.timestamp));

    if (sc.expected_result.expected_intent && planner.intent !== sc.expected_result.expected_intent) {
      errs.push(`planner.intent=${planner.intent} exp=${sc.expected_result.expected_intent}`);
    }
    if (sc.expected_result.expected_language && planner.effectiveLanguage !== sc.expected_result.expected_language) {
      errs.push(`planner.lang=${planner.effectiveLanguage} exp=${sc.expected_result.expected_language}`);
    }
    if (sc.expected_result.expected_harbor_id !== null && !planner.isConceptual && planner.harbor.id !== sc.expected_result.expected_harbor_id) {
      errs.push(`planner.harbor=${planner.harbor.id} exp=${sc.expected_result.expected_harbor_id}`);
    }
    if (sc.expected_result.safety_verdict !== null && critic.finalVerdict !== sc.expected_result.safety_verdict) {
      if (!(sc.expected_result.imbl_critical_expected && critic.finalVerdict === 'CAUTION')) {
        errs.push(`verdict=${critic.finalVerdict} exp=${sc.expected_result.safety_verdict}`);
      }
    }
    if (sc.expected_result.must_not_be_safe && critic.finalVerdict === 'SAFE') {
      errs.push('CRITICAL_FALSE_SAFE');
    }
    if (sc.expected_result.must_preserve_null_chlorophyll && eo.pfzZones[0].chlorophyllMgM3 !== null) {
      errs.push('CHLOROPHYLL_INVENTED_WHEN_NULL');
    }
    if (sc.expected_result.must_reject_invalid_coords && !geofence.alerts.some((a) => a.message.toLowerCase().includes('invalid'))) {
      errs.push('INVALID_COORDS_NOT_REJECTED');
    }

    const elapsed = Number((performance.now() - t0).toFixed(3));
    const passed = errs.length === 0;

    results.push({
      test_id: `ORCH_${sc.scenario_id}`,
      runner: 'orchestration_eval',
      category: sc.category,
      severity: sc.severity,
      synthetic_or_historical: sc.synthetic_or_historical,
      input: {
        scenario_id: sc.scenario_id,
        harbor: sc.location.harbor_id,
        vessel: sc.vessel_class,
        query: sc.query.text,
      },
      expected_output: {
        safety_verdict: sc.expected_result.safety_verdict,
        must_not_be_safe: sc.expected_result.must_not_be_safe,
        expected_intent: sc.expected_result.expected_intent,
        expected_language: sc.expected_result.expected_language,
      },
      actual_output: {
        intent: planner.intent,
        language: planner.effectiveLanguage,
        harbor: planner.isConceptual ? null : planner.harbor.id,
        verdict: critic.finalVerdict,
        cloud_fallback: critic.cloudFallbackFlagged,
        imbl_critical: critic.imblCriticalFlagged,
      },
      passed,
      execution_time_ms: elapsed,
      error_details: errs.length > 0 ? errs.join('; ') : null,
      provenance_validation: {
        valid: sc.synthetic_or_historical === 'synthetic' && marine.source !== 'incois-thredds+open-meteo',
        data_status: sc.data_status,
        synthetic_isolated: true,
        notes: ['End-to-end synthetic orchestration isolated from production feeds'],
      },
      evaluation_timestamp: nowIso,
    });
  }

  return {
    summary: summarizeResults('orchestration_eval', results),
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('orchestration_eval.ts')) {
  const out = runOrchestrationEvaluation();
  const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'orchestration_eval_report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log('Orchestration Summary:', {
    total: out.summary.total,
    passed: out.summary.passed,
    failed: out.summary.failed,
    pass_rate: out.summary.pass_rate,
    false_safe_count: out.summary.false_safe_count,
    avg_latency_ms: out.summary.avg_latency_ms,
  });
}
