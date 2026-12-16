import {
  DemoScenarioId,
  MarineForecastResult,
  SafetyAssessment,
  SafetyVerdict,
  VesselClass,
} from '../data/types';

/**
 * Deterministic IMD / INCOIS Maritime Safety Engine.
 * Evaluates vessel-class thresholds against forecasted wave height, wind speed,
 * gusts, swell steepness, and thunderstorm/cyclone advisories.
 * The LLM synthesizer is strictly forbidden from overriding this verdict.
 */
export function evaluateDeterministicSafety(
  marine: MarineForecastResult,
  vessel: VesselClass,
  scenario: DemoScenarioId,
  referenceNowMs: number = Date.now(),
): SafetyAssessment {
  const hourly = marine.hourly24h ?? [];
  const hasCorruptWave = hourly.some(
    (h) => typeof h.waveHeightM === 'number' && Number.isFinite(h.waveHeightM) && (h.waveHeightM < 0 || h.waveHeightM > 25),
  );
  const hasCorruptWind = hourly.some(
    (h) =>
      (typeof h.windSpeedKmh === 'number' && Number.isFinite(h.windSpeedKmh) && (h.windSpeedKmh < 0 || h.windSpeedKmh > 300)) ||
      (typeof h.windGustKmh === 'number' && Number.isFinite(h.windGustKmh) && (h.windGustKmh < 0 || h.windGustKmh > 350)),
  );

  const validWaves = hourly
    .map((h) => h.waveHeightM)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 25);
  const validWinds = hourly
    .map((h) => h.windSpeedKmh)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 300);
  const validGusts = hourly
    .map((h) => h.windGustKmh)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 350);

  // Also inspect INCOIS OSF timeline when present so conflicting higher waves/winds are never ignored
  const incoisWaves = (marine.incoisOsf?.timeline ?? [])
    .slice(0, 8)
    .map((p) => p.waveHeightM)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 25);
  const incoisWinds = (marine.incoisOsf?.timeline ?? [])
    .slice(0, 8)
    .map((p) => p.windSpeedKmh)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 300);

  const minCoverageRequired = hourly.length >= 12 ? Math.ceil(hourly.length * 0.75) : hourly.length;
  const missingCriticalInputs =
    marine.source === 'unavailable' ||
    hourly.length === 0 ||
    validWaves.length < minCoverageRequired ||
    validWinds.length < minCoverageRequired ||
    validGusts.length < minCoverageRequired;

  const fetchedMs = Date.parse(marine.fetchedAtIso);
  const malformedTimestamp = !marine.fetchedAtIso || !Number.isFinite(fetchedMs);
  const staleForecastHours = Number.isFinite(fetchedMs) ? (referenceNowMs - fetchedMs) / 3600000 : Infinity;
  const isStaleForecast = Number.isFinite(fetchedMs) && staleForecastHours > 24;

  const basePeakWave = validWaves.length > 0 ? Math.max(...validWaves) : Number.NaN;
  const basePeakWind = validWinds.length > 0 ? Math.max(...validWinds) : Number.NaN;
  const incoisPeakWave = incoisWaves.length > 0 ? Math.max(...incoisWaves) : Number.NaN;
  const incoisPeakWind = incoisWinds.length > 0 ? Math.max(...incoisWinds) : Number.NaN;

  const hasSourceConflict =
    (Number.isFinite(basePeakWave) &&
      Number.isFinite(incoisPeakWave) &&
      Math.abs(basePeakWave - incoisPeakWave) >= 0.5) ||
    (Number.isFinite(basePeakWind) &&
      Number.isFinite(incoisPeakWind) &&
      Math.abs(basePeakWind - incoisPeakWind) >= 10);

  const peakWave24hM = Number.isFinite(basePeakWave)
    ? Number(
        (Number.isFinite(incoisPeakWave) ? Math.max(basePeakWave, incoisPeakWave) : basePeakWave).toFixed(2),
      )
    : Number.NaN;
  const peakWind24hKmh = Number.isFinite(basePeakWind)
    ? Number(
        (Number.isFinite(incoisPeakWind) ? Math.max(basePeakWind, incoisPeakWind) : basePeakWind).toFixed(1),
      )
    : Number.NaN;
  const peakGust24hKmh =
    validGusts.length > 0 ? Number(Math.max(...validGusts).toFixed(1)) : Number.NaN;

  const rules: string[] = [];
  let verdict: SafetyVerdict = 'SAFE';
  let limitingFactor = 'Sea-state and winds remain within vessel operational envelope.';
  let overriddenByHazard = false;

  if (hasCorruptWave || hasCorruptWind) {
    verdict = 'UNSAFE';
    overriddenByHazard = true;
    limitingFactor =
      'Corrupt or out-of-range marine telemetry units detected (negative or physically impossible wave/wind); refusing to clear departure.';
    rules.push('RULE_CORRUPT_TELEMETRY_UNITS: Negative or out-of-range wave/wind measurement');
  }

  if (malformedTimestamp) {
    verdict = 'UNSAFE';
    overriddenByHazard = true;
    limitingFactor = 'Forecast timestamp is missing or malformed; departure cannot be verified.';
    rules.push('RULE_MALFORMED_TIMESTAMP: Invalid fetchedAtIso');
  } else if (isStaleForecast) {
    verdict = staleForecastHours > 48 ? 'UNSAFE' : 'CAUTION';
    overriddenByHazard = staleForecastHours > 48;
    limitingFactor = `Forecast telemetry is stale (${Math.round(staleForecastHours)}h old > 24h limit); refresh before departure.`;
    rules.push(`RULE_STALE_FORECAST_DATA: Age ${Math.round(staleForecastHours)}h > 24h`);
  }

  if (missingCriticalInputs) {
    verdict = 'UNSAFE';
    overriddenByHazard = true;
    limitingFactor =
      'Critical marine telemetry (wave height, wind, or gust forecast) is missing or incomplete; departure cannot be cleared as SAFE.';
    rules.push('RULE_MISSING_CRITICAL_TELEMETRY: Incomplete or unavailable forecast inputs');
  }

  if (hasSourceConflict) {
    rules.push(
      `RULE_SOURCE_CONFLICT_CONSERVATIVE: INCOIS OSF vs Open-Meteo divergence detected — using conservative peak (${peakWave24hM}m / ${peakWind24hKmh} km/h).`,
    );
  }

  const dangerousCycloneNearby = (marine.activeCyclones ?? []).some(
    (c) =>
      (typeof c.distanceKm === 'number' && Number.isFinite(c.distanceKm) && c.distanceKm <= 350) ||
      (/red|orange/i.test(c.alertLevel) && typeof c.distanceKm === 'number' && c.distanceKm <= 500),
  );

  // Hard UNSAFE checks (IMD / INCOIS non-negotiable rules)
  if (scenario === 'cyclone_bob' || marine.cycloneAdvisory || dangerousCycloneNearby) {
    verdict = 'UNSAFE';
    overriddenByHazard = true;
    limitingFactor =
      marine.cycloneAdvisory ??
      'Active tropical cyclone within operational hazard radius — total suspension of small-craft operations.';
    rules.push('RULE_IMD_CYCLONE_SUSPENSION: Active cyclonic storm / high-wave red alert');
  }

  if (Number.isFinite(peakWave24hM) && peakWave24hM > vessel.maxSafeWaveM) {
    verdict = 'UNSAFE';
    limitingFactor = `Significant wave height (${peakWave24hM.toFixed(
      2,
    )}m) exceeds ${vessel.shortName} limit (${vessel.maxSafeWaveM.toFixed(1)}m).`;
    rules.push(
      `RULE_WAVE_LIMIT_EXCEEDED: ${peakWave24hM.toFixed(2)}m > ${vessel.maxSafeWaveM.toFixed(1)}m`,
    );
  }

  if (
    (Number.isFinite(peakWind24hKmh) && peakWind24hKmh > vessel.maxSafeWindKmh) ||
    (Number.isFinite(peakGust24hKmh) && peakGust24hKmh > vessel.maxSafeGustKmh)
  ) {
    verdict = 'UNSAFE';
    limitingFactor = `Sustained winds (${Number.isFinite(peakWind24hKmh) ? peakWind24hKmh.toFixed(0) : 'N/A'} km/h) or gusts (${Number.isFinite(peakGust24hKmh) ? peakGust24hKmh.toFixed(0) : 'N/A'} km/h) exceed ${vessel.shortName} threshold (${
      vessel.maxSafeWindKmh
    }/${vessel.maxSafeGustKmh} km/h).`;
    rules.push(
      `RULE_WIND_SQUALL_EXCEEDED: ${Number.isFinite(peakWind24hKmh) ? peakWind24hKmh.toFixed(0) : 'N/A'}/${
        Number.isFinite(peakGust24hKmh) ? peakGust24hKmh.toFixed(0) : 'N/A'
      } km/h > ${vessel.maxSafeWindKmh}/${vessel.maxSafeGustKmh} km/h`,
    );
  }

  if (marine.lightningAlert && verdict !== 'UNSAFE') {
    if (vessel.id === 'country_craft_8m') {
      verdict = 'UNSAFE';
      limitingFactor =
        'Active marine lightning / squall cells detected; open 8m country craft must remain ashore.';
      rules.push('RULE_LIGHTNING_OPEN_CRAFT: Convective thunderstorm cell risk for 8m craft');
    } else {
      verdict = 'CAUTION';
      limitingFactor =
        'Localized marine thunderstorm / lightning risk detected during forecast window.';
      rules.push('RULE_LIGHTNING_CAUTION: Monitor VHF weather & avoid convective cells');
    }
  }

  // CAUTION band checks if not already UNSAFE
  if (verdict === 'SAFE') {
    if (peakWave24hM >= vessel.cautionWaveM) {
      verdict = 'CAUTION';
      limitingFactor = `Wave heights approaching caution band (${peakWave24hM.toFixed(
        2,
      )}m vs ${vessel.maxSafeWaveM.toFixed(1)}m limit).`;
      rules.push(
        `RULE_WAVE_CAUTION_BAND: ${peakWave24hM.toFixed(2)}m >= ${vessel.cautionWaveM.toFixed(
          2,
        )}m`,
      );
    } else if (peakWind24hKmh >= vessel.cautionWindKmh) {
      verdict = 'CAUTION';
      limitingFactor = `Fresh offshore breeze (${peakWind24hKmh.toFixed(
        0,
      )} km/h) approaching ${vessel.shortName} caution band.`;
      rules.push(
        `RULE_WIND_CAUTION_BAND: ${peakWind24hKmh.toFixed(0)} km/h >= ${vessel.cautionWindKmh} km/h`,
      );
    } else {
      rules.push(
        `RULE_ENVELOPE_CLEAR: Peak wave ${peakWave24hM.toFixed(
          2,
        )}m <= ${vessel.cautionWaveM.toFixed(2)}m & wind ${peakWind24hKmh.toFixed(0)} km/h <= ${
          vessel.cautionWindKmh
        } km/h`,
      );
    }
  }

  // Compute safest continuous departure window across the 24h series
  const safeHours = (marine.hourly24h ?? []).filter(
    (h) =>
      Number.isFinite(h.waveHeightM) &&
      Number.isFinite(h.windSpeedKmh) &&
      h.waveHeightM <= vessel.cautionWaveM &&
      h.windSpeedKmh <= vessel.cautionWindKmh &&
      !h.thunderstormRisk,
  );

  let recommendedWindow = 'No safe departure window in next 24 hours — remain in harbor.';
  if (verdict !== 'UNSAFE' && safeHours.length >= 3) {
    recommendedWindow = `${safeHours[0].hourLabel} – ${
      safeHours[Math.min(safeHours.length - 1, 7)].hourLabel
    } IST (${safeHours.length} favorable hours)`;
  } else if (verdict === 'CAUTION' && marine.hourly24h.length > 0) {
    const validForSort = marine.hourly24h.filter((h) => Number.isFinite(h.waveHeightM));
    if (validForSort.length > 0) {
      const lowestWavePt = [...validForSort].sort((a, b) => a.waveHeightM - b.waveHeightM)[0];
      recommendedWindow = `Cautious nearshore window around ${lowestWavePt.hourLabel} IST (${lowestWavePt.waveHeightM.toFixed(
        2,
      )}m waves); return before afternoon squalls.`;
    }
  }

  return {
    verdict,
    vesselId: vessel.id,
    vesselName: vessel.name,
    vesselWaveLimitM: vessel.maxSafeWaveM,
    vesselWindLimitKmh: vessel.maxSafeWindKmh,
    peakWave24hM: Number.isFinite(peakWave24hM) ? peakWave24hM : 0,
    peakWind24hKmh: Number.isFinite(peakWind24hKmh) ? peakWind24hKmh : 0,
    peakGust24hKmh: Number.isFinite(peakGust24hKmh) ? peakGust24hKmh : 0,
    limitingFactor,
    recommendedWindow,
    deterministicRulesTriggered: rules,
    overriddenByHazard,
  };
}
