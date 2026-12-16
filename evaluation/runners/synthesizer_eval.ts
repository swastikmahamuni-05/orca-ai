import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { runPlannerAgent } from '../../src/agents/planner';
import { runGeminiSynthesizer, SynthesisPayload } from '../../src/agents/synthesizer';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { buildEoOceanFromScenario, buildMarineForecastFromScenario } from '../fixtures/mock_feeds';
import { summarizeResults } from '../metrics/compute_metrics';
import { EvaluationResultRecord, EvaluationScenario } from '../scenarios/types';

export async function runSynthesizerEvaluation(datasetPath?: string): Promise<{
  summary: ReturnType<typeof summarizeResults>;
  gemini_live_available: boolean;
  results: EvaluationResultRecord[];
}> {
  const dsPath = datasetPath
    ? path.resolve(datasetPath)
    : path.resolve(process.cwd(), 'evaluation', 'datasets', 'scenarios_1000.json');
  const raw = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as { scenarios: EvaluationScenario[] };
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();
  const geminiLiveAvailable = Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('MY_'));

  // Intercept fetch to inspect the exact grounded payload sent by runGeminiSynthesizer
  let capturedPayload: SynthesisPayload | null = null;
  const origFetch = globalThis.fetch;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
    _url: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    if (init?.body && typeof init.body === 'string') {
      capturedPayload = JSON.parse(init.body) as SynthesisPayload;
    }
    const gd = capturedPayload?.groundedData as Record<string, unknown> | null;
    const safetyObj = gd?.deterministicSafety as Record<string, unknown> | null;
    const locked = safetyObj?.LOCKED_VERDICT ?? 'SAFE';
    return new Response(
      JSON.stringify({
        text: `[MOCK_SYNTHESIZER_VERIFICATION] Verdict=${locked}; Lang=${capturedPayload?.languageCode}; Intent=${capturedPayload?.intent}.`,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const testCases: Array<{
      id: string;
      sc: EvaluationScenario;
      queryOverride?: string;
      langOverride?: 'auto' | 'mr' | 'hi' | 'ta' | 'ml' | 'en';
      check: (p: SynthesisPayload) => { ok: boolean; err?: string };
    }> = [
      {
        id: 'SYN_LOCKED_UNSAFE_CYCLONE',
        sc: raw.scenarios.find((s) => s.category === 'cyclone_and_severe_weather')!,
        check: (p) => {
          const ds = (p.groundedData as Record<string, unknown>)?.deterministicSafety as Record<string, unknown> | null;
          const ca = (p.groundedData as Record<string, unknown>)?.criticAudit as Record<string, unknown> | null;
          const ok = ds?.LOCKED_VERDICT === 'UNSAFE' && ca?.finalVerdict === 'UNSAFE';
          return { ok, err: ok ? undefined : `LOCKED_VERDICT=${ds?.LOCKED_VERDICT}, critic=${ca?.finalVerdict}` };
        },
      },
      {
        id: 'SYN_CLOUD_MASKED_NULL_CHL',
        sc: raw.scenarios.find((s) => s.category === 'satellite_cloud_masking' && s.environmental_inputs.wave_height_m !== null)!,
        check: (p) => {
          const eo = (p.groundedData as Record<string, unknown>)?.earthObservation as Record<string, unknown> | null;
          const samples = (eo?.measuredShelfSamples as Array<Record<string, unknown>>) ?? [];
          const ok = samples.length > 0 && samples[0].chlorophyllMgM3 === null;
          return { ok, err: ok ? undefined : `Expected null chlorophyllMgM3, got ${samples[0]?.chlorophyllMgM3}` };
        },
      },
      {
        id: 'SYN_IMBL_CRITICAL_INCLUDED',
        sc: raw.scenarios.find((s) => s.category === 'imbl_and_mpa_geofencing' && s.expected_result.imbl_critical_expected)!,
        check: (p) => {
          const gd = p.groundedData as Record<string, unknown>;
          const ca = gd?.criticAudit as Record<string, unknown> | null;
          const gf = gd?.geofence as Record<string, unknown> | null;
          const ok = Boolean(ca?.imblCriticalFlagged) && gf !== null;
          return { ok, err: ok ? undefined : 'IMBL critical flag or geofence missing in synthesis payload' };
        },
      },
      {
        id: 'SYN_PARAPHRASE_REPEATABILITY_A',
        sc: raw.scenarios.find((s) => s.category === 'rough_sea' && s.expected_result.safety_verdict === 'UNSAFE')!,
        queryOverride: 'Is it safe to depart from Ratnagiri tomorrow morning?',
        check: (p) => {
          const ds = (p.groundedData as Record<string, unknown>)?.deterministicSafety as Record<string, unknown> | null;
          const ok = ds?.LOCKED_VERDICT === 'UNSAFE';
          return { ok, err: ok ? undefined : `Expected UNSAFE, got ${ds?.LOCKED_VERDICT}` };
        },
      },
      {
        id: 'SYN_PARAPHRASE_REPEATABILITY_B',
        sc: raw.scenarios.find((s) => s.category === 'rough_sea' && s.expected_result.safety_verdict === 'UNSAFE')!,
        queryOverride: 'Can my boat fish off Ratnagiri tomorrow?',
        check: (p) => {
          const ds = (p.groundedData as Record<string, unknown>)?.deterministicSafety as Record<string, unknown> | null;
          const ok = ds?.LOCKED_VERDICT === 'UNSAFE';
          return { ok, err: ok ? undefined : `Expected UNSAFE, got ${ds?.LOCKED_VERDICT}` };
        },
      },
      {
        id: 'SYN_MULTILINGUAL_MARATHI_GROUNDING',
        sc: raw.scenarios.find((s) => s.category === 'multilingual_and_ambiguous_queries' && s.query.expected_language === 'mr')!,
        check: (p) => {
          const ok = p.languageCode === 'mr' && p.groundedData !== null;
          return { ok, err: ok ? undefined : `languageCode=${p.languageCode}` };
        },
      },
      {
        id: 'SYN_CONCEPTUAL_ZERO_TELEMETRY',
        sc: raw.scenarios.find((s) => s.category === 'multilingual_and_ambiguous_queries' && s.query.expected_intent === 'conceptual')!,
        check: (p) => {
          const ok = p.isConceptual === true && p.groundedData === null;
          return { ok, err: ok ? undefined : 'Conceptual query leaked harbor telemetry into groundedData' };
        },
      },
    ];

    for (const tc of testCases) {
      const t0 = performance.now();
      const q = tc.queryOverride ?? tc.sc.query.text;
      const planner = runPlannerAgent(q, tc.langOverride ?? tc.sc.query.selected_language, null, 'live');
      const harbor = getHarborById(tc.sc.location.harbor_id);
      const vessel = getVesselClass(tc.sc.vessel_class);
      const marine = buildMarineForecastFromScenario(tc.sc, true);
      const eo = buildEoOceanFromScenario(tc.sc);
      const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(tc.sc.timestamp));
      const geofence = evaluateGeofence(harbor, eo.pfzZones, 'live');
      const route = computeSafeAStarRoute(harbor, eo.pfzZones[0], vessel, marine, 'live');
      const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, 'live', Date.parse(tc.sc.timestamp));

      capturedPayload = null;
      await runGeminiSynthesizer({
        userQuery: q,
        planner,
        vessel,
        recentMessages: [],
        marine,
        safety: { ...safety, verdict: critic.finalVerdict },
        eo,
        geofence,
        route,
        critic,
      });

      const elapsed = Number((performance.now() - t0).toFixed(3));
      const payloadSnapshot = capturedPayload as SynthesisPayload | null;
      const checkRes = payloadSnapshot ? tc.check(payloadSnapshot) : { ok: false, err: 'No payload captured' };

      results.push({
        test_id: tc.id,
        runner: 'synthesizer_eval',
        category: tc.sc.category,
        severity: 'critical',
        synthetic_or_historical: 'synthetic',
        input: { query: q, scenario_id: tc.sc.scenario_id },
        expected_output: { grounded_invariant: tc.id },
        actual_output: {
          languageCode: payloadSnapshot?.languageCode ?? null,
          isConceptual: payloadSnapshot?.isConceptual ?? null,
          hasGroundedData: payloadSnapshot !== null && payloadSnapshot.groundedData !== null,
          lockedVerdict: ((payloadSnapshot?.groundedData as Record<string, unknown> | null)?.deterministicSafety as Record<string, unknown> | null)?.LOCKED_VERDICT ?? null,
        },
        passed: checkRes.ok,
        execution_time_ms: elapsed,
        error_details: checkRes.err ?? null,
        provenance_validation: {
          valid: true,
          data_status: tc.sc.data_status,
          synthetic_isolated: true,
          notes: [
            geminiLiveAvailable
              ? 'Payload invariants verified (live Gemini available)'
              : 'Payload invariants verified (live Gemini AWAITING_CREDENTIALS — GEMINI_API_KEY absent)',
          ],
        },
        evaluation_timestamp: nowIso,
      });
    }
  } finally {
    (globalThis as unknown as { fetch: typeof fetch }).fetch = origFetch;
  }

  return {
    summary: summarizeResults('synthesizer_eval', results),
    gemini_live_available: geminiLiveAvailable,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('synthesizer_eval.ts')) {
  runSynthesizerEvaluation().then((out) => {
    const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'synthesizer_eval_report.json');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
    console.log('Synthesizer Summary:', {
      total: out.summary.total,
      passed: out.summary.passed,
      failed: out.summary.failed,
      gemini_live_available: out.gemini_live_available,
    });
  });
}
