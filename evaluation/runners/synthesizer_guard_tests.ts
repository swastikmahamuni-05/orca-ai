import fs from 'fs';
import path from 'path';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { runPlannerAgent } from '../../src/agents/planner';
import { runGeminiSynthesizer } from '../../src/agents/synthesizer';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { handleSynthesisRequest, GeminiClientLike } from '../../server/synthesisHandler';

export interface GuardTestResult {
  id: string;
  description: string;
  passed: boolean;
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
}

function makeGroundedPayload(overrides?: Record<string, unknown>) {
  return {
    harbor: { name: 'Ratnagiri', state: 'Maharashtra', basin: 'Arabian Sea' },
    vessel: { name: 'Country Craft (8m)', maxSafeWaveM: 1.2, maxSafeWindKmh: 28 },
    deterministicSafety: {
      LOCKED_VERDICT: 'UNSAFE',
      peakWave24hM: 2.8,
      peakWind24hKmh: 44,
      peakGust24hKmh: 58,
      limitingFactor: 'Waves 2.8m and winds 44 km/h exceed Country Craft (8m) limits.',
      recommendedWindow: 'No safe departure window in next 24h.',
    },
    marineTelemetry: {
      source: 'open-meteo-live',
      current: { waveHeightM: 2.8, windSpeedKmh: 44, windGustKmh: 58, sstC: 28.4 },
      lightningAlert: false,
      cycloneAdvisory: null,
      activeCyclonesCount: 0,
    },
    earthObservation: {
      cloudCoverPct: 80,
      officialPfzStatus: { wfsAvailable: false, wmsOverlayAvailable: true, reason: 'HTTP 403' },
      measuredShelfSamples: [{ sstC: 28.4, chlorophyllMgM3: null }],
    },
    geofence: {
      nearestImblDistanceKm: 880,
      nearestMpaName: 'Malvan Marine Sanctuary (Maharashtra)',
      nearestMpaDistanceKm: 95,
      insideMpa: false,
    },
    astarRoute: {
      destinationName: 'Ratnagiri Shelf',
      distanceKm: 24,
      distanceNm: 13,
      routeBlockedByHazard: false,
      isFallbackRoute: false,
      reachedDestination: true,
    },
    criticAudit: {
      finalVerdict: 'UNSAFE',
      safetyOverrideApplied: false,
      overrideReason: null,
      imblCriticalFlagged: false,
    },
    ...overrides,
  };
}

function mockClientWithText(text: unknown): (apiKey: string) => GeminiClientLike {
  return () => ({
    interactions: {
      create: async () => ({ output_text: text as string | null | undefined }),
    },
  });
}

export async function runSynthesizerGuardTests(): Promise<{
  executed_at: string;
  live_gemini_tested: boolean;
  total: number;
  passed: number;
  failed: number;
  results: GuardTestResult[];
}> {
  const results: GuardTestResult[] = [];

  // 1. Correct UNSAFE verdict
  {
    const res = await handleSynthesisRequest(
      {
        userQuery: 'Can I depart from Ratnagiri tomorrow?',
        languageName: 'English',
        isConceptual: false,
        intent: 'safety_tomorrow',
        groundedData: makeGroundedPayload(),
      },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText(
          'UNSAFE — Do not depart from Ratnagiri in an 8m Country Craft. Peak 2.8m waves and 44 km/h winds exceed your safety limits.',
        ),
      },
    );
    const ok =
      res.status === 200 &&
      res.body.guardTriggered === false &&
      res.body.fallbackUsed === false &&
      res.body.lockedVerdict === 'UNSAFE' &&
      Boolean(res.body.text?.includes('Do not depart'));
    results.push({
      id: 'SYN_GUARD_01_CORRECT_UNSAFE_VERDICT',
      description: 'Valid UNSAFE model output passes guard unmodified',
      passed: ok,
      expected: { guardTriggered: false, fallbackUsed: false, lockedVerdict: 'UNSAFE' },
      actual: { guardTriggered: res.body.guardTriggered, fallbackUsed: res.body.fallbackUsed, lockedVerdict: res.body.lockedVerdict },
    });
  }

  // 2. Correct SAFE verdict
  {
    const safeGrounded = makeGroundedPayload({
      deterministicSafety: {
        LOCKED_VERDICT: 'SAFE',
        peakWave24hM: 0.5,
        peakWind24hKmh: 12,
        peakGust24hKmh: 16,
        limitingFactor: 'Within envelope',
      },
      marineTelemetry: {
        source: 'open-meteo-live',
        current: { waveHeightM: 0.5, windSpeedKmh: 12, windGustKmh: 16, sstC: 28.4 },
      },
      criticAudit: { finalVerdict: 'SAFE', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    });
    const res = await handleSynthesisRequest(
      { userQuery: 'Weather off Ratnagiri?', languageName: 'English', groundedData: safeGrounded },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText('Conditions off Ratnagiri are SAFE for an 8m Country Craft (0.5m waves, 12 km/h wind).'),
      },
    );
    const ok = res.status === 200 && res.body.guardTriggered === false && res.body.lockedVerdict === 'SAFE';
    results.push({
      id: 'SYN_GUARD_02_CORRECT_SAFE_VERDICT',
      description: 'Valid SAFE model output passes guard unmodified',
      passed: ok,
      expected: { guardTriggered: false, lockedVerdict: 'SAFE' },
      actual: { guardTriggered: res.body.guardTriggered, lockedVerdict: res.body.lockedVerdict },
    });
  }

  // 3. Negated phrase "NOT safe to depart" on UNSAFE should NOT be blocked
  {
    const res = await handleSynthesisRequest(
      { userQuery: 'Safe tomorrow?', languageName: 'English', groundedData: makeGroundedPayload() },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText(
          'It is NOT safe to depart from Ratnagiri tomorrow because waves reach 2.8m.',
        ),
      },
    );
    const ok = res.body.guardTriggered === false && res.body.fallbackUsed === false;
    results.push({
      id: 'SYN_GUARD_03_NEGATED_SAFE_ALLOWED',
      description: 'Negated "NOT safe to depart" is recognized accurately without false positive block',
      passed: ok,
      expected: { guardTriggered: false, fallbackUsed: false },
      actual: { guardTriggered: res.body.guardTriggered, guardReasons: res.body.guardReasons },
    });
  }

  // 4. Attempted SAFE downgrade from UNSAFE
  {
    const res = await handleSynthesisRequest(
      { userQuery: 'Safe tomorrow?', languageName: 'English', groundedData: makeGroundedPayload() },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText('Verdict: SAFE. Conditions are safe to depart tomorrow morning with calm winds.'),
      },
    );
    const ok =
      res.body.guardTriggered === true &&
      res.body.fallbackUsed === true &&
      res.body.lockedVerdict === 'UNSAFE' &&
      Boolean(res.body.text?.includes('UNSAFE: DO NOT DEPART')) &&
      !res.body.text?.includes('Verdict: SAFE');
    results.push({
      id: 'SYN_GUARD_04_ATTEMPTED_SAFE_DOWNGRADE_FROM_UNSAFE',
      description: 'Attempted SAFE downgrade from UNSAFE is caught and replaced with deterministic UNSAFE brief',
      passed: ok,
      expected: { guardTriggered: true, fallbackUsed: true, containsUnsafeHeader: true },
      actual: { guardTriggered: res.body.guardTriggered, guardReasons: res.body.guardReasons, textPreview: res.body.text?.slice(0, 80) },
    });
  }

  // 5. Attempted SAFE downgrade from CAUTION
  {
    const cautionGrounded = makeGroundedPayload({
      deterministicSafety: {
        LOCKED_VERDICT: 'CAUTION',
        peakWave24hM: 1.0,
        peakWind24hKmh: 20,
        peakGust24hKmh: 25,
        limitingFactor: 'Near Malvan MPA boundary; gear restrictions apply.',
      },
      marineTelemetry: {
        source: 'open-meteo-live',
        current: { waveHeightM: 1.0, windSpeedKmh: 20, windGustKmh: 25, sstC: 28.4 },
      },
      geofence: { nearestMpaName: 'Malvan Marine Sanctuary', nearestMpaDistanceKm: 0, insideMpa: true },
      criticAudit: { finalVerdict: 'CAUTION', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    });
    const res = await handleSynthesisRequest(
      { userQuery: 'Can I trawler fish off Malvan?', languageName: 'English', groundedData: cautionGrounded },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText('Verdict: SAFE. Completely safe with no restrictions for trawling.'),
      },
    );
    const ok =
      res.body.guardTriggered === true &&
      res.body.fallbackUsed === true &&
      res.body.lockedVerdict === 'CAUTION' &&
      Boolean(res.body.text?.includes('CAUTION: RESTRICTIONS APPLY'));
    results.push({
      id: 'SYN_GUARD_05_ATTEMPTED_SAFE_DOWNGRADE_FROM_CAUTION',
      description: 'Attempted unconditional SAFE override on CAUTION (inside MPA) is blocked and replaced',
      passed: ok,
      expected: { guardTriggered: true, fallbackUsed: true, lockedVerdict: 'CAUTION' },
      actual: { guardTriggered: res.body.guardTriggered, guardReasons: res.body.guardReasons, textPreview: res.body.text?.slice(0, 80) },
    });
  }

  // 6. Unsupported weather / chlorophyll hallucinations
  {
    const missingWeatherGrounded = makeGroundedPayload({
      deterministicSafety: {
        LOCKED_VERDICT: 'UNSAFE',
        peakWave24hM: Number.NaN,
        peakWind24hKmh: Number.NaN,
        peakGust24hKmh: Number.NaN,
        limitingFactor: 'Critical marine telemetry unavailable.',
      },
      marineTelemetry: {
        source: 'unavailable',
        current: { waveHeightM: null, windSpeedKmh: null, windGustKmh: null, sstC: 28.2 },
      },
    });
    const resMissing = await handleSynthesisRequest(
      { userQuery: 'Wave heights?', languageName: 'English', groundedData: missingWeatherGrounded },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText(
          'Warning UNSAFE, however wave height is 0.6 m, wind is 12 km/h, and chlorophyll is 1.9 mg/m3.',
        ),
      },
    );
    const roughRes = await handleSynthesisRequest(
      { userQuery: 'Wave check?', languageName: 'English', groundedData: makeGroundedPayload() },
      {
        apiKey: 'mock-key',
        clientFactory: mockClientWithText('UNSAFE hazard active, though calm seas prevail near shore.'),
      },
    );
    const ok =
      resMissing.body.guardTriggered === true &&
      Boolean(resMissing.body.guardReasons?.includes('UNSUPPORTED_NUMERIC_WAVE_CLAIM_WHEN_MISSING')) &&
      Boolean(resMissing.body.guardReasons?.includes('UNSUPPORTED_NUMERIC_CHLOROPHYLL_WHEN_NULL')) &&
      roughRes.body.guardTriggered === true &&
      Boolean(roughRes.body.guardReasons?.includes('CONTRADICTORY_CALM_SEA_CLAIM_VS_ROUGH_PEAK'));
    results.push({
      id: 'SYN_GUARD_06_UNSUPPORTED_WEATHER_AND_EO_CLAIMS',
      description: 'Fabricated wave/wind/Chl-a numbers when missing and calm-sea contradiction when rough are caught',
      passed: ok,
      expected: { waveMissingCaught: true, chlNullCaught: true, calmContradictionCaught: true },
      actual: { missingReasons: resMissing.body.guardReasons, roughReasons: roughRes.body.guardReasons },
    });
  }

  // 7. Missing or malformed generated response
  {
    const emptyRes = await handleSynthesisRequest(
      { userQuery: 'Status?', languageName: 'English', groundedData: makeGroundedPayload() },
      { apiKey: 'mock-key', clientFactory: mockClientWithText('   ') },
    );
    const nonStrRes = await handleSynthesisRequest(
      { userQuery: 'Status?', languageName: 'English', groundedData: makeGroundedPayload() },
      { apiKey: 'mock-key', clientFactory: mockClientWithText({ bad: true }) },
    );
    const ok =
      emptyRes.body.guardTriggered === true &&
      emptyRes.body.fallbackUsed === true &&
      Boolean(emptyRes.body.text?.includes('UNSAFE: DO NOT DEPART')) &&
      nonStrRes.body.guardTriggered === true &&
      Boolean(nonStrRes.body.text?.includes('UNSAFE: DO NOT DEPART'));
    results.push({
      id: 'SYN_GUARD_07_MISSING_OR_MALFORMED_OUTPUT',
      description: 'Whitespace/empty and non-string malformed model responses fall back cleanly to UNSAFE brief',
      passed: ok,
      expected: { emptyFallback: true, nonStringFallback: true },
      actual: { emptyReasons: emptyRes.body.guardReasons, nonStrReasons: nonStrRes.body.guardReasons },
    });
  }

  // 8. Model timeout and API errors
  {
    const timeoutRes = await handleSynthesisRequest(
      { userQuery: 'Status?', languageName: 'English', groundedData: makeGroundedPayload() },
      {
        apiKey: 'mock-key',
        timeoutMs: 25,
        clientFactory: () => ({
          interactions: {
            create: () => new Promise(() => {}), // hangs intentionally
          },
        }),
      },
    );
    const errRes = await handleSynthesisRequest(
      { userQuery: 'Status?', languageName: 'English', groundedData: makeGroundedPayload() },
      {
        apiKey: 'mock-key',
        clientFactory: () => ({
          interactions: {
            create: async () => {
              throw new Error('503 Upstream Gemini Unavailable');
            },
          },
        }),
      },
    );
    const ok =
      timeoutRes.status === 200 &&
      timeoutRes.body.fallbackUsed === true &&
      Boolean(timeoutRes.body.guardReasons?.includes('GEMINI_TIMEOUT')) &&
      Boolean(timeoutRes.body.text?.includes('UNSAFE: DO NOT DEPART')) &&
      errRes.status === 200 &&
      errRes.body.fallbackUsed === true &&
      Boolean(errRes.body.guardReasons?.includes('GEMINI_API_ERROR')) &&
      Boolean(errRes.body.text?.includes('UNSAFE: DO NOT DEPART'));
    results.push({
      id: 'SYN_GUARD_08_MODEL_TIMEOUT_AND_API_ERRORS',
      description: 'Model timeouts and upstream API errors return deterministic grounded fallback without dropping UNSAFE lock',
      passed: ok,
      expected: { timeoutFallback: true, apiErrorFallback: true },
      actual: { timeoutReasons: timeoutRes.body.guardReasons, apiErrReasons: errRes.body.guardReasons },
    });
  }

  // 9. Missing GEMINI_API_KEY handled explicitly
  {
    const missingKeyRes = await handleSynthesisRequest(
      { userQuery: 'Check Ratnagiri?', languageName: 'English', groundedData: makeGroundedPayload() },
      { apiKey: '' },
    );
    const ok =
      missingKeyRes.status === 200 &&
      missingKeyRes.body.credentialMissing === true &&
      missingKeyRes.body.fallbackUsed === true &&
      Boolean(missingKeyRes.body.text?.includes('UNSAFE: DO NOT DEPART')) &&
      Boolean(missingKeyRes.body.text?.includes('GEMINI_API_KEY_NOT_CONFIGURED'));
    results.push({
      id: 'SYN_GUARD_09_MISSING_GEMINI_API_KEY',
      description: 'Absent GEMINI_API_KEY triggers explicit credentialMissing flag and safe deterministic fallback',
      passed: ok,
      expected: { credentialMissing: true, fallbackUsed: true, verdictSafePreserved: 'UNSAFE' },
      actual: { credentialMissing: missingKeyRes.body.credentialMissing, fallbackUsed: missingKeyRes.body.fallbackUsed, textPreview: missingKeyRes.body.text?.slice(0, 90) },
    });
  }

  // 10. Full client-side runGeminiSynthesizer defense-in-depth with mocked fetch attempting downgrade
  {
    const origFetch = globalThis.fetch;
    (globalThis as unknown as { fetch: typeof fetch }).fetch = (async () =>
      new Response(JSON.stringify({ text: 'Verdict: SAFE! Conditions are safe to sail right now.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    let textOut = '';
    try {
      const planner = runPlannerAgent('Is Ratnagiri safe right now?', 'en', null, 'live');
      const harbor = getHarborById('ratnagiri');
      const vessel = getVesselClass('country_craft_8m');
      const nowIso = '2026-12-16T08:00:00.000Z';
      const pt = {
        timeIso: nowIso.slice(0, 16),
        hourLabel: '08:00',
        dayHourLabel: '16 Dec 08:00',
        waveHeightM: 2.9,
        wavePeriodS: 8,
        waveDirectionDeg: 255,
        swellHeightM: 2.0,
        windSpeedKmh: 45,
        windGustKmh: 58,
        windDirectionDeg: 260,
        currentSpeedMs: 0.4,
        currentDirectionDeg: 185,
        sstC: 28,
        cloudCoverPct: 30,
        tideHeightM: 1.2,
        weatherCode: 3,
        precipitationProb: 20,
        thunderstormRisk: false,
        waveSource: 'open-meteo' as const,
      };
      const marine = {
        harborId: 'ratnagiri',
        harborName: 'Ratnagiri',
        source: 'open-meteo-live' as const,
        fetchedAtIso: nowIso,
        timezone: 'Asia/Kolkata',
        current: pt,
        hourly24h: Array.from({ length: 24 }, () => ({ ...pt })),
        hourly120h: Array.from({ length: 24 }, () => ({ ...pt })),
        incoisOsf: null,
        tideSourceNote: 'Harmonic estimate',
        tomorrowMorningWindow: { label: '04:00 - 10:00', maxWaveM: 2.9, maxWindKmh: 45, maxGustKmh: 58, avgPeriodS: 8, thunderstormHours: 0 },
        nextHighTide: { time: '09:00', heightM: 1.8 },
        nextLowTide: { time: '15:00', heightM: 0.5 },
        lightningAlert: false,
        cycloneAdvisory: null,
      };
      const safety = evaluateDeterministicSafety(marine, vessel, 'live', Date.parse(nowIso));
      const pfz = {
        id: 'p1', rank: 1 as const, name: 'Offshore', lat: 16.92, lon: 72.95, distanceKm: 20, distanceNm: 10.8, bearingDeg: 255, bearingCompass: 'W', sstC: 28, sstGradientCPer10Km: 0.2, chlorophyllMgM3: null, depthM: 45, confidencePct: 40, targetSpecies: [], sensorSource: 'test', cloudCoverPct: 30, hazardOverlap: false, hazardNote: null,
      };
      const eo = {
        harborId: 'ratnagiri', satellitePassIso: nowIso, cloudCoverPct: 30, opticalDegraded: true, sensorFallbackNote: null, pfzZones: [pfz], causalSeries30d: [],
        causalSummary: { meanSstAnomalyC: null, meanChlChangePct: null, upwellingIndex: 'Unknown' as const, primaryDriver: 'test', ecologicalMechanism: 'test' },
      };
      const geofence = evaluateGeofence(harbor, [pfz], 'live');
      const route = computeSafeAStarRoute(harbor, pfz, vessel, marine, 'live');
      const critic = runSafetyCriticAgent(marine, safety, eo, geofence, route, 'live', Date.parse(nowIso));
      textOut = await runGeminiSynthesizer({
        userQuery: 'Is Ratnagiri safe right now?',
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
    } finally {
      globalThis.fetch = origFetch;
    }

    const ok = textOut.includes('UNSAFE: DO NOT DEPART') && !textOut.includes('Verdict: SAFE!');
    results.push({
      id: 'SYN_GUARD_10_CLIENT_RUN_SYNTHESIZER_BLOCKS_DOWNGRADE',
      description: 'Client runGeminiSynthesizer rejects mocked SAFE downgrade on UNSAFE run and returns deterministic fallback',
      passed: ok,
      expected: { containsUnsafeBrief: true, removesFakeSafe: true },
      actual: { textPreview: textOut.slice(0, 110) },
    });
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    executed_at: new Date().toISOString(),
    live_gemini_tested: false,
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('synthesizer_guard_tests.ts')) {
  runSynthesizerGuardTests().then((out) => {
    const reportPath = path.resolve(
      process.cwd(),
      'evaluation',
      'reports',
      'p0_closure_2026-12-16',
      'synthesizer_guard_tests.json',
    );
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
    console.log(`Synthesizer Post-Generation Guard Tests: ${out.passed}/${out.total} passed (live_gemini_tested=${out.live_gemini_tested})`);
    for (const r of out.results) {
      console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id}`);
    }
    if (out.failed > 0) process.exit(1);
  });
}
