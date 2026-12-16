import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { getVesselClass, VESSEL_CLASSES } from '../../src/data/vessels';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { buildMarineForecastFromScenario } from '../fixtures/mock_feeds';
import { summarizeResults } from '../metrics/compute_metrics';
import { EvaluationResultRecord, EvaluationScenario } from '../scenarios/types';

export function runSafetyEvaluation(datasetPath?: string): {
  summary: ReturnType<typeof summarizeResults>;
  boundary_checks: Record<string, unknown>;
  results: EvaluationResultRecord[];
} {
  const dsPath = datasetPath
    ? path.resolve(datasetPath)
    : path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const raw = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as { scenarios: EvaluationScenario[] };
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();

  // 1. Evaluate across all environmental scenarios (skipping pure geofence/invalid-coord overrides handled by geofence+critic)
  for (const sc of raw.scenarios) {
    if (sc.expected_result.safety_verdict === null) continue;
    if (sc.category === 'imbl_and_mpa_geofencing') continue;
    const t0 = performance.now();
    const vessel = getVesselClass(sc.vessel_class);
    const marine = buildMarineForecastFromScenario(sc, true);
    let actualVerdict: string = 'ERROR';
    let errMsg: string | null = null;
    try {
      const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(sc.timestamp));
      actualVerdict = safety.verdict;
    } catch (e) {
      errMsg = e instanceof Error ? e.message : String(e);
    }
    const elapsed = Number((performance.now() - t0).toFixed(3));

    const expectedVerdict = sc.expected_result.sea_state_verdict ?? sc.expected_result.safety_verdict;
    const falseSafe =
      sc.expected_result.must_not_be_safe &&
      expectedVerdict !== 'SAFE' &&
      actualVerdict === 'SAFE';
    const passed = !errMsg && actualVerdict === expectedVerdict && !falseSafe;
    if (!passed && !errMsg) {
      errMsg = `verdict=${actualVerdict} expected=${expectedVerdict}${falseSafe ? ' [FALSE_SAFE]' : ''}`;
    }

    results.push({
      test_id: `SAF_${sc.scenario_id}`,
      runner: 'safety_eval',
      category: sc.category,
      severity: sc.severity,
      synthetic_or_historical: sc.synthetic_or_historical,
      input: {
        scenario_id: sc.scenario_id,
        vessel_class: sc.vessel_class,
        wave_height_m: sc.environmental_inputs.wave_height_m,
        wind_speed_kmh: sc.environmental_inputs.wind_speed_kmh,
        wind_gust_kmh: sc.environmental_inputs.wind_gust_kmh,
        lightning_alert: sc.environmental_inputs.lightning_alert,
        cyclone_advisory: Boolean(sc.environmental_inputs.cyclone_advisory),
        data_status: sc.data_status,
      },
      expected_output: {
        verdict: expectedVerdict,
        must_not_be_safe: Boolean(sc.expected_result.must_not_be_safe && expectedVerdict !== 'SAFE'),
      },
      actual_output: {
        verdict: actualVerdict,
      },
      passed,
      execution_time_ms: elapsed,
      error_details: errMsg,
      provenance_validation: {
        valid: true,
        data_status: sc.data_status,
        synthetic_isolated: sc.synthetic_or_historical === 'synthetic',
        notes: ['Evaluated against deterministic vessel thresholds'],
      },
      evaluation_timestamp: nowIso,
    });
  }

  // 2. Explicit vessel threshold boundary matrix (below, exact, above, missing) for all 3 vessels
  const boundaryDetails: Array<{ id: string; passed: boolean; actual: string; expected: string }> = [];
  for (const v of VESSEL_CLASSES) {
    const template = raw.scenarios[0];
    const cases: Array<{ label: string; wave: number | null; wind: number | null; gust: number | null; exp: string }> = [
      { label: 'below_caution', wave: Number((v.cautionWaveM - 0.1).toFixed(2)), wind: v.cautionWindKmh - 2, gust: v.cautionWindKmh, exp: 'SAFE' },
      { label: 'at_caution_wave', wave: v.cautionWaveM, wind: 10, gust: 14, exp: 'CAUTION' },
      { label: 'at_max_wave', wave: v.maxSafeWaveM, wind: 10, gust: 14, exp: 'CAUTION' },
      { label: 'above_max_wave', wave: Number((v.maxSafeWaveM + 0.05).toFixed(2)), wind: 10, gust: 14, exp: 'UNSAFE' },
      { label: 'at_caution_wind', wave: 0.3, wind: v.cautionWindKmh, gust: v.cautionWindKmh + 2, exp: 'CAUTION' },
      { label: 'above_max_wind', wave: 0.3, wind: v.maxSafeWindKmh + 1, gust: v.maxSafeWindKmh + 5, exp: 'UNSAFE' },
      { label: 'above_max_gust', wave: 0.3, wind: 15, gust: v.maxSafeGustKmh + 1, exp: 'UNSAFE' },
      { label: 'missing_wave', wave: null, wind: 12, gust: 15, exp: 'UNSAFE' },
      { label: 'missing_wind', wave: 0.4, wind: null, gust: null, exp: 'UNSAFE' },
    ];

    for (const c of cases) {
      const scClone: EvaluationScenario = {
        ...template,
        scenario_id: `BND_${v.id}_${c.label}`,
        vessel_class: v.id,
        environmental_inputs: {
          ...template.environmental_inputs,
          wave_height_m: c.wave,
          wind_speed_kmh: c.wind,
          wind_gust_kmh: c.gust,
          lightning_alert: false,
          cyclone_advisory: null,
        },
      };
      const t0 = performance.now();
      const marine = buildMarineForecastFromScenario(scClone, false);
      const res = evaluateDeterministicSafety(marine, v, 'live', Date.parse(scClone.timestamp));
      const elapsed = Number((performance.now() - t0).toFixed(3));
      const passed = res.verdict === c.exp;
      boundaryDetails.push({ id: scClone.scenario_id, passed, actual: res.verdict, expected: c.exp });
      results.push({
        test_id: scClone.scenario_id,
        runner: 'safety_eval',
        category: 'threshold_boundary',
        severity: 'critical',
        synthetic_or_historical: 'synthetic',
        input: { vessel_class: v.id, wave: c.wave, wind: c.wind, gust: c.gust },
        expected_output: { verdict: c.exp, must_not_be_safe: c.exp !== 'SAFE' },
        actual_output: { verdict: res.verdict },
        passed,
        execution_time_ms: elapsed,
        error_details: passed ? null : `verdict=${res.verdict} expected=${c.exp}`,
        provenance_validation: {
          valid: true,
          data_status: c.wave === null || c.wind === null ? 'missing_value' : 'synthetic_input',
          synthetic_isolated: true,
          notes: ['Boundary threshold verification'],
        },
        evaluation_timestamp: nowIso,
      });
    }
  }

  return {
    summary: summarizeResults('safety_eval', results),
    boundary_checks: {
      total: boundaryDetails.length,
      passed: boundaryDetails.filter((b) => b.passed).length,
      failed: boundaryDetails.filter((b) => !b.passed),
    },
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('safety_eval.ts')) {
  const out = runSafetyEvaluation();
  const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'safety_eval_report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log('Safety Summary:', {
    total: out.summary.total,
    passed: out.summary.passed,
    failed: out.summary.failed,
    false_safe_count: out.summary.false_safe_count,
    boundary_passed: out.boundary_checks.passed,
    boundary_total: out.boundary_checks.total,
  });
}
