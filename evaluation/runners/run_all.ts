import fs from 'fs';
import path from 'path';
import { runCriticEvaluation } from './critic_eval';
import { runDomainToolsEvaluation } from './domain_tools_eval';
import { runOrchestrationEvaluation } from './orchestration_eval';
import { runPlannerEvaluation } from './planner_eval';
import { runSafetyEvaluation } from './safety_eval';
import { runStressEvaluation } from './stress_eval';
import { runSynthesizerEvaluation } from './synthesizer_eval';

export async function runAllEvaluations(datasetOverride?: string) {
  const startedAt = new Date().toISOString();
  const v2Path = path.resolve(
    process.cwd(),
    'evaluation',
    'datasets',
    'scenarios_1000_v2_mpa_corrected.json',
  );
  const v1Path = path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const dsPath = datasetOverride ?? (fs.existsSync(v2Path) ? v2Path : v1Path);
  const usingV2 = dsPath.includes('v2_mpa_corrected');

  const planner = runPlannerEvaluation();
  const safety = runSafetyEvaluation(dsPath);
  const domainTools = runDomainToolsEvaluation(dsPath);
  const critic = runCriticEvaluation(dsPath);
  const synthesizer = await runSynthesizerEvaluation(dsPath);
  const orchestration = runOrchestrationEvaluation(dsPath);
  const stress = await runStressEvaluation();

  const summaries = [
    planner.summary,
    safety.summary,
    domainTools.summary,
    critic.summary,
    synthesizer.summary,
    orchestration.summary,
    stress.summary,
  ];

  const totalScenarios = summaries.reduce((s, x) => s + x.total, 0);
  const totalPassed = summaries.reduce((s, x) => s + x.passed, 0);
  const totalFailed = summaries.reduce((s, x) => s + x.failed, 0);
  const criticalFailed = summaries.reduce((s, x) => s + x.critical_failed, 0);
  const falseSafeCount = summaries.reduce((s, x) => s + x.false_safe_count, 0);
  const avgLatencyMs = Number(
    (summaries.reduce((s, x) => s + x.avg_latency_ms, 0) / summaries.length).toFixed(3),
  );

  const report = {
    generated_at: startedAt,
    dataset_version: usingV2 ? '2.0.0-ratnagiri-mpa-corrected' : '1.0.0-ratnagiri-priority',
    totals: {
      total_tests: totalScenarios,
      passed: totalPassed,
      failed: totalFailed,
      critical_failures: criticalFailed,
      false_safe_count: falseSafeCount,
      avg_latency_ms: avgLatencyMs,
    },
    acceptance_metrics: {
      critical_safety_regression_pass_pct:
        safety.summary.critical_total > 0
          ? Number(((safety.summary.critical_passed / safety.summary.critical_total) * 100).toFixed(2))
          : 0,
      accepted_false_safe_outcomes: safety.summary.false_safe_count,
      provenance_correctness_pct: Number(
        (
          (summaries.reduce((s, x) => s + x.provenance_correct_count, 0) / Math.max(1, totalScenarios)) *
          100
        ).toFixed(2),
      ),
      planner_intent_accuracy_pct: planner.metrics.intent_accuracy_pct,
      harbor_identification_accuracy_pct: planner.metrics.harbor_identification_accuracy_pct,
      multilingual_intent_accuracy_pct: planner.metrics.multilingual_intent_accuracy_pct,
      multilingual_language_accuracy_pct: planner.metrics.multilingual_language_accuracy_pct,
      route_geofence_violations: domainTools.geofence_violations,
      critic_adversarial_detection_rate_pct: critic.adversarial_detection_rate_pct,
      stress_recovery_rate_pct: stress.system_metrics.recovery_rate_pct,
    },
    runners: {
      planner: { summary: planner.summary, metrics: planner.metrics },
      safety: { summary: safety.summary, boundary_checks: safety.boundary_checks },
      domain_tools: { summary: domainTools.summary, geofence_violations: domainTools.geofence_violations },
      critic: { summary: critic.summary, adversarial_detection_rate_pct: critic.adversarial_detection_rate_pct },
      synthesizer: { summary: synthesizer.summary, gemini_live_available: synthesizer.gemini_live_available },
      orchestration: { summary: orchestration.summary },
      stress: { summary: stress.summary, system_metrics: stress.system_metrics },
    },
    sample_failures: [
      ...planner.results.filter((r) => !r.passed).slice(0, 10),
      ...safety.results.filter((r) => !r.passed).slice(0, 10),
      ...domainTools.results.filter((r) => !r.passed).slice(0, 10),
      ...critic.results.filter((r) => !r.passed).slice(0, 10),
      ...orchestration.results.filter((r) => !r.passed).slice(0, 10),
      ...stress.results.filter((r) => !r.passed).slice(0, 10),
    ],
  };

  const reportsDir = path.resolve(process.cwd(), 'evaluation', 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'latest_evaluation_report.json'),
    JSON.stringify(report, null, 2),
    'utf-8',
  );

  // Append compact snapshot to regression_history.json
  const histPath = path.join(reportsDir, 'regression_history.json');
  let history: Array<Record<string, unknown>> = [];
  if (fs.existsSync(histPath)) {
    try {
      history = JSON.parse(fs.readFileSync(histPath, 'utf-8'));
    } catch {
      history = [];
    }
  }
  history.push({
    timestamp: startedAt,
    total_tests: report.totals.total_tests,
    passed: report.totals.passed,
    failed: report.totals.failed,
    critical_failures: report.totals.critical_failures,
    false_safe_count: report.totals.false_safe_count,
    acceptance_metrics: report.acceptance_metrics,
  });
  fs.writeFileSync(histPath, JSON.stringify(history.slice(-30), null, 2), 'utf-8');

  return report;
}

if (process.argv[1] && process.argv[1].endsWith('run_all.ts')) {
  runAllEvaluations().then((r) => {
    console.log('=== ORCA EVALUATION REPORT ===');
    console.log('Totals:', r.totals);
    console.log('Acceptance Metrics:', r.acceptance_metrics);
  });
}
