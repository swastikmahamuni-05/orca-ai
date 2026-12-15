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
): SafetyAssessment {
  const peakWave24hM = Number(
    Math.max(...marine.hourly24h.map((h) => h.waveHeightM)).toFixed(2),
  );
  const peakWind24hKmh = Number(
    Math.max(...marine.hourly24h.map((h) => h.windSpeedKmh)).toFixed(1),
  );
  const peakGust24hKmh = Number(
    Math.max(...marine.hourly24h.map((h) => h.windGustKmh)).toFixed(1),
  );

  const rules: string[] = [];
  let verdict: SafetyVerdict = 'SAFE';
  let limitingFactor = 'Sea-state and winds remain within vessel operational envelope.';
  let overriddenByHazard = false;

  // Hard UNSAFE checks (IMD / INCOIS non-negotiable rules)
  if (scenario === 'cyclone_bob' || marine.cycloneAdvisory) {
    verdict = 'UNSAFE';
    overriddenByHazard = true;
    limitingFactor =
      marine.cycloneAdvisory ??
      'IMD Cyclone Warning active — total suspension of small-craft operations.';
    rules.push('RULE_IMD_CYCLONE_SUSPENSION: Active cyclonic storm / high-wave red alert');
  }

  if (peakWave24hM > vessel.maxSafeWaveM) {
    verdict = 'UNSAFE';
    limitingFactor = `Significant wave height (${peakWave24hM.toFixed(
      2,
    )}m) exceeds ${vessel.shortName} limit (${vessel.maxSafeWaveM.toFixed(1)}m).`;
    rules.push(
      `RULE_WAVE_LIMIT_EXCEEDED: ${peakWave24hM.toFixed(2)}m > ${vessel.maxSafeWaveM.toFixed(1)}m`,
    );
  }

  if (peakWind24hKmh > vessel.maxSafeWindKmh || peakGust24hKmh > vessel.maxSafeGustKmh) {
    verdict = 'UNSAFE';
    limitingFactor = `Sustained winds (${peakWind24hKmh.toFixed(
      0,
    )} km/h) or gusts (${peakGust24hKmh.toFixed(0)} km/h) exceed ${vessel.shortName} threshold (${
      vessel.maxSafeWindKmh
    }/${vessel.maxSafeGustKmh} km/h).`;
    rules.push(
      `RULE_WIND_SQUALL_EXCEEDED: ${peakWind24hKmh.toFixed(0)}/${peakGust24hKmh.toFixed(
        0,
      )} km/h > ${vessel.maxSafeWindKmh}/${vessel.maxSafeGustKmh} km/h`,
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
  const safeHours = marine.hourly24h.filter(
    (h) =>
      h.waveHeightM <= vessel.cautionWaveM &&
      h.windSpeedKmh <= vessel.cautionWindKmh &&
      !h.thunderstormRisk,
  );

  let recommendedWindow = 'No safe departure window in next 24 hours — remain in harbor.';
  if (verdict !== 'UNSAFE' && safeHours.length >= 3) {
    recommendedWindow = `${safeHours[0].hourLabel} – ${
      safeHours[Math.min(safeHours.length - 1, 7)].hourLabel
    } IST (${safeHours.length} favorable hours)`;
  } else if (verdict === 'CAUTION') {
    const lowestWavePt = [...marine.hourly24h].sort((a, b) => a.waveHeightM - b.waveHeightM)[0];
    recommendedWindow = `Cautious nearshore window around ${lowestWavePt.hourLabel} IST (${lowestWavePt.waveHeightM.toFixed(
      2,
    )}m waves); return before afternoon squalls.`;
  }

  return {
    verdict,
    vesselId: vessel.id,
    vesselName: vessel.name,
    vesselWaveLimitM: vessel.maxSafeWaveM,
    vesselWindLimitKmh: vessel.maxSafeWindKmh,
    peakWave24hM,
    peakWind24hKmh,
    peakGust24hKmh,
    limitingFactor,
    recommendedWindow,
    deterministicRulesTriggered: rules,
    overriddenByHazard,
  };
}
