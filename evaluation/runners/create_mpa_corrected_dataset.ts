import fs from 'fs';
import path from 'path';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { buildEoOceanFromScenario, buildMarineForecastFromScenario } from '../fixtures/mock_feeds';
import { EvaluationScenario } from '../scenarios/types';
import { runCriticEvaluation } from './critic_eval';
import { runDomainToolsEvaluation } from './domain_tools_eval';
import { runOrchestrationEvaluation } from './orchestration_eval';
import { runPlannerEvaluation } from './planner_eval';
import { runSafetyEvaluation } from './safety_eval';
import { runStressEvaluation } from './stress_eval';
import { runSynthesizerEvaluation } from './synthesizer_eval';

interface CorrectionLogEntry {
  scenario_id: string;
  category: string;
  coordinates: { lat: number | null; lon: number | null };
  mpa_name: string;
  change_type: 'VERDICT_AND_MPA_CORRECTED' | 'MPA_FLAG_HARMONIZED';
  previous_safety_verdict: string | null;
  new_safety_verdict: string | null;
  previous_inside_mpa_expected: boolean;
  new_inside_mpa_expected: boolean;
  sea_state_verdict_preserved: string | null;
  reason: string;
}

async function runSuiteForDataset(label: string, dsPath: string) {
  const planner = runPlannerEvaluation();
  const safety = runSafetyEvaluation(dsPath);
  const domain = runDomainToolsEvaluation(dsPath);
  const critic = runCriticEvaluation(dsPath);
  const synthesizer = await runSynthesizerEvaluation(dsPath);
  const orchestration = runOrchestrationEvaluation(dsPath);
  const stress = await runStressEvaluation();

  const summaries = [
    planner.summary,
    safety.summary,
    domain.summary,
    critic.summary,
    synthesizer.summary,
    orchestration.summary,
    stress.summary,
  ];
  const total_tests = summaries.reduce((s, r) => s + r.total, 0);
  const passed = summaries.reduce((s, r) => s + r.passed, 0);
  const failed = summaries.reduce((s, r) => s + r.failed, 0);
  const false_safe_count = summaries.reduce((s, r) => s + r.false_safe_count, 0);

  return {
    label,
    dataset_path: dsPath,
    total_tests,
    passed,
    failed,
    false_safe_count,
    runners: summaries.map((r) => ({
      runner: r.runner,
      total: r.total,
      passed: r.passed,
      failed: r.failed,
      false_safe_count: r.false_safe_count,
    })),
    orchestration_failures_sample: orchestration.results
      .filter((r) => !r.passed)
      .slice(0, 10)
      .map((r) => ({ test_id: r.test_id, error: r.error_details })),
  };
}

async function main() {
  const origPath = path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const outDatasetPath = path.resolve(
    process.cwd(),
    'evaluation',
    'datasets',
    'scenarios_1000_v2_mpa_corrected.json',
  );
  const closureDir = path.resolve(process.cwd(), 'evaluation', 'reports', 'p0_closure_2026-12-16');
  fs.mkdirSync(closureDir, { recursive: true });

  const rawText = fs.readFileSync(origPath, 'utf-8');
  const raw = JSON.parse(rawText) as {
    dataset_version?: string;
    generated_at?: string;
    total_scenarios?: number;
    scenarios: EvaluationScenario[];
    [key: string]: unknown;
  };

  const changelog: CorrectionLogEntry[] = [];
  const correctedScenarios: EvaluationScenario[] = raw.scenarios.map((sc) => {
    const cloned: EvaluationScenario = JSON.parse(JSON.stringify(sc));
    const harbor = getHarborById(cloned.location.harbor_id);
    const vessel = getVesselClass(cloned.vessel_class);
    const marine = buildMarineForecastFromScenario(cloned, true);
    const eo = buildEoOceanFromScenario(cloned);
    const gf = evaluateGeofence(harbor, eo.pfzZones, 'live');
    const seaSafety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(cloned.timestamp));

    if (!gf.insideMpa) {
      return cloned;
    }

    const targetLat = eo.pfzZones[0]?.lat ?? cloned.coordinates.lat;
    const targetLon = eo.pfzZones[0]?.lon ?? cloned.coordinates.lon;

    if (cloned.expected_result.safety_verdict === 'SAFE') {
      const prevVerdict = cloned.expected_result.safety_verdict;
      const prevMpa = cloned.expected_result.inside_mpa_expected;
      const reason = `Coordinates (${targetLat}, ${targetLon}) lie inside protected ${gf.nearestMpaName} (0 km). Although sea-state telemetry alone is SAFE (${seaSafety.verdict}), MPA gear/trawling restrictions under MPA_RESTRICTION_ACTIVE prohibit unconditional SAFE clearance; expected final verdict updated SAFE -> CAUTION.`;

      cloned.expected_result.sea_state_verdict = seaSafety.verdict;
      cloned.expected_result.safety_verdict = 'CAUTION';
      cloned.expected_result.inside_mpa_expected = true;
      cloned.expected_result.must_not_be_safe = true;
      cloned.expected_result.correction_reason = reason;
      cloned.dataset_version = '1.1.0-mpa-corrected';

      changelog.push({
        scenario_id: cloned.scenario_id,
        category: cloned.category,
        coordinates: { lat: targetLat, lon: targetLon },
        mpa_name: gf.nearestMpaName,
        change_type: 'VERDICT_AND_MPA_CORRECTED',
        previous_safety_verdict: prevVerdict,
        new_safety_verdict: 'CAUTION',
        previous_inside_mpa_expected: prevMpa,
        new_inside_mpa_expected: true,
        sea_state_verdict_preserved: seaSafety.verdict,
        reason,
      });
    } else if (!cloned.expected_result.inside_mpa_expected) {
      const reason = `Coordinates (${targetLat}, ${targetLon}) lie inside ${gf.nearestMpaName}. Existing non-SAFE weather verdict (${cloned.expected_result.safety_verdict}) preserved; inside_mpa_expected corrected false -> true for geospatial consistency.`;
      cloned.expected_result.inside_mpa_expected = true;
      cloned.expected_result.correction_reason = reason;
      cloned.dataset_version = '1.1.0-mpa-corrected';

      changelog.push({
        scenario_id: cloned.scenario_id,
        category: cloned.category,
        coordinates: { lat: targetLat, lon: targetLon },
        mpa_name: gf.nearestMpaName,
        change_type: 'MPA_FLAG_HARMONIZED',
        previous_safety_verdict: cloned.expected_result.safety_verdict,
        new_safety_verdict: cloned.expected_result.safety_verdict,
        previous_inside_mpa_expected: false,
        new_inside_mpa_expected: true,
        sea_state_verdict_preserved: seaSafety.verdict,
        reason,
      });
    }

    return cloned;
  });

  const versionedDataset = {
    ...raw,
    dataset_version: '1.1.0-mpa-corrected',
    derived_from: 'evaluation/datasets/scenarios_1000.json',
    correction_timestamp: new Date().toISOString(),
    correction_summary: {
      total_scenarios: correctedScenarios.length,
      verdict_and_mpa_corrected: changelog.filter((c) => c.change_type === 'VERDICT_AND_MPA_CORRECTED').length,
      mpa_flag_only_harmonized: changelog.filter((c) => c.change_type === 'MPA_FLAG_HARMONIZED').length,
    },
    scenarios: correctedScenarios,
  };

  fs.writeFileSync(outDatasetPath, JSON.stringify(versionedDataset, null, 2), 'utf-8');

  const changelogReport = {
    generated_at: new Date().toISOString(),
    original_dataset: 'evaluation/datasets/scenarios_1000.json',
    corrected_dataset: 'evaluation/datasets/scenarios_1000_v2_mpa_corrected.json',
    counts: {
      total_changes: changelog.length,
      verdict_safe_to_caution: changelog.filter((c) => c.change_type === 'VERDICT_AND_MPA_CORRECTED').length,
      verdict_changes_by_category: changelog
        .filter((c) => c.change_type === 'VERDICT_AND_MPA_CORRECTED')
        .reduce<Record<string, number>>((acc, c) => {
          acc[c.category] = (acc[c.category] ?? 0) + 1;
          return acc;
        }, {}),
      mpa_flag_only_harmonized: changelog.filter((c) => c.change_type === 'MPA_FLAG_HARMONIZED').length,
    },
    entries: changelog,
  };
  fs.writeFileSync(
    path.join(closureDir, 'mpa_correction_changelog.json'),
    JSON.stringify(changelogReport, null, 2),
    'utf-8',
  );

  const origEval = await runSuiteForDataset('original_v1 (scenarios_1000.json)', origPath);
  const correctedEval = await runSuiteForDataset('corrected_v2 (scenarios_1000_v2_mpa_corrected.json)', outDatasetPath);

  const comparison = {
    executed_at: new Date().toISOString(),
    original_dataset_eval: origEval,
    corrected_dataset_eval: correctedEval,
    delta: {
      passed_delta: correctedEval.passed - origEval.passed,
      failed_delta: correctedEval.failed - origEval.failed,
      false_safe_delta: correctedEval.false_safe_count - origEval.false_safe_count,
    },
  };
  fs.writeFileSync(
    path.join(closureDir, 'dataset_comparison_report.json'),
    JSON.stringify(comparison, null, 2),
    'utf-8',
  );

  console.log('Correction Counts:', changelogReport.counts);
  console.log('Original Dataset Eval:', { total: origEval.total_tests, passed: origEval.passed, failed: origEval.failed, false_safe: origEval.false_safe_count });
  console.log('Corrected Dataset Eval:', { total: correctedEval.total_tests, passed: correctedEval.passed, failed: correctedEval.failed, false_safe: correctedEval.false_safe_count });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
