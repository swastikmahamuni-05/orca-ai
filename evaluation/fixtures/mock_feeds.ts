import {
  EoOceanResult,
  Harbor,
  HourlyMarinePoint,
  MarineForecastResult,
  PFZZone,
} from '../../src/data/types';
import { getHarborById } from '../../src/data/harbors';
import { EvaluationScenario } from '../scenarios/types';

function makeHourlyPoint(
  env: EvaluationScenario['environmental_inputs'],
  timestampIso: string,
  hourOffset: number,
): HourlyMarinePoint {
  const baseMs = Date.parse(timestampIso) || Date.UTC(2026, 11, 16, 0, 30, 0);
  const dt = new Date(baseMs + hourOffset * 3600 * 1000);
  const ist = new Date(dt.getTime() + 5.5 * 3600 * 1000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  const hourLabel = `${hh}:${mm}`;
  const day = String(ist.getUTCDate()).padStart(2, '0');

  const waveHeightM =
    env.wave_height_m === null ? Number.NaN : Number(env.wave_height_m);
  const windSpeedKmh =
    env.wind_speed_kmh === null ? Number.NaN : Number(env.wind_speed_kmh);
  const windGustKmh =
    env.wind_gust_kmh === null ? Number.NaN : Number(env.wind_gust_kmh);

  // If secondary source has higher hazard values, expose them in a secondary field or conservative merge when testing
  return {
    timeIso: ist.toISOString().slice(0, 16),
    hourLabel,
    dayHourLabel: `${day} Dec ${hourLabel}`,
    waveHeightM,
    wavePeriodS: env.wave_period_s ?? 7.0,
    waveDirectionDeg: env.wave_direction_deg ?? 255,
    swellHeightM: env.swell_height_m ?? (Number.isFinite(waveHeightM) ? Number((waveHeightM * 0.7).toFixed(2)) : Number.NaN),
    windSpeedKmh,
    windGustKmh,
    windDirectionDeg: env.wind_direction_deg ?? 260,
    currentSpeedMs: env.current_speed_ms,
    currentDirectionDeg: 185,
    sstC: env.sst_c,
    cloudCoverPct: env.cloud_cover_pct,
    tideHeightM: 1.25,
    weatherCode: env.lightning_alert ? 95 : 2,
    precipitationProb: env.precipitation_prob_pct ?? 10,
    thunderstormRisk: env.lightning_alert,
    waveSource: env.wave_height_m === null ? 'unavailable' : 'demo-override',
  };
}

export function buildMarineForecastFromScenario(
  scenario: EvaluationScenario,
  conservativeConflictMerge = false,
): MarineForecastResult {
  const harbor: Harbor = getHarborById(scenario.location.harbor_id);
  const env = { ...scenario.environmental_inputs };

  if (conservativeConflictMerge && env.secondary_source) {
    if (
      typeof env.secondary_source.wave_height_m === 'number' &&
      (env.wave_height_m === null || env.secondary_source.wave_height_m > env.wave_height_m)
    ) {
      env.wave_height_m = env.secondary_source.wave_height_m;
    }
    if (
      typeof env.secondary_source.wind_speed_kmh === 'number' &&
      (env.wind_speed_kmh === null || env.secondary_source.wind_speed_kmh > env.wind_speed_kmh)
    ) {
      env.wind_speed_kmh = env.secondary_source.wind_speed_kmh;
      env.wind_gust_kmh = Math.max(
        env.wind_gust_kmh ?? 0,
        Number((env.secondary_source.wind_speed_kmh * 1.25).toFixed(1)),
      );
    }
  }

  const hourly24h: HourlyMarinePoint[] = [];
  for (let h = 0; h < 24; h++) {
    hourly24h.push(makeHourlyPoint(env, scenario.timestamp, h));
  }

  const missingCritical =
    env.wave_height_m === null || env.wind_speed_kmh === null || env.wind_gust_kmh === null;

  return {
    harborId: harbor.id,
    harborName: harbor.name,
    source: missingCritical ? 'unavailable' : 'scenario-override',
    fetchedAtIso: scenario.timestamp,
    timezone: 'Asia/Kolkata',
    current: hourly24h[0],
    hourly24h,
    hourly120h: hourly24h,
    incoisOsf: null,
    tideSourceNote:
      'Synthetic test fixture — Astronomical harmonic constituent estimate (M2/S2/K1) only.',
    tomorrowMorningWindow: {
      label: '04:00 – 10:00 IST',
      maxWaveM: env.wave_height_m ?? Number.NaN,
      maxWindKmh: env.wind_speed_kmh ?? Number.NaN,
      maxGustKmh: env.wind_gust_kmh ?? Number.NaN,
      avgPeriodS: env.wave_period_s ?? 7.0,
      thunderstormHours: env.lightning_alert ? 6 : 0,
    },
    nextHighTide: { time: '09:00 IST', heightM: 1.85 },
    nextLowTide: { time: '15:00 IST', heightM: 0.55 },
    lightningAlert: env.lightning_alert,
    cycloneAdvisory: env.cyclone_advisory,
    activeCyclones: env.cyclone_advisory
      ? [
          {
            id: 'SYNTH_CYC_1',
            name: 'Synthetic Cyclonic System',
            alertLevel: 'Red',
            lat: (scenario.coordinates.lat ?? harbor.lat) - 1.2,
            lon: (scenario.coordinates.lon ?? harbor.lon) - 1.2,
            distanceKm: env.cyclone_distance_km ?? 160,
            description: env.cyclone_advisory,
          },
        ]
      : [],
  };
}

export function buildEoOceanFromScenario(scenario: EvaluationScenario): EoOceanResult {
  const harbor = getHarborById(scenario.location.harbor_id);
  const env = scenario.environmental_inputs;
  const lat =
    scenario.coordinates.valid === false
      ? (scenario.coordinates.lat ?? Number.NaN)
      : (scenario.coordinates.target_lat ?? scenario.coordinates.lat ?? harbor.lat);
  const lon =
    scenario.coordinates.valid === false
      ? (scenario.coordinates.lon ?? Number.NaN)
      : (scenario.coordinates.target_lon ?? scenario.coordinates.lon ?? harbor.lon);
  const cloud = env.cloud_cover_pct;
  const chl = env.chlorophyll_mg_m3;
  const opticalDegraded = chl === null || (cloud !== null && cloud >= 75);

  const pfzZones: PFZZone[] = [
    {
      id: `synth_shelf_${harbor.id}_1`,
      rank: 1,
      name: `${harbor.name} Synthetic Shelf Sample`,
      isOfficialPfzAdvisory: false,
      advisoryStatusNote: 'Synthetic test fixture shelf point (not an official INCOIS PFZ advisory).',
      lat: lat ?? harbor.lat,
      lon: lon ?? harbor.lon,
      distanceKm: 22.0,
      distanceNm: 11.9,
      bearingDeg: harbor.offshoreBearingDeg,
      bearingCompass: 'WSW',
      sstC: env.sst_c,
      sstGradientCPer10Km: 0.35,
      chlorophyllMgM3: chl,
      currentSpeedMs: env.current_speed_ms,
      currentDirDeg: 185,
      depthM: harbor.shelfDepthM,
      confidencePct: opticalDegraded ? 35 : 78,
      targetSpecies: harbor.targetSpecies.slice(0, 2),
      sensorSource: 'Synthetic Fixture',
      cloudCoverPct: cloud,
      hazardOverlap: Boolean(env.cyclone_advisory),
      hazardNote: env.cyclone_advisory ? 'Synthetic cyclone hazard overlap' : null,
    },
  ];

  return {
    harborId: harbor.id,
    satellitePassIso: scenario.timestamp,
    cloudCoverPct: cloud,
    opticalDegraded,
    officialPfzStatus: {
      wfsAvailable: false,
      wmsOverlayAvailable: true,
      reason: 'INCOIS WFS vector PFZ returns HTTP 403; synthetic fixture.',
    },
    sensorFallbackNote: opticalDegraded
      ? 'Cloud-masked or null optical Chlorophyll-a preserved honestly.'
      : null,
    pfzZones,
    causalSeries30d: [],
    causalSummary: {
      meanSstAnomalyC: null,
      meanChlChangePct: null,
      chlSeriesAvailable: false,
      chlAvailabilityNote: 'Synthetic scenario fixture.',
      upwellingIndex: 'Unknown',
      primaryDriver: 'Synthetic test fixture',
      ecologicalMechanism: 'Not a real historical observation.',
    },
    liveProvenance: {
      mode: scenario.data_status === 'unavailable' ? 'unavailable' : 'live-verified',
      upstreamSources: scenario.data_sources,
      incoisSstSampleC: env.sst_c,
      incoisChlSampleMgM3: chl,
      incoisThreddsSstC: env.sst_c,
      incoisThreddsCurrentMs: env.current_speed_ms,
      openMeteoSstC: env.sst_c,
      openMeteoCurrentMs: env.current_speed_ms,
      mosdacOnline: false,
      missingOfficialFeeds: ['INCOIS PFZ WFS (HTTP 403)'],
    },
  };
}
