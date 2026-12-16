import fs from 'fs';
import path from 'path';
import { runSafetyCriticAgent } from '../../src/agents/critic';
import { getHarborById } from '../../src/data/harbors';
import { getVesselClass } from '../../src/data/vessels';
import { EoOceanResult, GeofenceResult, MarineForecastResult, PFZZone, SafetyAssessment } from '../../src/data/types';
import { computeSafeAStarRoute } from '../../src/tools/astarRouter';

export interface AStarTestCaseResult {
  id: string;
  description: string;
  passed: boolean;
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
  error?: string;
}

function makeBaseMarine(nowIso: string, overrides?: Partial<MarineForecastResult>): MarineForecastResult {
  const pt = {
    timeIso: nowIso.slice(0, 16),
    hourLabel: '06:00',
    dayHourLabel: '16 Dec 06:00',
    waveHeightM: 0.5,
    wavePeriodS: 8,
    waveDirectionDeg: 255,
    swellHeightM: 0.35,
    windSpeedKmh: 12,
    windGustKmh: 16,
    windDirectionDeg: 260,
    currentSpeedMs: 0.3,
    currentDirectionDeg: 185,
    sstC: 28.2,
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
    current: pt,
    hourly24h: Array.from({ length: 24 }, () => ({ ...pt })),
    hourly120h: Array.from({ length: 24 }, () => ({ ...pt })),
    incoisOsf: null,
    tideSourceNote: 'Astronomical constituent estimate',
    tomorrowMorningWindow: {
      label: '04:00 - 10:00 IST',
      maxWaveM: 0.5,
      maxWindKmh: 12,
      maxGustKmh: 16,
      avgPeriodS: 8,
      thunderstormHours: 0,
    },
    nextHighTide: { time: '09:00 IST', heightM: 1.8 },
    nextLowTide: { time: '15:00 IST', heightM: 0.5 },
    lightningAlert: false,
    cycloneAdvisory: null,
    activeCyclones: [],
    ...overrides,
  };
}

function makeTargetPfz(lat: number, lon: number, id = 'test_pfz_1'): PFZZone {
  return {
    id,
    rank: 1,
    name: 'Test Shelf Zone',
    lat,
    lon,
    distanceKm: 24,
    distanceNm: 13,
    bearingDeg: 255,
    bearingCompass: 'WSW',
    sstC: 28.2,
    sstGradientCPer10Km: 0.3,
    chlorophyllMgM3: 1.1,
    depthM: 45,
    confidencePct: 80,
    targetSpecies: ['Indian Mackerel'],
    sensorSource: 'Test',
    cloudCoverPct: 15,
    hazardOverlap: false,
    hazardNote: null,
  };
}

function makeSafeAssess(): SafetyAssessment {
  return {
    verdict: 'SAFE',
    vesselId: 'country_craft_8m',
    vesselName: 'Country Craft (8m)',
    vesselWaveLimitM: 1.2,
    vesselWindLimitKmh: 28,
    peakWave24hM: 0.5,
    peakWind24hKmh: 12,
    peakGust24hKmh: 16,
    limitingFactor: 'Within envelope',
    recommendedWindow: '06:00 - 12:00 IST',
    deterministicRulesTriggered: ['RULE_ENVELOPE_CLEAR'],
    overriddenByHazard: false,
  };
}

function makeCleanGeofence(nearestMpaDist = 95): GeofenceResult {
  return {
    nearestImblName: 'India–Sri Lanka IMBL',
    nearestImblDistanceKm: 880,
    nearestImblPoint: [79.3, 9.2],
    nearestMpaName: 'Malvan Marine Sanctuary (Maharashtra)',
    nearestMpaDistanceKm: nearestMpaDist,
    insideMpa: false,
    alerts: [],
  };
}

function makeCleanEo(nowIso: string, pfz: PFZZone): EoOceanResult {
  return {
    harborId: 'ratnagiri',
    satellitePassIso: nowIso,
    cloudCoverPct: 15,
    opticalDegraded: false,
    sensorFallbackNote: null,
    pfzZones: [pfz],
    causalSeries30d: [],
    causalSummary: {
      meanSstAnomalyC: 0.1,
      meanChlChangePct: null,
      upwellingIndex: 'Normal',
      primaryDriver: 'Test',
      ecologicalMechanism: 'Test',
    },
  };
}

export function runAStarClosureTests(): {
  executed_at: string;
  total: number;
  passed: number;
  failed: number;
  results: AStarTestCaseResult[];
} {
  const nowIso = '2026-12-16T08:00:00.000Z';
  const refMs = Date.parse(nowIso);
  const ratnagiri = getHarborById('ratnagiri');
  const vessel = getVesselClass('country_craft_8m');
  const marine = makeBaseMarine(nowIso);
  const results: AStarTestCaseResult[] = [];

  // 1. Normal reachable corridor
  {
    const pfz = makeTargetPfz(16.92, 72.95);
    const route = computeSafeAStarRoute(ratnagiri, pfz, vessel, marine, 'live');
    const critic = runSafetyCriticAgent(
      marine,
      makeSafeAssess(),
      makeCleanEo(nowIso, pfz),
      makeCleanGeofence(),
      route,
      'live',
      refMs,
    );
    const ok =
      route.reachedDestination === true &&
      route.isFallbackRoute === false &&
      route.routeBlockedByHazard === false &&
      route.geojson.properties.status === 'SAFE_CORRIDOR' &&
      critic.finalVerdict === 'SAFE' &&
      critic.approved === true;
    results.push({
      id: 'ASTAR_01_REACHABLE_SAFE_CORRIDOR',
      description: 'Valid reachable offshore target establishes SAFE_CORRIDOR and passes Critic',
      passed: ok,
      expected: { reachedDestination: true, isFallbackRoute: false, routeBlockedByHazard: false, status: 'SAFE_CORRIDOR', criticVerdict: 'SAFE' },
      actual: { reachedDestination: route.reachedDestination, isFallbackRoute: route.isFallbackRoute, routeBlockedByHazard: route.routeBlockedByHazard, status: route.geojson.properties.status, criticVerdict: critic.finalVerdict },
    });
  }

  // 2. Unreachable destination due to complete hazard wall
  {
    const pfz = makeTargetPfz(16.88, 72.92);
    const route = computeSafeAStarRoute(ratnagiri, pfz, vessel, marine, 'live', {
      isCellImpassable: (lon) => lon < 73.12 && lon > 73.02,
    });
    const critic = runSafetyCriticAgent(
      marine,
      makeSafeAssess(),
      makeCleanEo(nowIso, pfz),
      makeCleanGeofence(),
      route,
      'live',
      refMs,
    );
    const ok =
      route.reachedDestination === false &&
      route.isFallbackRoute === true &&
      route.routeBlockedByHazard === true &&
      route.geojson.properties.status === 'FALLBACK_UNVERIFIED_HAZARD' &&
      route.geojson.properties.isFallbackRoute === true &&
      route.safetyScorePct <= 15 &&
      critic.approved === false &&
      critic.finalVerdict === 'UNSAFE';
    results.push({
      id: 'ASTAR_02_UNREACHABLE_BARRIER_WALL',
      description: 'Unreachable destination behind impassable hazard barrier marks fallback route blocked and refuses SAFE',
      passed: ok,
      expected: { reachedDestination: false, isFallbackRoute: true, routeBlockedByHazard: true, status: 'FALLBACK_UNVERIFIED_HAZARD', criticApproved: false, criticVerdict: 'UNSAFE' },
      actual: { reachedDestination: route.reachedDestination, isFallbackRoute: route.isFallbackRoute, routeBlockedByHazard: route.routeBlockedByHazard, status: route.geojson.properties.status, safetyScorePct: route.safetyScorePct, criticApproved: critic.approved, criticVerdict: critic.finalVerdict },
    });
  }

  // 3. Node exploration budget exhausted (!reached)
  {
    const pfz = makeTargetPfz(16.75, 72.75);
    const route = computeSafeAStarRoute(ratnagiri, pfz, vessel, marine, 'live', { maxNodes: 2 });
    const critic = runSafetyCriticAgent(
      marine,
      makeSafeAssess(),
      makeCleanEo(nowIso, pfz),
      makeCleanGeofence(),
      route,
      'live',
      refMs,
    );
    const ok =
      route.reachedDestination === false &&
      route.isFallbackRoute === true &&
      route.routeBlockedByHazard === true &&
      Boolean(route.fallbackReason) &&
      critic.approved === false &&
      critic.finalVerdict !== 'SAFE';
    results.push({
      id: 'ASTAR_03_NODE_BUDGET_EXHAUSTED_FALLBACK',
      description: 'Search termination before goal (maxNodes=2) marks fallback routeBlockedByHazard=true and blocks SAFE',
      passed: ok,
      expected: { reachedDestination: false, isFallbackRoute: true, routeBlockedByHazard: true, criticApproved: false, criticVerdictNotSafe: true },
      actual: { reachedDestination: route.reachedDestination, isFallbackRoute: route.isFallbackRoute, routeBlockedByHazard: route.routeBlockedByHazard, nodesExplored: route.nodesExplored, criticApproved: critic.approved, criticVerdict: critic.finalVerdict },
    });
  }

  // 4. Cyclone-blocked sea route (both scenario flag & activeCyclones proximity)
  {
    const pfz = makeTargetPfz(16.90, 72.92);
    const cycRoute = computeSafeAStarRoute(ratnagiri, pfz, vessel, marine, 'cyclone_bob');
    const liveCycMarine = makeBaseMarine(nowIso, {
      activeCyclones: [
        {
          id: 'CYC_ARAB_1',
          name: 'Arabian Sea Depression',
          alertLevel: 'Red',
          lat: 16.5,
          lon: 72.0,
          distanceKm: 145,
          description: 'Red cyclone alert',
        },
      ],
    });
    const liveCycRoute = computeSafeAStarRoute(ratnagiri, pfz, vessel, liveCycMarine, 'live');
    const ok =
      cycRoute.routeBlockedByHazard === true &&
      cycRoute.geojson.properties.status === 'SUSPENDED_HAZARD' &&
      liveCycRoute.routeBlockedByHazard === true &&
      liveCycRoute.geojson.properties.status === 'SUSPENDED_HAZARD';
    results.push({
      id: 'ASTAR_04_CYCLONE_BLOCKED_ROUTES',
      description: 'Active Red/close cyclone or cyclone scenario marks route SUSPENDED_HAZARD with routeBlockedByHazard=true',
      passed: ok,
      expected: { cycBlocked: true, cycStatus: 'SUSPENDED_HAZARD', liveCycBlocked: true },
      actual: { cycBlocked: cycRoute.routeBlockedByHazard, cycStatus: cycRoute.geojson.properties.status, liveCycBlocked: liveCycRoute.routeBlockedByHazard, liveCycStatus: liveCycRoute.geojson.properties.status },
    });
  }

  // 5. Invalid / NaN destination coordinates
  {
    const badPfz = makeTargetPfz(Number.NaN, 195);
    const route = computeSafeAStarRoute(ratnagiri, badPfz, vessel, marine, 'live');
    const allFinite = route.waypoints.every((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
    const ok =
      route.reachedDestination === false &&
      route.isFallbackRoute === true &&
      route.routeBlockedByHazard === true &&
      route.safetyScorePct === 0 &&
      route.geojson.properties.status === 'FALLBACK_UNVERIFIED_HAZARD' &&
      allFinite;
    results.push({
      id: 'ASTAR_05_INVALID_DESTINATION_COORDINATES',
      description: 'Non-finite or out-of-range coordinates return blocked fallback with finite geometry and safetyScorePct=0',
      passed: ok,
      expected: { reachedDestination: false, isFallbackRoute: true, routeBlockedByHazard: true, safetyScorePct: 0, allFinite: true },
      actual: { reachedDestination: route.reachedDestination, isFallbackRoute: route.isFallbackRoute, routeBlockedByHazard: route.routeBlockedByHazard, safetyScorePct: route.safetyScorePct, allFinite },
    });
  }

  // 6. Strict MPA zone destination impossible under strictImpassableZones
  {
    const mpaPfz = makeTargetPfz(16.05, 73.44);
    const route = computeSafeAStarRoute(ratnagiri, mpaPfz, vessel, marine, 'live', {
      strictImpassableZones: true,
    });
    const critic = runSafetyCriticAgent(
      marine,
      makeSafeAssess(),
      makeCleanEo(nowIso, mpaPfz),
      { ...makeCleanGeofence(0), insideMpa: true },
      route,
      'live',
      refMs,
    );
    const ok =
      route.reachedDestination === false &&
      route.isFallbackRoute === true &&
      route.routeBlockedByHazard === true &&
      critic.approved === false &&
      critic.finalVerdict !== 'SAFE';
    results.push({
      id: 'ASTAR_06_STRICT_MPA_GOAL_UNREACHABLE',
      description: 'Target inside strict impassable MPA marks routeBlockedByHazard=true and isFallbackRoute=true',
      passed: ok,
      expected: { reachedDestination: false, isFallbackRoute: true, routeBlockedByHazard: true, criticApproved: false },
      actual: { reachedDestination: route.reachedDestination, isFallbackRoute: route.isFallbackRoute, routeBlockedByHazard: route.routeBlockedByHazard, criticVerdict: critic.finalVerdict, criticApproved: critic.approved },
    });
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    executed_at: new Date().toISOString(),
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('astar_closure_tests.ts')) {
  const out = runAStarClosureTests();
  const reportPath = path.resolve(
    process.cwd(),
    'evaluation',
    'reports',
    'p0_closure_2026-12-16',
    'astar_closure_tests.json',
  );
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(out, null, 2), 'utf-8');
  console.log(`A* Closure Regression Tests: ${out.passed}/${out.total} passed`);
  for (const r of out.results) {
    console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id}`);
  }
  if (out.failed > 0) process.exit(1);
}
