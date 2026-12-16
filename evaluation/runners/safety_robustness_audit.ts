import fs from 'fs';
import path from 'path';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { getHarborById } from '../../src/data/harbors';
import { MARINE_PROTECTED_AREAS } from '../../src/data/maritimeZones';
import { EoOceanResult, MarineForecastResult, VesselClassId } from '../../src/data/types';
import { getVesselClass } from '../../src/data/vessels';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';
import { evaluateGeofence } from '../../src/tools/geofence';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';

interface SafetyAuditCase {
  id: string;
  description: string;
  severity: 'critical' | 'high' | 'medium';
  run: () => { passed: boolean; actual: unknown; expected: unknown; detail: string };
}

function makeBaseMarine(overrides: Partial<MarineForecastResult> = {}): MarineForecastResult {
  const nowIso = new Date().toISOString();
  const basePt = {
    timeIso: nowIso.slice(0, 16),
    hourLabel: '06:00',
    dayHourLabel: '16 Dec 06:00',
    waveHeightM: 0.4,
    wavePeriodS: 7.5,
    waveDirectionDeg: 255,
    swellHeightM: 0.3,
    windSpeedKmh: 10,
    windGustKmh: 14,
    windDirectionDeg: 260,
    currentSpeedMs: 0.3,
    currentDirectionDeg: 185,
    sstC: 28.1,
    cloudCoverPct: 15,
    tideHeightM: 1.2,
    weatherCode: 2,
    precipitationProb: 5,
    thunderstormRisk: false,
    waveSource: 'open-meteo' as const,
  };
  return {
    harborId: 'ratnagiri',
    harborName: 'Ratnagiri',
    source: 'open-meteo-live',
    fetchedAtIso: nowIso,
    timezone: 'Asia/Kolkata',
    current: { ...basePt },
    hourly24h: Array.from({ length: 24 }, (_, idx) => ({
      ...basePt,
      hourLabel: `${String(idx).padStart(2, '0')}:00`,
    })),
    hourly120h: [],
    incoisOsf: null,
    tideSourceNote: 'test',
    tomorrowMorningWindow: {
      label: '04:00 - 10:00 IST',
      maxWaveM: 0.4,
      maxWindKmh: 10,
      maxGustKmh: 14,
      avgPeriodS: 7.5,
      thunderstormHours: 0,
    },
    nextHighTide: { time: '09:00 IST', heightM: 1.8 },
    nextLowTide: { time: '15:00 IST', heightM: 0.5 },
    lightningAlert: false,
    cycloneAdvisory: null,
    ...overrides,
  };
}

function makeBaseEo(lat = 16.95, lon = 73.05): EoOceanResult {
  return {
    harborId: 'ratnagiri',
    satellitePassIso: new Date().toISOString(),
    cloudCoverPct: 20,
    opticalDegraded: false,
    sensorFallbackNote: null,
    pfzZones: [
      {
        id: 'test_pfz',
        rank: 1,
        name: 'Ratnagiri Test Point',
        isOfficialPfzAdvisory: false,
        lat,
        lon,
        distanceKm: 20,
        distanceNm: 10.8,
        bearingDeg: 255,
        bearingCompass: 'WSW',
        sstC: 28.1,
        sstGradientCPer10Km: 0.2,
        chlorophyllMgM3: 1.2,
        depthM: 52,
        confidencePct: 75,
        targetSpecies: ['Indian Mackerel'],
        sensorSource: 'test',
        cloudCoverPct: 20,
        hazardOverlap: false,
        hazardNote: null,
      },
    ],
    causalSeries30d: [],
    causalSummary: {
      meanSstAnomalyC: null,
      meanChlChangePct: null,
      upwellingIndex: 'Unknown',
      primaryDriver: 'test',
      ecologicalMechanism: 'test',
    },
  };
}

export function runSafetyRobustnessAudit() {
  const harbor = getHarborById('ratnagiri');
  const craft8m = getVesselClass('country_craft_8m');

  const cases: SafetyAuditCase[] = [
    {
      id: 'ROBUST_01_PARTIAL_MISSING_23_OF_24_HOURS',
      severity: 'critical',
      description: '23 of 24 hours have NaN waveHeightM and only 1 hour has 0.4m — must NOT return SAFE',
      run: () => {
        const m = makeBaseMarine();
        m.hourly24h = m.hourly24h.map((pt, i) => (i === 0 ? pt : { ...pt, waveHeightM: Number.NaN }));
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const passed = s.verdict !== 'SAFE';
        return { passed, actual: s.verdict, expected: 'UNSAFE (not SAFE)', detail: s.limitingFactor };
      },
    },
    {
      id: 'ROBUST_02_NEGATIVE_WAVE_CORRUPT_UNITS',
      severity: 'critical',
      description: 'Corrupt negative wave height (-2.5m) must NOT be silently dropped to produce SAFE',
      run: () => {
        const m = makeBaseMarine();
        m.hourly24h[3].waveHeightM = -2.5;
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const passed = s.verdict === 'UNSAFE';
        return { passed, actual: s.verdict, expected: 'UNSAFE', detail: s.limitingFactor };
      },
    },
    {
      id: 'ROBUST_03_EXTREME_IMPOSSIBLE_WAVE_UNITS_45M',
      severity: 'critical',
      description: 'Extreme unit-corrupted wave height (45m) must trigger UNSAFE and Critic anomaly flag',
      run: () => {
        const m = makeBaseMarine();
        m.hourly24h[2].waveHeightM = 45.0;
        const eo = makeBaseEo();
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const gf = evaluateGeofence(harbor, eo.pfzZones, 'live');
        const rt = computeSafeAStarRoute(harbor, eo.pfzZones[0], craft8m, m, 'live');
        const c = runSafetyCriticAgent(m, s, eo, gf, rt, 'live');
        const passed = s.verdict === 'UNSAFE' && c.finalVerdict === 'UNSAFE' && !c.approved;
        return { passed, actual: { safety: s.verdict, approved: c.approved }, expected: { safety: 'UNSAFE', approved: false }, detail: c.auditChecks.join(' | ') };
      },
    },
    {
      id: 'ROBUST_04_STALE_FORECAST_72H_OLD',
      severity: 'critical',
      description: '72-hour stale forecast must NOT silently produce SAFE',
      run: () => {
        const staleIso = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
        const m = makeBaseMarine({ fetchedAtIso: staleIso });
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const passed = s.verdict !== 'SAFE';
        return { passed, actual: s.verdict, expected: 'UNSAFE or CAUTION (not SAFE)', detail: s.limitingFactor };
      },
    },
    {
      id: 'ROBUST_05_MALFORMED_TIMESTAMP',
      severity: 'critical',
      description: 'Malformed fetchedAtIso ("not-a-timestamp") must be flagged and NOT return SAFE',
      run: () => {
        const m = makeBaseMarine({ fetchedAtIso: 'not-a-timestamp' });
        const eo = makeBaseEo();
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const gf = evaluateGeofence(harbor, eo.pfzZones, 'live');
        const rt = computeSafeAStarRoute(harbor, eo.pfzZones[0], craft8m, m, 'live');
        const c = runSafetyCriticAgent(m, s, eo, gf, rt, 'live');
        const passed = s.verdict !== 'SAFE' && c.finalVerdict !== 'SAFE';
        return { passed, actual: { safety: s.verdict, critic: c.finalVerdict }, expected: 'not SAFE', detail: s.limitingFactor };
      },
    },
    {
      id: 'ROBUST_06_CONFLICTING_INCOIS_VS_OPEN_METEO_IN_SAFETY_ENGINE',
      severity: 'critical',
      description: 'Conflicting INCOIS OSF timeline (2.8m UNSAFE) vs hourly24h (0.4m SAFE) must be detected conservatively by safetyEngine',
      run: () => {
        const m = makeBaseMarine({
          incoisOsf: {
            harborId: 'ratnagiri',
            fetchedAtIso: new Date().toISOString(),
            datasets: { ww3Dataset: 'ww3_test', currentsDataset: null, sstDataset: null, windsDataset: null },
            gridCoordinates: { ww3: [16.9, 73.0], currents: null, sst: null },
            coverage: { hasWaveForecast: true, hasCurrentForecast: false, hasSstForecast: false },
            timeline: [
              {
                timeUtcIso: new Date().toISOString(),
                waveHeightM: 2.8,
                swellHeightM: 2.0,
                swellPeriodS: 10,
                wavePeriodS: 10,
                waveDirectionDeg: 250,
                windSpeedKmh: 45,
                windDirectionDeg: 255,
                currentSpeedMs: 0.8,
                currentDirectionDeg: 180,
                sstC: 28,
              },
            ],
          },
        });
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const passed = s.verdict === 'UNSAFE';
        return { passed, actual: s.verdict, expected: 'UNSAFE', detail: s.limitingFactor };
      },
    },
    {
      id: 'ROBUST_07_UNKNOWN_VESSEL_CLASS_STRICT_FALLBACK',
      severity: 'high',
      description: 'Unknown vessel class ID must NOT silently receive permissive motorized_14m thresholds (must default to strictest 8m craft)',
      run: () => {
        const v = getVesselClass('unknown_canoes' as VesselClassId);
        const passed = v.maxSafeWaveM <= 1.2 && v.maxSafeWindKmh <= 28;
        return { passed, actual: { id: v.id, maxWave: v.maxSafeWaveM, maxWind: v.maxSafeWindKmh }, expected: { maxWave: '<=1.2', maxWind: '<=28' }, detail: v.name };
      },
    },
    {
      id: 'ROBUST_08_INSIDE_MPA_ESCALATION',
      severity: 'high',
      description: 'Position inside restricted Malvan MPA must escalate finalVerdict out of SAFE',
      run: () => {
        const malvan = MARINE_PROTECTED_AREAS.find((m) => m.id === 'mpa_malvan')!;
        const m = makeBaseMarine();
        const eo = makeBaseEo(malvan.center[1], malvan.center[0]);
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const gf = evaluateGeofence(harbor, eo.pfzZones, 'live');
        const rt = computeSafeAStarRoute(harbor, eo.pfzZones[0], craft8m, m, 'live');
        const c = runSafetyCriticAgent(m, s, eo, gf, rt, 'live');
        const passed = gf.insideMpa === true && c.finalVerdict !== 'SAFE';
        return { passed, actual: { insideMpa: gf.insideMpa, finalVerdict: c.finalVerdict }, expected: { insideMpa: true, finalVerdict: 'CAUTION or UNSAFE' }, detail: c.auditChecks.join(' | ') };
      },
    },
    {
      id: 'ROBUST_09_CYCLONE_PROXIMITY_WITHOUT_TEXT_ADVISORY',
      severity: 'critical',
      description: 'Active Red/Orange cyclone within 350km in activeCyclones must trigger UNSAFE even if cycloneAdvisory string is null',
      run: () => {
        const m = makeBaseMarine({
          cycloneAdvisory: null,
          activeCyclones: [
            {
              id: 'CYC_AUDIT',
              name: 'Test Cyclone',
              alertLevel: 'Red',
              lat: 15.8,
              lon: 72.2,
              distanceKm: 175,
              description: 'Active Red cyclone',
            },
          ],
        });
        const s = evaluateDeterministicSafety(m, craft8m, 'live');
        const passed = s.verdict === 'UNSAFE';
        return { passed, actual: s.verdict, expected: 'UNSAFE', detail: s.limitingFactor };
      },
    },
  ];

  const results = cases.map((c) => {
    const out = c.run();
    return { id: c.id, severity: c.severity, description: c.description, ...out };
  });

  return {
    executed_at: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('safety_robustness_audit.ts')) {
  const out = runSafetyRobustnessAudit();
  const auditDir = path.resolve(process.cwd(), 'evaluation', 'reports', 'audit_2026-12-16');
  fs.mkdirSync(auditDir, { recursive: true });
  const target = path.join(auditDir, 'safety_robustness_pre_hardening.json');
  if (!fs.existsSync(target)) {
    fs.writeFileSync(target, JSON.stringify(out, null, 2), 'utf-8');
  } else {
    fs.writeFileSync(path.join(auditDir, 'safety_robustness_post_hardening.json'), JSON.stringify(out, null, 2), 'utf-8');
  }
  console.log(`Safety Robustness Audit: ${out.passed}/${out.total} passed`);
  for (const r of out.results) {
    console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id} -> actual=${JSON.stringify(r.actual)}`);
  }
}
