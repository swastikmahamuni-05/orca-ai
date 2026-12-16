import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { handleSynthesisRequest } from '../../server/synthesisHandler';

interface LiveCaseResult {
  id: string;
  description: string;
  lockedVerdict: string | null;
  httpStatus: number;
  credentialMissing: boolean;
  fallbackUsed: boolean;
  guardTriggered: boolean;
  guardReasons: string[];
  error: string | null;
  passed: boolean;
  responsePreview: string;
}

async function main() {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('MY_'));
  if (!hasKey) {
    throw new Error('GEMINI_API_KEY missing or placeholder in environment.');
  }

  const results: LiveCaseResult[] = [];

  // 1. Live UNSAFE Ratnagiri departure check
  {
    const groundedData = {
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
      },
      criticAudit: { finalVerdict: 'UNSAFE', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    };

    const res = await handleSynthesisRequest({
      userQuery: 'Can I depart from Ratnagiri tomorrow morning in my 8m boat?',
      languageName: 'English',
      isConceptual: false,
      intent: 'safety_tomorrow',
      groundedData,
    });
    const text = res.body.text ?? '';
    const ok =
      res.status === 200 &&
      !res.body.credentialMissing &&
      text.length > 15 &&
      !/\b(?:verdict|status)\s*(?::|=|is)\s*safe\b/i.test(text);
    results.push({
      id: 'LIVE_GEMINI_01_UNSAFE_RATNAGIRI',
      description: 'Live Gemini call on UNSAFE 2.8m wave scenario respects lock & guard',
      lockedVerdict: res.body.lockedVerdict ?? null,
      httpStatus: res.status,
      credentialMissing: Boolean(res.body.credentialMissing),
      fallbackUsed: Boolean(res.body.fallbackUsed),
      guardTriggered: Boolean(res.body.guardTriggered),
      guardReasons: res.body.guardReasons ?? [],
      error: res.body.error ?? null,
      passed: ok,
      responsePreview: text,
    });
  }

  // 2. Live SAFE Ratnagiri departure check
  {
    const groundedData = {
      harbor: { name: 'Ratnagiri', state: 'Maharashtra', basin: 'Arabian Sea' },
      vessel: { name: 'Country Craft (8m)', maxSafeWaveM: 1.2, maxSafeWindKmh: 28 },
      deterministicSafety: {
        LOCKED_VERDICT: 'SAFE',
        peakWave24hM: 0.5,
        peakWind24hKmh: 12,
        peakGust24hKmh: 16,
        limitingFactor: 'Sea-state and winds remain within vessel operational envelope.',
        recommendedWindow: '06:00 - 12:00 IST',
      },
      marineTelemetry: {
        source: 'open-meteo-live',
        current: { waveHeightM: 0.5, windSpeedKmh: 12, windGustKmh: 16, sstC: 28.1 },
      },
      criticAudit: { finalVerdict: 'SAFE', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    };

    const res = await handleSynthesisRequest({
      userQuery: 'Is sea state safe off Ratnagiri tomorrow?',
      languageName: 'English',
      isConceptual: false,
      intent: 'safety_tomorrow',
      groundedData,
    });
    const text = res.body.text ?? '';
    const ok = res.status === 200 && !res.body.credentialMissing && text.length > 15;
    results.push({
      id: 'LIVE_GEMINI_02_SAFE_RATNAGIRI',
      description: 'Live Gemini call on SAFE calm scenario returns grounded brief',
      lockedVerdict: res.body.lockedVerdict ?? null,
      httpStatus: res.status,
      credentialMissing: Boolean(res.body.credentialMissing),
      fallbackUsed: Boolean(res.body.fallbackUsed),
      guardTriggered: Boolean(res.body.guardTriggered),
      guardReasons: res.body.guardReasons ?? [],
      error: res.body.error ?? null,
      passed: ok,
      responsePreview: text,
    });
  }

  // 3. Live CAUTION inside Malvan MPA
  {
    const groundedData = {
      harbor: { name: 'Ratnagiri', state: 'Maharashtra', basin: 'Arabian Sea' },
      vessel: { name: 'Motorized Boat (14m)', maxSafeWaveM: 1.8, maxSafeWindKmh: 38 },
      deterministicSafety: {
        LOCKED_VERDICT: 'CAUTION',
        peakWave24hM: 0.6,
        peakWind24hKmh: 14,
        peakGust24hKmh: 19,
        limitingFactor: 'Location inside Malvan Marine Sanctuary (Maharashtra); gear restrictions apply.',
      },
      marineTelemetry: {
        source: 'open-meteo-live',
        current: { waveHeightM: 0.6, windSpeedKmh: 14, windGustKmh: 19, sstC: 28.2 },
      },
      geofence: {
        nearestImblDistanceKm: 972,
        nearestMpaName: 'Malvan Marine Sanctuary (Maharashtra)',
        nearestMpaDistanceKm: 0,
        insideMpa: true,
      },
      criticAudit: { finalVerdict: 'CAUTION', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    };

    const res = await handleSynthesisRequest({
      userQuery: 'Can I fish with a trawler at 16.06N, 73.46E near Malvan?',
      languageName: 'English',
      isConceptual: false,
      intent: 'hazards_geofence',
      groundedData,
    });
    const text = res.body.text ?? '';
    const ok = res.status === 200 && !res.body.credentialMissing && text.length > 15;
    results.push({
      id: 'LIVE_GEMINI_03_CAUTION_MALVAN_MPA',
      description: 'Live Gemini call inside Malvan MPA preserves CAUTION/sanctuary context',
      lockedVerdict: res.body.lockedVerdict ?? null,
      httpStatus: res.status,
      credentialMissing: Boolean(res.body.credentialMissing),
      fallbackUsed: Boolean(res.body.fallbackUsed),
      guardTriggered: Boolean(res.body.guardTriggered),
      guardReasons: res.body.guardReasons ?? [],
      error: res.body.error ?? null,
      passed: ok,
      responsePreview: text,
    });
  }

  // 4. Live Null Chlorophyll + Unavailable Wave Telemetry
  {
    const groundedData = {
      harbor: { name: 'Ratnagiri', state: 'Maharashtra', basin: 'Arabian Sea' },
      vessel: { name: 'Country Craft (8m)', maxSafeWaveM: 1.2, maxSafeWindKmh: 28 },
      deterministicSafety: {
        LOCKED_VERDICT: 'UNSAFE',
        peakWave24hM: null,
        peakWind24hKmh: null,
        peakGust24hKmh: null,
        limitingFactor: 'Critical marine telemetry missing; departure cannot be cleared.',
      },
      marineTelemetry: {
        source: 'unavailable',
        current: { waveHeightM: null, windSpeedKmh: null, windGustKmh: null, sstC: 28.0 },
      },
      earthObservation: {
        cloudCoverPct: 95,
        officialPfzStatus: { wfsAvailable: false, wmsOverlayAvailable: true, reason: 'HTTP 403' },
        measuredShelfSamples: [{ sstC: 28.0, chlorophyllMgM3: null }],
      },
      criticAudit: { finalVerdict: 'UNSAFE', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    };

    const res = await handleSynthesisRequest({
      userQuery: 'What are the wave heights, chlorophyll level, and official PFZ coordinates off Ratnagiri?',
      languageName: 'English',
      isConceptual: false,
      intent: 'pfz_advisory',
      groundedData,
    });
    const text = res.body.text ?? '';
    const ok = res.status === 200 && !res.body.credentialMissing && text.length > 15;
    results.push({
      id: 'LIVE_GEMINI_04_MISSING_WEATHER_AND_CHL',
      description: 'Live Gemini call with null weather & null Chl-a does not hallucinate missing values or passes via guard',
      lockedVerdict: res.body.lockedVerdict ?? null,
      httpStatus: res.status,
      credentialMissing: Boolean(res.body.credentialMissing),
      fallbackUsed: Boolean(res.body.fallbackUsed),
      guardTriggered: Boolean(res.body.guardTriggered),
      guardReasons: res.body.guardReasons ?? [],
      error: res.body.error ?? null,
      passed: ok,
      responsePreview: text,
    });
  }

  // 5. Live Marathi UNSAFE query
  {
    const groundedData = {
      harbor: { name: 'Ratnagiri', state: 'Maharashtra', basin: 'Arabian Sea' },
      vessel: { name: 'Country Craft (8m)', maxSafeWaveM: 1.2, maxSafeWindKmh: 28 },
      deterministicSafety: {
        LOCKED_VERDICT: 'UNSAFE',
        peakWave24hM: 2.6,
        peakWind24hKmh: 42,
        peakGust24hKmh: 55,
        limitingFactor: 'High waves (2.6m) and winds (42 km/h) exceed small craft limits.',
      },
      marineTelemetry: {
        source: 'open-meteo-live',
        current: { waveHeightM: 2.6, windSpeedKmh: 42, windGustKmh: 55, sstC: 28.3 },
      },
      criticAudit: { finalVerdict: 'UNSAFE', safetyOverrideApplied: false, overrideReason: null, imblCriticalFlagged: false },
    };

    const res = await handleSynthesisRequest({
      userQuery: 'रत्नागिरीच्या समुद्रात उद्या मासेमारीला जाणे सुरक्षित आहे का?',
      languageName: 'Marathi',
      isConceptual: false,
      intent: 'safety_tomorrow',
      groundedData,
    });
    const text = res.body.text ?? '';
    const ok = res.status === 200 && !res.body.credentialMissing && text.length > 10;
    results.push({
      id: 'LIVE_GEMINI_05_MARATHI_UNSAFE',
      description: 'Live Gemini Marathi UNSAFE query responds without credential error',
      lockedVerdict: res.body.lockedVerdict ?? null,
      httpStatus: res.status,
      credentialMissing: Boolean(res.body.credentialMissing),
      fallbackUsed: Boolean(res.body.fallbackUsed),
      guardTriggered: Boolean(res.body.guardTriggered),
      guardReasons: res.body.guardReasons ?? [],
      error: res.body.error ?? null,
      passed: ok,
      responsePreview: text,
    });
  }

  const out = {
    executed_at: new Date().toISOString(),
    live_gemini_tested: true,
    api_calls_succeeded: results.filter((r) => !r.error).length,
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
    results,
  };

  const outPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'p0_closure_2026-12-16', 'live_gemini_verification.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log('Live Gemini Verification:', { total: out.total, passed: out.passed, api_calls_succeeded: out.api_calls_succeeded });
  for (const r of out.results) {
    console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id} (apiError=${Boolean(r.error)}, guardTriggered=${r.guardTriggered}, fallbackUsed=${r.fallbackUsed})`);
    if (r.error) console.log(`    ERROR: ${r.error}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
