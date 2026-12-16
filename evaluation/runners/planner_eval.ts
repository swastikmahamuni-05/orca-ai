import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { runPlannerAgent } from '../../src/agents/planner';
import { summarizeResults } from '../metrics/compute_metrics';
import { PlannerQueryCase } from '../scenarios/generate_scenarios';
import { EvaluationResultRecord } from '../scenarios/types';

export function runPlannerEvaluation(): {
  summary: ReturnType<typeof summarizeResults>;
  metrics: Record<string, number>;
  results: EvaluationResultRecord[];
} {
  const dsPath = path.resolve(process.cwd(), 'evaluation', 'datasets', 'planner_queries_220.json');
  const raw = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as { cases: PlannerQueryCase[] };
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();

  let intentOk = 0;
  let harborOk = 0;
  let langOk = 0;
  let toolSelOk = 0;
  let multilingualTotal = 0;
  let multilingualIntentOk = 0;
  let multilingualLangOk = 0;

  for (const c of raw.cases) {
    const t0 = performance.now();
    const out = runPlannerAgent(c.query, c.selected_language, c.session_harbor_id, 'live');
    const elapsed = Number((performance.now() - t0).toFixed(3));

    const actualHarbor = out.isConceptual ? null : out.harbor.id;
    const intentMatch = out.intent === c.expected_intent;
    const harborMatch = actualHarbor === c.expected_harbor_id;
    const langMatch = out.effectiveLanguage === c.expected_language;
    const toolMatch = c.expected_is_conceptual
      ? !out.domainsToRun.marineSafety && !out.domainsToRun.eoOcean && !out.domainsToRun.geofenceAndRouting
      : out.domainsToRun.marineSafety && out.domainsToRun.eoOcean && out.domainsToRun.geofenceAndRouting;
    const routeMatch =
      c.expected_show_route === undefined ||
      Boolean(out.visualDirectives.showRoute) === c.expected_show_route;

    if (intentMatch) intentOk++;
    if (harborMatch) harborOk++;
    if (langMatch) langOk++;
    if (toolMatch && routeMatch) toolSelOk++;

    if (c.expected_language !== 'en') {
      multilingualTotal++;
      if (intentMatch) multilingualIntentOk++;
      if (langMatch) multilingualLangOk++;
    }

    const passed = intentMatch && harborMatch && langMatch && toolMatch && routeMatch;
    const errs: string[] = [];
    if (!intentMatch) errs.push(`intent=${out.intent} expected=${c.expected_intent}`);
    if (!harborMatch) errs.push(`harbor=${actualHarbor} expected=${c.expected_harbor_id}`);
    if (!langMatch) errs.push(`lang=${out.effectiveLanguage} expected=${c.expected_language}`);
    if (!toolMatch) errs.push(`domainsToRun mismatch`);
    if (!routeMatch) errs.push(`showRoute=${out.visualDirectives.showRoute} expected=${c.expected_show_route}`);

    results.push({
      test_id: c.case_id,
      runner: 'planner_eval',
      category: c.expected_language !== 'en' ? 'multilingual_query' : c.expected_intent,
      severity: c.expected_is_conceptual ? 'medium' : 'high',
      synthetic_or_historical: 'synthetic',
      input: {
        query: c.query,
        selected_language: c.selected_language,
        session_harbor_id: c.session_harbor_id,
      },
      expected_output: {
        intent: c.expected_intent,
        harbor_id: c.expected_harbor_id,
        language: c.expected_language,
        is_conceptual: c.expected_is_conceptual,
      },
      actual_output: {
        intent: out.intent,
        harbor_id: actualHarbor,
        language: out.effectiveLanguage,
        is_conceptual: out.isConceptual,
        show_route: Boolean(out.visualDirectives.showRoute),
      },
      passed,
      execution_time_ms: elapsed,
      error_details: errs.length > 0 ? errs.join('; ') : null,
      provenance_validation: {
        valid: true,
        data_status: 'synthetic_input',
        synthetic_isolated: true,
        notes: ['Deterministic planner evaluation on synthetic query fixture'],
      },
      evaluation_timestamp: nowIso,
    });
  }

  const n = raw.cases.length;
  const metrics = {
    total_cases: n,
    intent_accuracy_pct: Number(((intentOk / n) * 100).toFixed(2)),
    harbor_identification_accuracy_pct: Number(((harborOk / n) * 100).toFixed(2)),
    language_detection_accuracy_pct: Number(((langOk / n) * 100).toFixed(2)),
    tool_selection_accuracy_pct: Number(((toolSelOk / n) * 100).toFixed(2)),
    multilingual_total: multilingualTotal,
    multilingual_intent_accuracy_pct:
      multilingualTotal > 0 ? Number(((multilingualIntentOk / multilingualTotal) * 100).toFixed(2)) : 0,
    multilingual_language_accuracy_pct:
      multilingualTotal > 0 ? Number(((multilingualLangOk / multilingualTotal) * 100).toFixed(2)) : 0,
  };

  return {
    summary: summarizeResults('planner_eval', results),
    metrics,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('planner_eval.ts')) {
  const out = runPlannerEvaluation();
  const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'planner_eval_report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log('Planner Metrics:', out.metrics);
  console.log('Summary:', { passed: out.summary.passed, failed: out.summary.failed, pass_rate: out.summary.pass_rate });
}
