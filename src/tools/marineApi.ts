import {
  CycloneFeature,
  DemoScenarioId,
  Harbor,
  HourlyMarinePoint,
  IncoisOsfBundle,
  IncoisOsfTimelinePoint,
  MarineForecastResult,
} from '../data/types';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Astronomical harmonic tide constituent estimate (M2 + S2 + K1) calibrated to harbor amplitude.
 * Explicitly labeled as a harmonic estimate (not official Survey of India / INCOIS tide gauge JSON).
 */
function estimateHarmonicTideM(harbor: Harbor, timestampMs: number): number {
  const hours = timestampMs / 3600000;
  const phaseOffset = (harbor.lon * 0.14 + harbor.lat * 0.08) % (2 * Math.PI);
  const m2 = Math.sin((2 * Math.PI * hours) / 12.4206 + phaseOffset);
  const s2 = 0.28 * Math.sin((2 * Math.PI * hours) / 12.0 + phaseOffset * 1.4);
  const k1 = 0.18 * Math.sin((2 * Math.PI * hours) / 23.9345 + phaseOffset * 0.6);
  const meanLevel = harbor.tidalAmplitudeM * 0.65 + 0.35;
  return Number(
    Math.max(0.12, meanLevel + harbor.tidalAmplitudeM * 0.55 * (m2 + s2 + k1)).toFixed(2),
  );
}

function formatIstHourLabel(iso: string): string {
  const match = iso.match(/T(\d{2}):(\d{2})/);
  if (match) return `${match[1]}:${match[2]}`;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:00`;
}

function formatIstDayHourLabel(iso: string): string {
  const ms = Date.parse(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}:00+05:30`);
  if (!Number.isFinite(ms)) return formatIstHourLabel(iso);
  const dt = new Date(ms);
  const day = dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const hh = dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
  return `${day} ${hh}`;
}

function findNearestIncoisPoint(
  timeline: IncoisOsfTimelinePoint[],
  targetUtcMs: number,
  maxDeltaMs = 100 * 60 * 1000,
): IncoisOsfTimelinePoint | null {
  let best: IncoisOsfTimelinePoint | null = null;
  let bestDiff = Infinity;
  for (const pt of timeline) {
    const ms = Date.parse(pt.timeUtcIso);
    if (!Number.isFinite(ms)) continue;
    const diff = Math.abs(ms - targetUtcMs);
    if (diff < bestDiff && diff <= maxDeltaMs) {
      bestDiff = diff;
      best = pt;
    }
  }
  return best;
}

/**
 * Applies explicit Simulation Demo overrides ONLY when the user selects a demo scenario in Controls.
 * In default 'live' mode, zero synthetic values are injected.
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
      const surge = 1 + Math.sin((Math.min(idx, 24) / 24) * Math.PI) * 0.45;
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
        waveSource: 'demo-override' as const,
      };
    });
    return {
      hourly: modified,
      cycloneAdvisory:
        '[SIMULATED DEMO] IMD Red Cyclone Warning: Deep Depression / Cyclonic Storm over West-Central Bay of Bengal. Total suspension of fishing operations advised.',
      lightningAlert: true,
      sourceOverride: true,
    };
  }

  if (scenario === 'monsoon_cloud') {
    const modified = hourly.map((pt, idx) => {
      const waveHeightM = Number(
        Math.max(pt.waveHeightM, 1.55 + Math.sin(idx * 0.4) * 0.32).toFixed(2),
      );
      const windSpeedKmh = Number(
        Math.max(pt.windSpeedKmh, 29 + Math.cos(idx * 0.35) * 6).toFixed(1),
      );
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
        waveSource: 'demo-override' as const,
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
      waveSource: 'demo-override' as const,
    }));
    return {
      hourly: modified,
      cycloneAdvisory: null,
      lightningAlert: false,
      sourceOverride: true,
    };
  }

  const lightningAlert = hourly.slice(0, 24).some((p) => p.thunderstormRisk);
  const maxWave24 = Math.max(...hourly.slice(0, 24).map((p) => p.waveHeightM));
  const cycloneAdvisory =
    maxWave24 >= 3.2
      ? `Rough Sea / High-Wave Threshold Alert off ${harbor.name}: Forecasted significant wave height reaches ${maxWave24.toFixed(
          2,
        )}m.`
      : null;

  return { hourly, cycloneAdvisory, lightningAlert, sourceOverride: false };
}

/**
 * Fetches live 5-day (120h) SAMUDRA-aligned Ocean State Forecast:
 * 1. Official INCOIS THREDDS OSF (rsmc_coast_ww3 WaveWatch-III, CURRENTS_NIO, SST_NIO)
 * 2. Open-Meteo Marine + Weather (1-hourly wave/swell/wind/gusts/currents/SST/cloud)
 * 3. Strictly filtered active GDACS / IMD RSMC tropical cyclone check
 */
export async function fetchMarineForecast(
  harbor: Harbor,
  scenario: DemoScenarioId,
  historicalReplayDate = '2026-12-14',
): Promise<MarineForecastResult> {
  if (scenario === 'historical_replay') {
    const res = await fetch(
      `/api/demo/historical-replay?harborId=${encodeURIComponent(harbor.id)}&date=${encodeURIComponent(historicalReplayDate)}`,
    );
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        harborId: harbor.id,
        harborName: harbor.name,
        source: 'unavailable',
        fetchedAtIso: new Date().toISOString(),
        timezone: 'Asia/Kolkata',
        current: {
          timeIso: new Date().toISOString().slice(0, 16),
          hourLabel: '--:--',
          dayHourLabel: 'Unavailable',
          waveHeightM: Number.NaN,
          wavePeriodS: 0,
          waveDirectionDeg: 0,
          swellHeightM: 0,
          windSpeedKmh: Number.NaN,
          windGustKmh: Number.NaN,
          windDirectionDeg: 0,
          currentSpeedMs: null,
          currentDirectionDeg: null,
          sstC: null,
          cloudCoverPct: null,
          tideHeightM: 0,
          weatherCode: 0,
          precipitationProb: 0,
          thunderstormRisk: false,
          waveSource: 'unavailable',
        },
        hourly24h: [],
        hourly120h: [],
        incoisOsf: null,
        tideSourceNote:
          errJson?.error ??
          `Historical replay archive unavailable for ${harbor.name} (archive covers Ratnagiri only).`,
        tomorrowMorningWindow: {
          label: 'Unavailable',
          maxWaveM: Number.NaN,
          maxWindKmh: Number.NaN,
          maxGustKmh: Number.NaN,
          avgPeriodS: 0,
          thunderstormHours: 0,
        },
        nextHighTide: { time: '--:--', heightM: 0 },
        nextLowTide: { time: '--:--', heightM: 0 },
        lightningAlert: false,
        cycloneAdvisory: null,
      };
    }
    const payload = (await res.json()) as { marine: MarineForecastResult };
    return payload.marine;
  }

  const offshoreKm = 14;
  const bearingRad = toRad(harbor.offshoreBearingDeg);
  const offshoreLat = harbor.lat + (offshoreKm / 111.32) * Math.cos(bearingRad);
  const offshoreLon =
    harbor.lon +
    (offshoreKm / (111.32 * Math.cos(toRad(harbor.lat)))) * Math.sin(bearingRad);

  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${offshoreLat.toFixed(
    4,
  )}&longitude=${offshoreLon.toFixed(
    4,
  )}&hourly=wave_height,wave_period,wave_direction,swell_wave_height,ocean_current_velocity,ocean_current_direction,sea_surface_temperature&timezone=Asia%2FKolkata&forecast_days=5`;

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${harbor.lat.toFixed(
    4,
  )}&longitude=${harbor.lon.toFixed(
    4,
  )}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,precipitation_probability,cloud_cover&timezone=Asia%2FKolkata&forecast_days=5`;

  const incoisOsfUrl = `/api/incois/osf?harborId=${encodeURIComponent(
    harbor.id,
  )}&lat=${harbor.lat.toFixed(4)}&lon=${harbor.lon.toFixed(4)}&bearing=${
    harbor.offshoreBearingDeg
  }`;

  const imdUrl = `/api/imd/alerts?lat=${harbor.lat.toFixed(4)}&lon=${harbor.lon.toFixed(
    4,
  )}&scenario=${encodeURIComponent(scenario)}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  const [mRes, wRes, osfRes, imdRes] = await Promise.allSettled([
    fetch(marineUrl, { signal: controller.signal }),
    fetch(weatherUrl, { signal: controller.signal }),
    fetch(incoisOsfUrl, { signal: controller.signal }),
    fetch(imdUrl, { signal: controller.signal }),
  ]);
  window.clearTimeout(timer);

  let incoisOsf: IncoisOsfBundle | null = null;
  if (osfRes.status === 'fulfilled' && osfRes.value.ok) {
    try {
      incoisOsf = (await osfRes.value.json()) as IncoisOsfBundle;
    } catch {
      incoisOsf = null;
    }
  }

  let activeCyclones: CycloneFeature[] = [];
  let imdBulletinTitle: string | undefined;
  let proxyCycloneAdvisory: string | null = null;
  if (imdRes.status === 'fulfilled' && imdRes.value.ok) {
    try {
      const imdJson = (await imdRes.value.json()) as {
        cycloneAdvisory?: string | null;
        cyclones?: CycloneFeature[];
        imdBulletinTitle?: string;
      };
      activeCyclones = imdJson.cyclones ?? [];
      imdBulletinTitle = imdJson.imdBulletinTitle;
      proxyCycloneAdvisory = imdJson.cycloneAdvisory ?? null;
    } catch {
      // non-fatal
    }
  }

  let rawHourly: HourlyMarinePoint[] = [];
  let source: MarineForecastResult['source'] = 'unavailable';

  if (
    mRes.status === 'fulfilled' &&
    wRes.status === 'fulfilled' &&
    mRes.value.ok &&
    wRes.value.ok
  ) {
    const [mJson, wJson] = await Promise.all([mRes.value.json(), wRes.value.json()]);
    const times: string[] = mJson?.hourly?.time ?? wJson?.hourly?.time ?? [];

    if (times.length >= 12) {
      const nowUtcMs = Date.now();
      const istOffsetMs = 5.5 * 3600 * 1000;
      const istNow = new Date(nowUtcMs + istOffsetMs);
      const istPrefix = `${istNow.getUTCFullYear()}-${String(
        istNow.getUTCMonth() + 1,
      ).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}T${String(
        istNow.getUTCHours(),
      ).padStart(2, '0')}`;

      let startIdx = times.findIndex((t) => t.startsWith(istPrefix));
      if (startIdx < 0) startIdx = 0;

      const incoisTimeline = incoisOsf?.timeline ?? [];
      let usedIncoisWw3 = false;

      const endIdx = Math.min(times.length, startIdx + 120);
      for (let i = startIdx; i < endIdx; i++) {
        const tIso = times[i];
        const parsedMs = Date.parse(`${tIso}:00+05:30`) || Date.now() + (i - startIdx) * 3600 * 1000;
        const incoisPt =
          incoisTimeline.length > 0 ? findNearestIncoisPoint(incoisTimeline, parsedMs) : null;

        const omWaveH = Number(mJson?.hourly?.wave_height?.[i]);
        const omWaveP = Number(mJson?.hourly?.wave_period?.[i]);
        const omWaveDir = Number(mJson?.hourly?.wave_direction?.[i]);
        const omSwellH = Number(mJson?.hourly?.swell_wave_height?.[i]);
        const omCurrSpd = Number(mJson?.hourly?.ocean_current_velocity?.[i]);
        const omCurrDir = Number(mJson?.hourly?.ocean_current_direction?.[i]);
        const omSst = Number(mJson?.hourly?.sea_surface_temperature?.[i]);

        const windS = Number(wJson?.hourly?.wind_speed_10m?.[i]);
        const windG = Number(wJson?.hourly?.wind_gusts_10m?.[i]);
        const windDir = Number(wJson?.hourly?.wind_direction_10m?.[i]);
        const wCode = Number(wJson?.hourly?.weather_code?.[i] ?? 0);
        const precip = Number(wJson?.hourly?.precipitation_probability?.[i] ?? 0);
        const cloud = Number(wJson?.hourly?.cloud_cover?.[i]);

        // Prioritize verified INCOIS THREDDS WaveWatch-III when aligned; use conservative max if sources conflict (>= 0.5m)
        const hasIncoisWave = incoisPt?.waveHeightM !== null && incoisPt?.waveHeightM !== undefined;
        if (hasIncoisWave) usedIncoisWw3 = true;

        const waveHeightM =
          hasIncoisWave && Number.isFinite(omWaveH)
            ? Number(
                (Math.abs(incoisPt!.waveHeightM! - omWaveH) >= 0.5
                  ? Math.max(incoisPt!.waveHeightM!, omWaveH)
                  : incoisPt!.waveHeightM!
                ).toFixed(2),
              )
            : hasIncoisWave
              ? incoisPt!.waveHeightM!
              : Number.isFinite(omWaveH)
                ? Number(omWaveH.toFixed(2))
                : Number.NaN;

        const swellHeightM =
          incoisPt?.swellHeightM !== null && incoisPt?.swellHeightM !== undefined
            ? incoisPt.swellHeightM
            : Number.isFinite(omSwellH)
              ? Number(omSwellH.toFixed(2))
              : 0;

        const wavePeriodS =
          incoisPt?.wavePeriodS !== null && incoisPt?.wavePeriodS !== undefined
            ? incoisPt.wavePeriodS
            : Number.isFinite(omWaveP)
              ? Number(omWaveP.toFixed(1))
              : 0;

        const waveDirectionDeg =
          incoisPt?.waveDirectionDeg !== null && incoisPt?.waveDirectionDeg !== undefined
            ? incoisPt.waveDirectionDeg
            : Number.isFinite(omWaveDir)
              ? Math.round(omWaveDir)
              : 0;

        const windSpeedKmh = Number.isFinite(windS)
          ? Number(windS.toFixed(1))
          : incoisPt?.windSpeedKmh ?? 0;

        const windGustKmh = Number.isFinite(windG)
          ? Number(windG.toFixed(1))
          : windSpeedKmh;

        const windDirectionDeg = Number.isFinite(windDir)
          ? Math.round(windDir)
          : incoisPt?.windDirectionDeg ?? 0;

        const currentSpeedMs =
          incoisPt?.currentSpeedMs !== null && incoisPt?.currentSpeedMs !== undefined
            ? incoisPt.currentSpeedMs
            : Number.isFinite(omCurrSpd)
              ? Number(omCurrSpd.toFixed(2))
              : null;

        const currentDirectionDeg =
          incoisPt?.currentDirectionDeg !== null && incoisPt?.currentDirectionDeg !== undefined
            ? incoisPt.currentDirectionDeg
            : Number.isFinite(omCurrDir)
              ? Math.round(omCurrDir)
              : null;

        const sstC =
          incoisPt?.sstC !== null && incoisPt?.sstC !== undefined
            ? incoisPt.sstC
            : Number.isFinite(omSst)
              ? Number(omSst.toFixed(2))
              : null;

        const thunder = wCode >= 95 || windGustKmh >= 55;

        rawHourly.push({
          timeIso: tIso,
          hourLabel: formatIstHourLabel(tIso),
          dayHourLabel: formatIstDayHourLabel(tIso),
          waveHeightM,
          wavePeriodS,
          waveDirectionDeg,
          swellHeightM,
          windSpeedKmh,
          windGustKmh,
          windDirectionDeg,
          currentSpeedMs,
          currentDirectionDeg,
          sstC,
          cloudCoverPct: Number.isFinite(cloud) ? Math.round(cloud) : null,
          tideHeightM: estimateHarmonicTideM(harbor, parsedMs),
          weatherCode: wCode,
          precipitationProb: Number.isFinite(precip) ? Math.round(precip) : 0,
          thunderstormRisk: thunder,
          waveSource: hasIncoisWave ? 'incois-ww3' : 'open-meteo',
        });
      }

      source =
        usedIncoisWw3 ||
        incoisOsf?.coverage.hasCurrentForecast ||
        incoisOsf?.coverage.hasSstForecast
          ? 'incois-thredds+open-meteo'
          : 'open-meteo-live';
    }
  } else if (incoisOsf && incoisOsf.timeline.length > 0) {
    // Use official INCOIS THREDDS 3-hourly timeline directly if Open-Meteo is down
    source = 'incois-thredds+open-meteo';
    for (const pt of incoisOsf.timeline.slice(0, 40)) {
      const ms = Date.parse(pt.timeUtcIso) || Date.now();
      const istDate = new Date(ms + 5.5 * 3600 * 1000);
      const tIso = istDate.toISOString().slice(0, 16);
      rawHourly.push({
        timeIso: tIso,
        hourLabel: formatIstHourLabel(tIso),
        dayHourLabel: formatIstDayHourLabel(pt.timeUtcIso),
        waveHeightM: pt.waveHeightM ?? 0,
        wavePeriodS: pt.wavePeriodS ?? 0,
        waveDirectionDeg: pt.waveDirectionDeg ?? 0,
        swellHeightM: pt.swellHeightM ?? 0,
        windSpeedKmh: pt.windSpeedKmh ?? 0,
        windGustKmh: pt.windSpeedKmh ?? 0,
        windDirectionDeg: pt.windDirectionDeg ?? 0,
        currentSpeedMs: pt.currentSpeedMs,
        currentDirectionDeg: pt.currentDirectionDeg,
        sstC: pt.sstC,
        cloudCoverPct: null,
        tideHeightM: estimateHarmonicTideM(harbor, ms),
        weatherCode: 0,
        precipitationProb: 0,
        thunderstormRisk: false,
        waveSource: 'incois-ww3',
      });
    }
  }

  if (rawHourly.length === 0) {
    throw new Error(
      `Live marine feeds (INCOIS THREDDS & Open-Meteo) unavailable for ${harbor.name}. Refusing to fabricate forecast telemetry.`,
    );
  }

  const overridden = applyScenarioOverrides(rawHourly, harbor, scenario);
  const hourly120h = overridden.hourly;
  const hourly24h = hourly120h.slice(0, 24);
  if (overridden.sourceOverride) {
    source = 'scenario-override';
  }

  const morningPts = hourly24h.filter((pt) => {
    const h = parseInt(pt.hourLabel.slice(0, 2), 10);
    return h >= 4 && h <= 10;
  });
  const evalMorning = morningPts.length > 0 ? morningPts : hourly24h.slice(0, 6);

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
    hourly120h,
    incoisOsf,
    tideSourceNote:
      'Astronomical harmonic constituent estimate (M2/S2/K1) — official Survey of India / INCOIS real-time tide gauge API not publicly exposed.',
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
    cycloneAdvisory: overridden.cycloneAdvisory ?? proxyCycloneAdvisory,
    activeCyclones,
    imdBulletinTitle,
  };
}
