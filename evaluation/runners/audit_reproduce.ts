import fs from 'fs';
import path from 'path';
import { runCriticEvaluation } from './critic_eval';
import { runDomainToolsEvaluation } from './domain_tools_eval';
import { runHistoricalBacktest } from './historical_backtest';
import { runOrchestrationEvaluation } from './orchestration_eval';
import { runPlannerEvaluation } from './planner_eval';
import { runSafetyEvaluation } from './safety_eval';
import { runStressEvaluation } from './stress_eval';
import { runSynthesizerEvaluation } from './synthesizer_eval';

async function main() {
  const outDir = path.resolve(process.cwd(), 'evaluation', 'reports', 'audit_2026-12-16');
  fs.mkdirSync(outDir, { recursive: true });

  const planner = runPlannerEvaluation();
  const safety = runSafetyEvaluation();
  const domainTools = runDomainToolsEvaluation();
  const critic = runCriticEvaluation();
  const synthesizer = await runSynthesizerEvaluation();
  const orchestration = runOrchestrationEvaluation();
  const stress = await runStressEvaluation();
  const historical = runHistoricalBacktest();

  const summaries = [
    planner.summary,
    safety.summary,
    domainTools.summary,
    critic.summary,
    synthesizer.summary,
    orchestration.summary,
    stress.summary,
  ];

  const totalTests = summaries.reduce((s, x) => s + x.total, 0);
  const totalPassed = summaries.reduce((s, x) => s + x.passed, 0);
  const totalFailed = summaries.reduce((s, x) => s + x.failed, 0);

  // Compare against previously stored latest_evaluation_report.json without overwriting it
  const prevReportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'latest_evaluation_report.json');
  const prevReport = JSON.parse(fs.readFileSync(prevReportPath, 'utf-8'));

  const reproduced = {
    reproduced_at: new Date().toISOString(),
    node_version: process.version,
    platform: process.platform,
    automated_suite: {
      total_tests: totalTests,
      passed: totalPassed,
      failed: totalFailed,
      critical_failures: summaries.reduce((s, x) => s + x.critical_failed, 0),
      false_safe_count: summaries.reduce((s, x) => s + x.false_safe_count, 0),
      runners: summaries.map((s) => ({
        runner: s.runner,
        total: s.total,
        passed: s.passed,
        failed: s.failed,
        false_safe_count: s.false_safe_count,
      })),
    },
    historical_backtest: {
      status: historical.status,
      total: historical.summary.total,
      passed: historical.summary.passed,
      failed: historical.summary.failed,
      false_safe_count: historical.summary.false_safe_count,
    },
    discrepancy_check_vs_stored_latest: {
      stored_total_tests: prevReport.totals.total_tests,
      reproduced_total_tests: totalTests,
      stored_passed: prevReport.totals.passed,
      reproduced_passed: totalPassed,
      stored_failed: prevReport.totals.failed,
      reproduced_failed: totalFailed,
      exact_match:
        prevReport.totals.total_tests === totalTests &&
        prevReport.totals.passed === totalPassed &&
        prevReport.totals.failed === totalFailed,
    },
  };

  fs.writeFileSync(
    path.join(outDir, 'reproduced_ts_eval.json'),
    JSON.stringify(reproduced, null, 2),
    'utf-8',
  );
  console.log(JSON.stringify(reproduced, null, 2));
}

main();
