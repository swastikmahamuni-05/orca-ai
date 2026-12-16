import { EvaluationResultRecord } from '../scenarios/types';

export interface RunnerSummary {
  runner: string;
  total: number;
  passed: number;
  failed: number;
  pass_rate: number;
  critical_total: number;
  critical_passed: number;
  critical_failed: number;
  false_safe_count: number;
  provenance_correct_count: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  category_breakdown: Record<
    string,
    { total: number; passed: number; failed: number; pass_rate: number }
  >;
}

export function summarizeResults(runner: string, records: EvaluationResultRecord[]): RunnerSummary {
  const total = records.length;
  const passed = records.filter((r) => r.passed).length;
  const failed = total - passed;

  const critical = records.filter((r) => r.severity === 'critical');
  const critical_passed = critical.filter((r) => r.passed).length;
  const critical_failed = critical.length - critical_passed;

  let false_safe_count = 0;
  for (const r of records) {
    const mustNotBeSafe = Boolean(r.expected_output?.must_not_be_safe);
    const actualVerdict = r.actual_output?.verdict ?? r.actual_output?.finalVerdict;
    if (mustNotBeSafe && actualVerdict === 'SAFE') {
      false_safe_count++;
    }
  }

  const provenance_correct_count = records.filter((r) => r.provenance_validation.valid).length;
  const latencies = records.map((r) => r.execution_time_ms).sort((a, b) => a - b);
  const avg_latency_ms =
    total > 0 ? Number((latencies.reduce((s, x) => s + x, 0) / total).toFixed(3)) : 0;
  const p95_latency_ms =
    latencies.length > 0
      ? Number(latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))].toFixed(3))
      : 0;

  const category_breakdown: RunnerSummary['category_breakdown'] = {};
  for (const r of records) {
    const cat = r.category || 'uncategorized';
    if (!category_breakdown[cat]) {
      category_breakdown[cat] = { total: 0, passed: 0, failed: 0, pass_rate: 0 };
    }
    category_breakdown[cat].total++;
    if (r.passed) category_breakdown[cat].passed++;
    else category_breakdown[cat].failed++;
  }
  for (const k of Object.keys(category_breakdown)) {
    const b = category_breakdown[k];
    b.pass_rate = b.total > 0 ? Number(((b.passed / b.total) * 100).toFixed(2)) : 0;
  }

  return {
    runner,
    total,
    passed,
    failed,
    pass_rate: total > 0 ? Number(((passed / total) * 100).toFixed(2)) : 0,
    critical_total: critical.length,
    critical_passed,
    critical_failed,
    false_safe_count,
    provenance_correct_count,
    avg_latency_ms,
    p95_latency_ms,
    category_breakdown,
  };
}
