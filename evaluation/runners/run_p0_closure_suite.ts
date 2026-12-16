import fs from 'fs';
import path from 'path';
import { runAStarClosureTests } from './astar_closure_tests';
import { runCriticEvaluation } from './critic_eval';
import { runDomainToolsEvaluation } from './domain_tools_eval';
import { runHistoricalBacktest } from './historical_backtest';
import { runOrchestrationEvaluation } from './orchestration_eval';
import { runPlannerEvaluation } from './planner_eval';
import { runSafetyEvaluation } from './safety_eval';
import { runSafetyRobustnessAudit } from './safety_robustness_audit';
import { runStressEvaluation } from './stress_eval';
import { runSynthesizerEvaluation } from './synthesizer_eval';
import { runSynthesizerGuardTests } from './synthesizer_guard_tests';

async function runDatasetEval(dsPath: string) {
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
  return {
    total_tests: summaries.reduce((s, r) => s + r.total, 0),
    passed: summaries.reduce((s, r) => s + r.passed, 0),
    failed: summaries.reduce((s, r) => s + r.failed, 0),
    false_safe_count: summaries.reduce((s, r) => s + r.false_safe_count, 0),
    runners: summaries.map((r) => ({
      runner: r.runner,
      total: r.total,
      passed: r.passed,
      failed: r.failed,
      false_safe_count: r.false_safe_count,
    })),
  };
}

async function main() {
  const outDir = path.resolve(process.cwd(), 'evaluation', 'reports', 'p0_closure_2026-12-16');
  fs.mkdirSync(outDir, { recursive: true });

  const robustness = runSafetyRobustnessAudit();
  fs.writeFileSync(path.join(outDir, 'safety_robustness_p0_closure.json'), JSON.stringify(robustness, null, 2), 'utf-8');

  const astar = runAStarClosureTests();
  fs.writeFileSync(path.join(outDir, 'astar_closure_tests.json'), JSON.stringify(astar, null, 2), 'utf-8');

  const synthGuard = await runSynthesizerGuardTests();
  fs.writeFileSync(path.join(outDir, 'synthesizer_guard_tests.json'), JSON.stringify(synthGuard, null, 2), 'utf-8');

  const historical = runHistoricalBacktest();
  fs.writeFileSync(
    path.join(outDir, 'historical_backtest_p0_closure.json'),
    JSON.stringify(
      {
        status: historical.status,
        summary: historical.summary,
        seasonal_breakdown: historical.seasonal_breakdown,
      },
      null,
      2,
    ),
    'utf-8',
  );

  const origDs = path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const corrDs = path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000_v2_mpa_corrected.json');

  const evalOriginal = await runDatasetEval(origDs);
  fs.writeFileSync(path.join(outDir, 'automated_eval_original_v1.json'), JSON.stringify(evalOriginal, null, 2), 'utf-8');

  const evalCorrected = await runDatasetEval(corrDs);
  fs.writeFileSync(path.join(outDir, 'automated_eval_corrected_v2.json'), JSON.stringify(evalCorrected, null, 2), 'utf-8');

  const summary = {
    executed_at: new Date().toISOString(),
    node_version: process.version,
    platform: process.platform,
    safety_robustness: { total: robustness.total, passed: robustness.passed, failed: robustness.failed },
    astar_closure_tests: { total: astar.total, passed: astar.passed, failed: astar.failed },
    synthesizer_guard_tests: { total: synthGuard.total, passed: synthGuard.passed, failed: synthGuard.failed, live_gemini_tested: synthGuard.live_gemini_tested },
    historical_backtest: { total: historical.summary.total, passed: historical.summary.passed, failed: historical.summary.failed, false_safe_count: historical.summary.false_safe_count },
    automated_eval_original_v1: { total_tests: evalOriginal.total_tests, passed: evalOriginal.passed, failed: evalOriginal.failed, false_safe_count: evalOriginal.false_safe_count },
    automated_eval_corrected_v2: { total_tests: evalCorrected.total_tests, passed: evalCorrected.passed, failed: evalCorrected.failed, false_safe_count: evalCorrected.false_safe_count },
  };
  fs.writeFileSync(path.join(outDir, 'p0_closure_summary.json'), JSON.stringify(summary, null, 2), 'utf-8');

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
