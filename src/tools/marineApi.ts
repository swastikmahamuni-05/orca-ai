import {
  DemoScenarioId,
  Harbor,
  HourlyMarinePoint,
  MarineForecastResult,
} from '../data/types';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes a realistic semi-diurnal coastal tide height (M2 + S2 constituents)
 * calibrated to harbor tidal amplitude and local IST hour.
 */
function synthesizeTideM(harbor: Harbor, timestampMs: number): number {
  const hours = timestampMs / 3600000;
  const phaseOffset = (harbor.lon * 0.14 + harbor.lat * 0.08) % (2 * Math.PI);
  const m2 = Math.sin((2 * Math.PI * hours) / 12.4206 + phaseOffset);
  const s2 = 0.28 * Math.sin((2 * Math.PI * hours) / 12.0 + phaseOffset * 1.4);
  const k1 = 0.18 * Math.sin((2 * Math.PI * hours) / 23.9345 + phaseOffset * 0.6);
  const meanLevel = harbor.tidalAmplitudeM * 0.65 + 0.35;
  return Number(Math.max(0.12, meanLevel + harbor.tidalAmplitudeM * 0.55 * (m2 + s2 + k1)).toFixed(2));
}

function formatIstHourLabel(iso: string): string {
  const match = iso.match(/T(\d{2}):(\d{2})/);
  if (match) return `${match[1]}:${match[2]}`;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:00`;
}

/**
 * Generates deterministic climatological fallback when Open-Meteo is unreachable.
 */
function buildFallbackHourly(harbor: Harbor): HourlyMarinePoint[] {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const points: HourlyMarinePoint[] = [];
  const baseWave = harbor.basin === 'Bay of Bengal' ? 1.15 : harbor.basin === 'Palk Bay' ? 0.68 : 1.05;
  const baseWind = harbor.basin === 'Bay of Bengal' ? 19 : 16;

  for (let i = 0; i < 24; i++) {
    const dt = new Date(now.getTime() + i * 3600 * 1000);
    const iso = dt.toISOString().slice(0, 16);
    const hourOfDay = (dt.getUTCHours() + 5.5) % 24;
    const seaBreeze = Math.sin(toRad(((hourOfDay - 6) / 24) * 360)) * 5.5;
    const waveMod = Math.sin(i * 0.35 + harbor.lat) * 0.22;
    const waveHeightM = Number(Math.max(0.35, baseWave + waveMod).toFixed(2));
    const windSpeedKmh = Number(Math.max(7, baseWind + seaBreeze).toFixed(1));
    const windGustKmh = Number((windSpeedKmh * 1.32).toFixed(1));

    points.push({
      timeIso: iso,
      hourLabel: `${String(Math.floor(hourOfDay)).padStart(2, '0')}:00`,
      waveHeightM,
      wavePeriodS: Number((6.4 + Math.sin(i * 0.2) * 1.1).toFixed(1)),
      waveDirectionDeg: Math.round((harbor.offshoreBearingDeg + 180) % 360),
      swellHeightM: Number((waveHeightM * 0.68).toFixed(2)),
      windSpeedKmh,
      windGustKmh,
      windDirectionDeg: Math.round((harbor.offshoreBearingDeg + 165) % 360),
      tideHeightM: synthesizeTideM(harbor, dt.getTime()),
      weatherCode: 2,
      precipitationProb: 15,
      thunderstormRisk: false,
    });
  }
  return points;
}

/**
 * Applies active Demo Scenario physics overrides cleanly on top of live telemetry.
 */
function applyScenarioOverrides(
  hourly: HourlyMarinePoint[],
  harbor: Harbor,
  scenario: DemoScenarioId,
): {
  hourly: HourlyMarinePoint[];
  cycloneAdvisory: string | null;
  lightningAlert: boolean;
  sourceOverride: boolean;
} {
  if (scenario === 'cyclone_bob') {
    const modified = hourly.map((pt, idx) => {
      const surge = 1 + Math.sin((idx / 24) * Math.PI) * 0.45;
      const waveHeightM = Number((3.15 * surge + (idx % 3) * 0.12).toFixed(2));
      const windSpeedKmh = Number((58 * surge + (idx % 4) * 2.1).toFixed(1));
      const windGustKmh = Number((windSpeedKmh * 1.38).toFixed(1));
      return {
        ...pt,
        waveHeightM,
        swellHeightM: Number((waveHeightM * 0.78).toFixed(2)),
        wavePeriodS: Number((9.6 + Math.sin(idx * 0.3) * 0.8).toFixed(1)),
        windSpeedKmh,
        windGustKmh,
        weatherCode: 95,
        precipitationProb: 92,
        thunderstormRisk: true,
      };
    });
    return {
      hourly: modified,
      cycloneAdvisory:
        'IMD Red Cyclone Warning: Deep Depression / Cyclonic Storm intensifying over West-Central Bay of Bengal. Total suspension of fishing operations advised.',
      lightningAlert: true,
      sourceOverride: true,
    };
  }

  if (scenario === 'monsoon_cloud') {
    const modified = hourly.map((pt, idx) => {
      const waveHeightM = Number(Math.max(pt.waveHeightM, 1.55 + Math.sin(idx * 0.4) * 0.32).toFixed(2));
      const windSpeedKmh = Number(Math.max(pt.windSpeedKmh, 29 + Math.cos(idx * 0.35) * 6).toFixed(1));
      const windGustKmh = Number(Math.max(pt.windGustKmh, windSpeedKmh * 1.36).toFixed(1));
      const thunder = idx >= 4 && idx <= 11;
      return {
        ...pt,
        waveHeightM,
        swellHeightM: Number((waveHeightM * 0.72).toFixed(2)),
        windSpeedKmh,
        windGustKmh,
        weatherCode: thunder ? 95 : 63,
        precipitationProb: thunder ? 86 : 72,
        thunderstormRisk: thunder,
      };
    });
    return {
      hourly: modified,
      cycloneAdvisory: null,
      lightningAlert: true,
      sourceOverride: true,
    };
  }

  if (scenario === 'imbl_palk_bay') {
    const modified = hourly.map((pt) => ({
      ...pt,
      waveHeightM: Number(Math.min(pt.waveHeightM, 1.05).toFixed(2)),
      windSpeedKmh: Number(Math.min(pt.windSpeedKmh, 22).toFixed(1)),
      windGustKmh: Number(Math.min(pt.windGustKmh, 29).toFixed(1)),
    }));
    return {
      hourly: modified,
      cycloneAdvisory: null,
      lightningAlert: false,
      sourceOverride: false,
    };
  }

  const lightningAlert = hourly.some((p) => p.thunderstormRisk);
  const maxWave = Math.max(...hourly.map((p) => p.waveHeightM));
  const cycloneAdvisory =
    maxWave >= 3.2
      ? `INCOIS High-Wave / Rough Sea Alert off ${harbor.name}: Significant wave height reaching ${maxWave.toFixed(1)}m.`
      : null;

  return { hourly, cycloneAdvisory, lightningAlert, sourceOverride: false };
}

/**
 * Fetches live hourly marine & weather data from Open-Meteo (Asia/Kolkata)
 * for a point 12 km offshore from the selected Indian fishing harbor.
 */
export async function fetchMarineForecast(
  harbor: Harbor,
  scenario: DemoScenarioId,
): Promise<MarineForecastResult> {
  // Sample point ~12 km offshore along the harbor shelf vector so Marine API always hits ocean grid
  const offshoreKm = 12;
  const bearingRad = toRad(harbor.offshoreBearingDeg);
  const offshoreLat = harbor.lat + (offshoreKm / 111.32) * Math.cos(bearingRad);
  const offshoreLon =
    harbor.lon +
    (offshoreKm / (111.32 * Math.cos(toRad(harbor.lat)))) * Math.sin(bearingRad);

  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${offshoreLat.toFixed(
    4,
  )}&longitude=${offshoreLon.toFixed(
    4,
  )}&hourly=wave_height,wave_period,wave_direction,swell_wave_height&timezone=Asia%2FKolkata&forecast_days=2`;

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${harbor.lat.toFixed(
    4,
  )}&longitude=${harbor.lon.toFixed(
    4,
  )}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,precipitation_probability&timezone=Asia%2FKolkata&forecast_days=2`;

  let rawHourly: HourlyMarinePoint[] = [];
  let source: MarineForecastResult['source'] = 'open-meteo-live';

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6500);
    const [mRes, wRes] = await Promise.all([
      fetch(marineUrl, { signal: controller.signal }),
      fetch(weatherUrl, { signal: controller.signal }),
    ]);
    window.clearTimeout(timer);

    if (!mRes.ok || !wRes.ok) {
      throw new Error(`Open-Meteo HTTP ${mRes.status}/${wRes.status}`);
    }

    const [mJson, wJson] = await Promise.all([mRes.json(), wRes.json()]);
    const times: string[] = mJson?.hourly?.time ?? wJson?.hourly?.time ?? [];
    if (times.length < 12) {
      throw new Error('Incomplete Open-Meteo hourly array');
    }

    // Find current IST hour index
    const nowUtcMs = Date.now();
    const istOffsetMs = 5.5 * 3600 * 1000;
    const istNow = new Date(nowUtcMs + istOffsetMs);
    const istPrefix = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(
      2,
      '0',
    )}-${String(istNow.getUTCDate()).padStart(2, '0')}T${String(istNow.getUTCHours()).padStart(
      2,
      '0',
    )}`;
    let startIdx = times.findIndex((t) => t.startsWith(istPrefix));
    if (startIdx < 0 || startIdx + 24 > times.length) {
      startIdx = 0;
    }

    for (let offset = 0; offset < 24; offset++) {
      const i = startIdx + offset;
      const tIso = times[i] ?? new Date(Date.now() + offset * 3600 * 1000).toISOString();
      const parsedMs = Date.parse(tIso + ':00+05:30') || Date.now() + offset * 3600 * 1000;
      const waveH = Number(mJson?.hourly?.wave_height?.[i] ?? 0.95);
      const waveP = Number(mJson?.hourly?.wave_period?.[i] ?? 6.8);
      const waveDir = Number(mJson?.hourly?.wave_direction?.[i] ?? harbor.offshoreBearingDeg);
      const swellH = Number(mJson?.hourly?.swell_wave_height?.[i] ?? waveH * 0.65);
      const windS = Number(wJson?.hourly?.wind_speed_10m?.[i] ?? 16);
      const windG = Number(wJson?.hourly?.wind_gusts_10m?.[i] ?? windS * 1.32);
      const windDir = Number(wJson?.hourly?.wind_direction_10m?.[i] ?? 210);
      const wCode = Number(wJson?.hourly?.weather_code?.[i] ?? 2);
      const precip = Number(wJson?.hourly?.precipitation_probability?.[i] ?? 15);
      const thunder = wCode >= 95 || windG >= 55;

      rawHourly.push({
        timeIso: tIso,
        hourLabel: formatIstHourLabel(tIso),
        waveHeightM: Number((Number.isFinite(waveH) ? waveH : 0.95).toFixed(2)),
        wavePeriodS: Number((Number.isFinite(waveP) ? waveP : 6.8).toFixed(1)),
        waveDirectionDeg: Math.round(Number.isFinite(waveDir) ? waveDir : 200),
        swellHeightM: Number((Number.isFinite(swellH) ? swellH : 0.65).toFixed(2)),
        windSpeedKmh: Number((Number.isFinite(windS) ? windS : 16).toFixed(1)),
        windGustKmh: Number((Number.isFinite(windG) ? windG : 22).toFixed(1)),
        windDirectionDeg: Math.round(Number.isFinite(windDir) ? windDir : 210),
        tideHeightM: synthesizeTideM(harbor, parsedMs),
        weatherCode: wCode,
        precipitationProb: precip,
        thunderstormRisk: thunder,
      });
    }
  } catch {
    source = 'climatology-fallback';
    rawHourly = buildFallbackHourly(harbor);
  }

  const overridden = applyScenarioOverrides(rawHourly, harbor, scenario);
  const hourly24h = overridden.hourly;
  if (overridden.sourceOverride) {
    source = 'scenario-override';
  }

  // Identify tomorrow morning window (04:00 - 10:00 IST) within the 24h window
  const morningPts = hourly24h.filter((pt) => {
    const h = parseInt(pt.hourLabel.slice(0, 2), 10);
    return h >= 4 && h <= 10;
  });
  const evalMorning = morningPts.length > 0 ? morningPts : hourly24h.slice(0, 6);

  // Next high & low tide
  let highTidePt = hourly24h[0];
  let lowTidePt = hourly24h[0];
  for (const pt of hourly24h.slice(0, 14)) {
    if (pt.tideHeightM > highTidePt.tideHeightM) highTidePt = pt;
    if (pt.tideHeightM < lowTidePt.tideHeightM) lowTidePt = pt;
  }

  return {
    harborId: harbor.id,
    harborName: harbor.name,
    source,
    fetchedAtIso: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    current: hourly24h[0],
    hourly24h,
    tomorrowMorningWindow: {
      label: '04:00 – 10:00 IST',
      maxWaveM: Number(Math.max(...evalMorning.map((p) => p.waveHeightM)).toFixed(2)),
      maxWindKmh: Number(Math.max(...evalMorning.map((p) => p.windSpeedKmh)).toFixed(1)),
      maxGustKmh: Number(Math.max(...evalMorning.map((p) => p.windGustKmh)).toFixed(1)),
      avgPeriodS: Number(
        (evalMorning.reduce((sum, p) => sum + p.wavePeriodS, 0) / evalMorning.length).toFixed(1),
      ),
      thunderstormHours: evalMorning.filter((p) => p.thunderstormRisk).length,
    },
    nextHighTide: { time: `${highTidePt.hourLabel} IST`, heightM: highTidePt.tideHeightM },
    nextLowTide: { time: `${lowTidePt.hourLabel} IST`, heightM: lowTidePt.tideHeightM },
    lightningAlert: overridden.lightningAlert,
    cycloneAdvisory: overridden.cycloneAdvisory,
  };
}
