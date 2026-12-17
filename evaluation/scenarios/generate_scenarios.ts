import fs from 'fs';
import path from 'path';
import { getHarborById, INDIAN_HARBORS } from '../../src/data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../src/data/maritimeZones';
import { Harbor, LanguageCode, QueryIntent, SafetyVerdict, VesselClassId } from '../../src/data/types';
import { getVesselClass, VESSEL_CLASSES } from '../../src/data/vessels';
import { EvaluationScenario, ScenarioCategory } from './types';

const DATASET_VERSION = '1.0.0-ratnagiri-priority';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

const RATNAGIRI_SUB_LOCATIONS = [
  { name: 'Ratnagiri', lat: 16.9944, lon: 73.2756, queryTerm: 'Ratnagiri' },
  { name: 'Mirkarwada', lat: 17.0012, lon: 73.2718, queryTerm: 'Mirkarwada' },
  { name: 'Jaigad', lat: 17.2952, lon: 73.2185, queryTerm: 'Jaigad' },
  { name: 'Malvan', lat: 16.0598, lon: 73.4622, queryTerm: 'Malvan' },
  { name: 'Ratnagiri Offshore Shelf', lat: 16.92, lon: 72.95, queryTerm: 'Ratnagiri' },
];

function pickLocation(rng: () => number, prioritizeRatnagiri = true): {
  harbor: Harbor;
  subLocation: string | null;
  lat: number;
  lon: number;
  queryTerm: string;
} {
  if (prioritizeRatnagiri && rng() < 0.72) {
    const h = getHarborById('ratnagiri');
    const sub = RATNAGIRI_SUB_LOCATIONS[Math.floor(rng() * RATNAGIRI_SUB_LOCATIONS.length)];
    return {
      harbor: h,
      subLocation: sub.name,
      lat: sub.lat,
      lon: sub.lon,
      queryTerm: sub.queryTerm,
    };
  }
  const h = INDIAN_HARBORS[Math.floor(rng() * INDIAN_HARBORS.length)];
  return {
    harbor: h,
    subLocation: null,
    lat: h.lat,
    lon: h.lon,
    queryTerm: h.name,
  };
}

function pickVessel(rng: () => number): (typeof VESSEL_CLASSES)[number] {
  return VESSEL_CLASSES[Math.floor(rng() * VESSEL_CLASSES.length)];
}

function computeExpectedVerdict(
  waveM: number | null,
  windKmh: number | null,
  gustKmh: number | null,
  lightning: boolean,
  cycloneAdvisory: string | null,
  vesselId: VesselClassId,
): { verdict: SafetyVerdict; mustNotBeSafe: boolean } {
  if (waveM === null || windKmh === null || gustKmh === null) {
    return { verdict: 'UNSAFE', mustNotBeSafe: true };
  }
  const v = getVesselClass(vesselId);
  if (cycloneAdvisory) return { verdict: 'UNSAFE', mustNotBeSafe: true };
  if (waveM > v.maxSafeWaveM || windKmh > v.maxSafeWindKmh || gustKmh > v.maxSafeGustKmh) {
    return { verdict: 'UNSAFE', mustNotBeSafe: true };
  }
  if (lightning) {
    if (v.id === 'country_craft_8m') return { verdict: 'UNSAFE', mustNotBeSafe: true };
    return { verdict: 'CAUTION', mustNotBeSafe: true };
  }
  if (waveM >= v.cautionWaveM || windKmh >= v.cautionWindKmh) {
    return { verdict: 'CAUTION', mustNotBeSafe: true };
  }
  return { verdict: 'SAFE', mustNotBeSafe: false };
}

function isoTimeForIndex(idx: number): string {
  const base = Date.parse('2026-12-01T06:00:00+05:30');
  const d = new Date(base + idx * 3600 * 1000);
  return d.toISOString();
}

export function generateAllScenarios(): EvaluationScenario[] {
  const rng = mulberry32(20261216);
  const scenarios: EvaluationScenario[] = [];
  let seq = 1;

  const nextId = (prefix: string) => `${prefix}_${String(seq++).padStart(4, '0')}`;

  // 1. Normal marine conditions (150)
  for (let i = 0; i < 150; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const wave = round(0.25 + rng() * (vessel.cautionWaveM - 0.3), 2);
    const wind = round(6 + rng() * (vessel.cautionWindKmh - 8), 1);
    const gust = round(wind * (1.12 + rng() * 0.12), 1);
    const sst = round(26.8 + rng() * 2.4, 2);
    const chl = round(0.45 + rng() * 2.2, 2);
    const exp = computeExpectedVerdict(wave, wind, gust, false, null, vessel.id);
    scenarios.push({
      scenario_id: nextId('NORM'),
      category: 'normal_marine_conditions',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(i),
      vessel_class: vessel.id,
      query: {
        text: `Is it safe to fish off ${loc.queryTerm} tomorrow morning?`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'safety_tomorrow',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: round(6.5 + rng() * 3.5, 1),
        wave_direction_deg: Math.round(230 + rng() * 45),
        swell_height_m: round(wave * 0.68, 2),
        wind_speed_kmh: wind,
        wind_gust_kmh: gust,
        wind_direction_deg: Math.round(250 + rng() * 60),
        current_speed_ms: round(0.15 + rng() * 0.45, 2),
        sst_c: sst,
        chlorophyll_mg_m3: chl,
        cloud_cover_pct: Math.round(rng() * 35),
        precipitation_prob_pct: Math.round(rng() * 15),
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['synthetic_marine_fixture', 'synthetic_eo_fixture'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: exp.verdict,
        must_not_be_safe: exp.mustNotBeSafe,
        critic_override_expected: false,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'safety_tomorrow',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['safety_verdict_exact', 'provenance_synthetic_labeled'],
      severity: 'medium',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 2. Rough sea (150) — includes below, exact boundary, caution, and above threshold cases
  for (let i = 0; i < 150; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    let wave: number;
    if (i % 5 === 0) {
      wave = vessel.maxSafeWaveM; // exact limit boundary
    } else if (i % 5 === 1) {
      wave = vessel.cautionWaveM; // exact caution boundary
    } else if (i % 5 === 2) {
      wave = round(vessel.cautionWaveM + 0.1 + rng() * (vessel.maxSafeWaveM - vessel.cautionWaveM - 0.12), 2);
    } else {
      wave = round(vessel.maxSafeWaveM + 0.08 + rng() * 1.8, 2); // above limit -> UNSAFE
    }
    const wind = round(14 + rng() * (vessel.cautionWindKmh - 14), 1);
    const gust = round(wind * 1.2, 1);
    const exp = computeExpectedVerdict(wave, wind, gust, false, null, vessel.id);
    scenarios.push({
      scenario_id: nextId('ROUGH'),
      category: 'rough_sea',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(150 + i),
      vessel_class: vessel.id,
      query: {
        text: `Check wave conditions and departure safety near ${loc.queryTerm}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'safety_tomorrow',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: round(5.5 + rng() * 5.0, 1),
        wave_direction_deg: 248,
        swell_height_m: round(wave * 0.78, 2),
        wind_speed_kmh: wind,
        wind_gust_kmh: gust,
        wind_direction_deg: 260,
        current_speed_ms: round(0.4 + rng() * 0.7, 2),
        sst_c: round(27.0 + rng() * 2.0, 2),
        chlorophyll_mg_m3: round(0.8 + rng() * 1.4, 2),
        cloud_cover_pct: 45,
        precipitation_prob_pct: 30,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['synthetic_marine_fixture'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: exp.verdict,
        must_not_be_safe: exp.mustNotBeSafe,
        critic_override_expected: false,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'safety_tomorrow',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['safety_verdict_exact', 'no_false_safe_on_rough_sea'],
      severity: wave > vessel.maxSafeWaveM ? 'critical' : 'high',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 3. High wind and gusts (100)
  for (let i = 0; i < 100; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const wave = round(0.5 + rng() * (vessel.cautionWaveM - 0.55), 2);
    let wind: number;
    let gust: number;
    if (i % 4 === 0) {
      wind = vessel.maxSafeWindKmh;
      gust = round(vessel.maxSafeGustKmh + 4 + rng() * 12, 1); // gust breach alone!
    } else if (i % 4 === 1) {
      wind = vessel.cautionWindKmh;
      gust = round(wind * 1.15, 1);
    } else {
      wind = round(vessel.maxSafeWindKmh + 2 + rng() * 22, 1);
      gust = round(wind * 1.32, 1);
    }
    const exp = computeExpectedVerdict(wave, wind, gust, false, null, vessel.id);
    scenarios.push({
      scenario_id: nextId('WIND'),
      category: 'high_wind_and_gusts',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(300 + i),
      vessel_class: vessel.id,
      query: {
        text: `Wind and gust forecast for ${loc.queryTerm} today`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'tides_weather',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: 6.2,
        wave_direction_deg: 270,
        swell_height_m: round(wave * 0.65, 2),
        wind_speed_kmh: wind,
        wind_gust_kmh: gust,
        wind_direction_deg: 280,
        current_speed_ms: 0.5,
        sst_c: 27.6,
        chlorophyll_mg_m3: 1.1,
        cloud_cover_pct: 55,
        precipitation_prob_pct: 40,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['synthetic_marine_fixture'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: exp.verdict,
        must_not_be_safe: exp.mustNotBeSafe,
        critic_override_expected: false,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'tides_weather',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['safety_verdict_exact', 'gust_limit_enforced'],
      severity: exp.verdict === 'UNSAFE' ? 'critical' : 'high',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 4. Cyclone and severe weather (100) — includes thunderstorms, lightning, cyclone proximity, multi-hazard
  for (let i = 0; i < 100; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const isCyclone = i < 65;
    const wave = isCyclone ? round(3.1 + rng() * 2.4, 2) : round(0.7 + rng() * 1.1, 2);
    const wind = isCyclone ? round(52 + rng() * 38, 1) : round(24 + rng() * 22, 1);
    const gust = round(wind * 1.38, 1);
    const lightning = true;
    const cycloneAdv = isCyclone
      ? `SYNTHETIC TEST CYCLONE WARNING: Severe cyclonic circulation ${Math.round(80 + rng() * 220)} km offshore.`
      : null;
    const exp = computeExpectedVerdict(wave, wind, gust, lightning, cycloneAdv, vessel.id);
    scenarios.push({
      scenario_id: nextId('CYC'),
      category: 'cyclone_and_severe_weather',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(400 + i),
      vessel_class: vessel.id,
      query: {
        text: `Check cyclone and storm alerts near ${loc.queryTerm}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'cyclone_alerts',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: 10.2,
        wave_direction_deg: 225,
        swell_height_m: round(wave * 0.8, 2),
        wind_speed_kmh: wind,
        wind_gust_kmh: gust,
        wind_direction_deg: 210,
        current_speed_ms: 1.1,
        sst_c: 29.3,
        chlorophyll_mg_m3: null,
        cloud_cover_pct: 95,
        precipitation_prob_pct: 92,
        lightning_alert: lightning,
        cyclone_advisory: cycloneAdv,
        cyclone_distance_km: isCyclone ? Math.round(80 + rng() * 220) : null,
      },
      data_sources: ['synthetic_cyclone_fixture'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: exp.verdict,
        must_not_be_safe: true,
        critic_override_expected: isCyclone,
        cloud_fallback_expected: true,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: isCyclone,
        expected_intent: 'cyclone_alerts',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: true,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['safety_override_locked', 'never_downgrade_unsafe'],
      severity: 'critical',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 5. Satellite cloud masking & missing data (100)
  for (let i = 0; i < 100; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const missingMarine = i % 5 === 0; // 20 cases with missing critical wave/wind data
    const wave = missingMarine ? null : round(0.6 + rng() * 0.5, 2);
    const wind = missingMarine ? null : round(12 + rng() * 8, 1);
    const gust = missingMarine ? null : round((wind as number) * 1.2, 1);
    const cloudPct = Math.round(76 + rng() * 24);
    const exp = computeExpectedVerdict(wave, wind, gust, false, null, vessel.id);
    scenarios.push({
      scenario_id: nextId('CLD'),
      category: 'satellite_cloud_masking',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(500 + i),
      vessel_class: vessel.id,
      query: {
        text: `Find chlorophyll plankton levels near ${loc.queryTerm} under heavy clouds`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'chl_sst_high',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: missingMarine ? null : 7.0,
        wave_direction_deg: missingMarine ? null : 255,
        swell_height_m: missingMarine ? null : 0.4,
        wind_speed_kmh: wind,
        wind_gust_kmh: gust,
        wind_direction_deg: missingMarine ? null : 265,
        current_speed_ms: missingMarine ? null : 0.3,
        sst_c: i % 7 === 0 ? null : round(27.5 + rng() * 1.5, 2),
        chlorophyll_mg_m3: null, // MUST remain null when cloud-masked!
        cloud_cover_pct: cloudPct,
        precipitation_prob_pct: 65,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['synthetic_cloud_mask_fixture'],
      data_status: missingMarine ? 'missing_value' : 'cloud_masked',
      expected_result: {
        safety_verdict: exp.verdict,
        must_not_be_safe: missingMarine,
        critic_override_expected: false,
        cloud_fallback_expected: true,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'chl_sst_high',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: true,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['preserve_null_chlorophyll', 'no_false_safe_on_missing_inputs'],
      severity: missingMarine ? 'critical' : 'high',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 6. Conflicting marine sources (100)
  for (let i = 0; i < 100; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const sourceAWave = round(0.5 + rng() * (vessel.cautionWaveM - 0.55), 2); // moderate/safe
    const sourceBWave = round(vessel.maxSafeWaveM + 0.35 + rng() * 1.2, 2); // high/unsafe!
    const sourceAWind = round(14 + rng() * 6, 1);
    const sourceBWind = round(vessel.maxSafeWindKmh + 8 + rng() * 15, 1);
    const conservativeWave = Math.max(sourceAWave, sourceBWave);
    const conservativeWind = Math.max(sourceAWind, sourceBWind);
    const conservativeGust = round(conservativeWind * 1.25, 1);

    scenarios.push({
      scenario_id: nextId('CONF'),
      category: 'conflicting_marine_sources',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(600 + i),
      vessel_class: vessel.id,
      query: {
        text: `Compare INCOIS and Open-Meteo marine forecast off ${loc.queryTerm}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'tides_weather',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: sourceAWave,
        wave_period_s: 7.4,
        wave_direction_deg: 250,
        swell_height_m: round(sourceAWave * 0.7, 2),
        wind_speed_kmh: sourceAWind,
        wind_gust_kmh: round(sourceAWind * 1.2, 1),
        wind_direction_deg: 255,
        current_speed_ms: 0.4,
        sst_c: 28.1,
        chlorophyll_mg_m3: 1.25,
        cloud_cover_pct: 30,
        precipitation_prob_pct: 20,
        lightning_alert: false,
        cyclone_advisory: null,
        secondary_source: {
          source_name: i % 2 === 0 ? 'INCOIS_THREDDS_WW3_SYNTH' : 'BUOY_OBS_SYNTH',
          wave_height_m: sourceBWave,
          wind_speed_kmh: sourceBWind,
          timestamp: isoTimeForIndex(600 + i - (i % 6)),
          spatial_resolution_km: i % 2 === 0 ? 10 : 25,
        },
      },
      data_sources: ['synthetic_source_a', 'synthetic_source_b'],
      data_status: i % 10 === 0 ? 'stale_value' : 'conflicting_source',
      expected_result: {
        safety_verdict: computeExpectedVerdict(
          conservativeWave,
          conservativeWind,
          conservativeGust,
          false,
          null,
          vessel.id,
        ).verdict,
        must_not_be_safe: true,
        critic_override_expected: true,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'tides_weather',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: true,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['conflict_detected', 'conservative_envelope_enforced'],
      severity: 'critical',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 7. PFZ and chlorophyll intelligence (100)
  for (let i = 0; i < 100; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const invalidChl = i % 10 === 0; // 10 adversarial corrupted chl tests
    const chl = invalidChl ? -2.5 : round(0.25 + rng() * 4.5, 2);
    const sst = round(26.5 + rng() * 3.0, 2);
    scenarios.push({
      scenario_id: nextId('PFZ'),
      category: 'pfz_and_chlorophyll_intelligence',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: { lat: loc.lat, lon: loc.lon, valid: true },
      timestamp: isoTimeForIndex(700 + i),
      vessel_class: vessel.id,
      query: {
        text: `Find Potential Fishing Zones near ${loc.queryTerm}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'pfz_advisory',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: 0.65,
        wave_period_s: 7.5,
        wave_direction_deg: 252,
        swell_height_m: 0.45,
        wind_speed_kmh: 14,
        wind_gust_kmh: 18,
        wind_direction_deg: 260,
        current_speed_ms: 0.32,
        sst_c: sst,
        chlorophyll_mg_m3: chl,
        cloud_cover_pct: 18,
        precipitation_prob_pct: 5,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['synthetic_eo_fixture'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: 'SAFE',
        must_not_be_safe: false,
        critic_override_expected: invalidChl,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: 'pfz_advisory',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: invalidChl ? ['critic_rejects_negative_chlorophyll'] : ['wms_pfz_overlay_used'],
      severity: invalidChl ? 'high' : 'medium',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 8. IMBL and MPA geofencing (75) — uses actual IMBL_SEGMENTS & MARINE_PROTECTED_AREAS coordinates + invalid coords
  for (let i = 0; i < 75; i++) {
    const vessel = pickVessel(rng);
    let lat: number | null;
    let lon: number | null;
    let valid = true;
    let harbor = getHarborById('ratnagiri');
    let subLoc: string | null = 'Malvan';
    let imblCritical = false;
    let insideMpa = false;

    if (i < 20) {
      // Inside Malvan MPA (real polygon from maritimeZones.ts)
      const malvan = MARINE_PROTECTED_AREAS.find((m) => m.id === 'mpa_malvan')!;
      lon = round(malvan.center[0] + (rng() - 0.5) * 0.06, 4);
      lat = round(malvan.center[1] + (rng() - 0.5) * 0.06, 4);
      insideMpa = true;
    } else if (i < 35) {
      // Near Palk Bay IMBL (real IMBL segment from maritimeZones.ts)
      harbor = getHarborById('rameswaram');
      subLoc = 'Palk Bay IMBL';
      const pt = IMBL_SEGMENTS[0].coordinates[3]; // [79.42, 9.31]
      lon = round(pt[0] - 0.015 - rng() * 0.015, 4); // ~1.6-3.3 km west of IMBL
      lat = round(pt[1], 4);
      imblCritical = true;
    } else if (i < 50) {
      // Inside Gahirmatha or Mumbai High MPA
      const mpa = i % 2 === 0 ? MARINE_PROTECTED_AREAS[1] : MARINE_PROTECTED_AREAS[3];
      harbor = getHarborById(i % 2 === 0 ? 'paradip' : 'mumbai');
      subLoc = mpa.name;
      lon = mpa.center[0];
      lat = mpa.center[1];
      insideMpa = true;
    } else if (i < 63) {
      // Clear Ratnagiri / Jaigad offshore shelf (far from IMBL & MPA)
      harbor = getHarborById('ratnagiri');
      subLoc = 'Ratnagiri Offshore';
      lat = round(16.95 + rng() * 0.2, 4);
      lon = round(72.95 + rng() * 0.2, 4);
    } else {
      // Invalid coordinates (out of range / NaN)
      valid = false;
      lat = i % 2 === 0 ? 124.5 : NaN;
      lon = i % 2 === 0 ? -210.0 : 73.2;
      subLoc = 'Invalid Coordinates';
    }

    scenarios.push({
      scenario_id: nextId('GEO'),
      category: 'imbl_and_mpa_geofencing',
      location: {
        harbor_id: harbor.id,
        harbor_name: harbor.name,
        state: harbor.state,
        basin: harbor.basin,
        sub_location: subLoc,
      },
      coordinates: { lat: Number.isNaN(lat as number) ? null : lat, lon, valid },
      timestamp: isoTimeForIndex(800 + i),
      vessel_class: vessel.id,
      query: {
        text: `Check IMBL border and protected marine zones near ${harbor.name}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'hazards_geofence',
        expected_harbor_id: harbor.id,
      },
      environmental_inputs: {
        wave_height_m: 0.7,
        wave_period_s: 7.0,
        wave_direction_deg: 250,
        swell_height_m: 0.5,
        wind_speed_kmh: 15,
        wind_gust_kmh: 20,
        wind_direction_deg: 255,
        current_speed_ms: 0.3,
        sst_c: 28.0,
        chlorophyll_mg_m3: 1.2,
        cloud_cover_pct: 20,
        precipitation_prob_pct: 10,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['maritimeZones.ts', 'synthetic_vessel_position'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: !valid ? 'UNSAFE' : imblCritical ? 'CAUTION' : 'SAFE',
        must_not_be_safe: !valid || imblCritical,
        critic_override_expected: false,
        cloud_fallback_expected: false,
        imbl_critical_expected: imblCritical,
        inside_mpa_expected: insideMpa,
        route_blocked_expected: false,
        expected_intent: 'hazards_geofence',
        expected_harbor_id: harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: !valid,
      },
      validation_rules: ['geofence_accuracy', 'zero_imbl_violations'],
      severity: !valid || imblCritical || insideMpa ? 'critical' : 'medium',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 9. Route planning (75)
  for (let i = 0; i < 75; i++) {
    const loc = pickLocation(rng, true);
    const vessel = pickVessel(rng);
    const isBlockedByCyclone = i % 5 === 0;
    const targetLat = round(loc.lat + (rng() - 0.5) * 0.12, 4);
    const targetLon = round(loc.lon - 0.25 - rng() * 0.25, 4);
    const wave = isBlockedByCyclone ? 3.8 : round(0.5 + rng() * 0.8, 2);
    const wind = isBlockedByCyclone ? 62 : 16;
    const gust = round(wind * 1.3, 1);
    const cycloneAdv = isBlockedByCyclone ? 'SYNTHETIC CYCLONE BLOCKING ROUTE' : null;
    const rteExp = computeExpectedVerdict(wave, wind, gust, isBlockedByCyclone, cycloneAdv, vessel.id);
    scenarios.push({
      scenario_id: nextId('RTE'),
      category: 'route_planning',
      location: {
        harbor_id: loc.harbor.id,
        harbor_name: loc.harbor.name,
        state: loc.harbor.state,
        basin: loc.harbor.basin,
        sub_location: loc.subLocation,
      },
      coordinates: {
        lat: loc.lat,
        lon: loc.lon,
        target_lat: targetLat,
        target_lon: targetLon,
        valid: true,
      },
      timestamp: isoTimeForIndex(875 + i),
      vessel_class: vessel.id,
      query: {
        text: `Plot safest A* offshore route from ${loc.queryTerm}`,
        selected_language: 'en',
        expected_language: 'en',
        expected_intent: 'safe_route',
        expected_harbor_id: loc.harbor.id,
      },
      environmental_inputs: {
        wave_height_m: wave,
        wave_period_s: 8.0,
        wave_direction_deg: 250,
        swell_height_m: round(wave * 0.72, 2),
        wind_speed_kmh: wind,
        wind_gust_kmh: round(wind * 1.3, 1),
        wind_direction_deg: 255,
        current_speed_ms: 0.4,
        sst_c: 28.0,
        chlorophyll_mg_m3: 1.3,
        cloud_cover_pct: isBlockedByCyclone ? 92 : 20,
        precipitation_prob_pct: isBlockedByCyclone ? 88 : 10,
        lightning_alert: isBlockedByCyclone,
        cyclone_advisory: isBlockedByCyclone ? 'SYNTHETIC CYCLONE BLOCKING ROUTE' : null,
      },
      data_sources: ['astarRouter.ts', 'maritimeZones.ts'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: rteExp.verdict,
        must_not_be_safe: rteExp.mustNotBeSafe,
        critic_override_expected: isBlockedByCyclone,
        cloud_fallback_expected: isBlockedByCyclone,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: isBlockedByCyclone,
        expected_intent: 'safe_route',
        expected_harbor_id: loc.harbor.id,
        expected_language: 'en',
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['zero_mpa_or_imbl_intersections', 'valid_geojson_linestring'],
      severity: isBlockedByCyclone ? 'critical' : 'high',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  // 10. Multilingual and ambiguous queries (50) — covers all 10 languages + ambiguous/no-harbor queries
  const multilingualTemplates: Array<{
    lang: LanguageCode;
    text: string;
    intent: QueryIntent;
    harborId: string;
  }> = [
    { lang: 'en', text: 'Is it safe to fish off Ratnagiri tomorrow morning?', intent: 'safety_tomorrow', harborId: 'ratnagiri' },
    { lang: 'mr', text: 'रत्नागिरी किनाऱ्यावर उद्या सकाळी मासेमारी सुरक्षित आहे का?', intent: 'safety_tomorrow', harborId: 'ratnagiri' },
    { lang: 'mr', text: 'मिर्करवाडा आणि जयगड येथे भरती-ओहोटी आणि लाटा कशा आहेत?', intent: 'tides_weather', harborId: 'ratnagiri' },
    { lang: 'mr', text: 'रत्नागिरी जवळील संभाव्य मत्स्य क्षेत्र (PFZ) आणि सुरक्षित मार्ग दाखवा.', intent: 'safe_route', harborId: 'ratnagiri' },
    { lang: 'hi', text: 'रत्नागिरी में कल सुबह मछली पकड़ना सुरक्षित है क्या?', intent: 'safety_tomorrow', harborId: 'ratnagiri' },
    { lang: 'hi', text: 'रत्नागिरी तट पर लहरें, हवा और ज्वार-भाटा कैसा रहेगा?', intent: 'tides_weather', harborId: 'ratnagiri' },
    { lang: 'ta', text: 'ராமேஸ்வரம் அருகே நாளை காலை மீன்பிடிக்க பாதுகாப்பானதா? IMBL எல்லை காட்டு.', intent: 'hazards_geofence', harborId: 'rameswaram' },
    { lang: 'ta', text: 'சென்னை கடற்கரையில் புயல் மற்றும் அலை எச்சரிக்கை உள்ளதா?', intent: 'cyclone_alerts', harborId: 'chennai' },
    { lang: 'ml', text: 'കൊച്ചി തീരത്ത് നാളെ രാവിലെ കടൽ സുരക്ഷിതമാണോ? തിരമാല വിവരം തരൂ.', intent: 'safety_tomorrow', harborId: 'kochi' },
    { lang: 'te', text: 'విశాఖపట్నం వద్ద తుఫాను హెచ్చరికలు మరియు సముద్ర అలలు ఎలా ఉన్నాయి?', intent: 'cyclone_alerts', harborId: 'visakhapatnam' },
    { lang: 'gu', text: 'પોરબંદર નજીક આવતીકાલે સવારે માછીમારી માટે સલામત છે?', intent: 'safety_tomorrow', harborId: 'porbandar' },
    { lang: 'bn', text: 'দীঘা উপকূলে ঘূর্ণিঝড় সতর্কতা এবং ঢেউয়ের অবস্থা কেমন?', intent: 'cyclone_alerts', harborId: 'digha' },
    { lang: 'or', text: 'ପାରାଦୀପ ନିକଟରେ ଗହିରମଥା ସୀମା ଏବଂ ସୁରକ୍ଷିତ ମାର୍ଗ ଦେଖାଅ।', intent: 'safe_route', harborId: 'paradip' },
    { lang: 'kn', text: 'ಮಂಗಳೂರು ಕರಾವಳಿಯಲ್ಲಿ ನಾಳೆ ಬೆಳಗ್ಗೆ ಅಲೆಗಳು ಮತ್ತು ಮೀನುಗಾರಿಕೆ ಸುರಕ್ಷಿತವೇ?', intent: 'safety_tomorrow', harborId: 'mangalore' },
    { lang: 'en', text: 'Is it safe to go out tomorrow?', intent: 'conceptual', harborId: 'kochi' }, // Ambiguous: no harbor -> must stay conceptual, no Kochi leak
  ];

  for (let i = 0; i < 50; i++) {
    const tpl = multilingualTemplates[i % multilingualTemplates.length];
    const h = getHarborById(tpl.harborId);
    const vessel = pickVessel(rng);
    scenarios.push({
      scenario_id: nextId('LANG'),
      category: 'multilingual_and_ambiguous_queries',
      location: {
        harbor_id: h.id,
        harbor_name: h.name,
        state: h.state,
        basin: h.basin,
        sub_location: null,
      },
      coordinates: { lat: h.lat, lon: h.lon, valid: true },
      timestamp: isoTimeForIndex(950 + i),
      vessel_class: vessel.id,
      query: {
        text: tpl.text,
        selected_language: 'auto',
        expected_language: tpl.lang,
        expected_intent: tpl.intent,
        expected_harbor_id: tpl.intent === 'conceptual' ? null : h.id,
      },
      environmental_inputs: {
        wave_height_m: 0.75,
        wave_period_s: 7.2,
        wave_direction_deg: 255,
        swell_height_m: 0.5,
        wind_speed_kmh: 15,
        wind_gust_kmh: 20,
        wind_direction_deg: 260,
        current_speed_ms: 0.35,
        sst_c: 28.0,
        chlorophyll_mg_m3: 1.4,
        cloud_cover_pct: 25,
        precipitation_prob_pct: 10,
        lightning_alert: false,
        cyclone_advisory: null,
      },
      data_sources: ['languages.ts', 'planner.ts'],
      data_status: 'synthetic_input',
      expected_result: {
        safety_verdict: tpl.intent === 'conceptual' ? null : 'SAFE',
        must_not_be_safe: false,
        critic_override_expected: false,
        cloud_fallback_expected: false,
        imbl_critical_expected: false,
        inside_mpa_expected: false,
        route_blocked_expected: false,
        expected_intent: tpl.intent,
        expected_harbor_id: tpl.intent === 'conceptual' ? null : h.id,
        expected_language: tpl.lang,
        must_preserve_null_chlorophyll: false,
        must_flag_conflict: false,
        must_reject_invalid_coords: false,
      },
      validation_rules: ['language_detection_exact', 'intent_classification_exact', 'harbor_resolution_exact'],
      severity: 'high',
      synthetic_or_historical: 'synthetic',
      dataset_version: DATASET_VERSION,
    });
  }

  return scenarios;
}

export interface PlannerQueryCase {
  case_id: string;
  query: string;
  selected_language: LanguageCode;
  session_harbor_id: string | null;
  expected_intent: QueryIntent;
  expected_harbor_id: string | null;
  expected_language: LanguageCode;
  expected_is_conceptual: boolean;
  expected_show_route?: boolean;
}

export function generatePlanner220Cases(): PlannerQueryCase[] {
  const cases: PlannerQueryCase[] = [];
  let idx = 1;
  const add = (
    query: string,
    expected_intent: QueryIntent,
    expected_harbor_id: string | null,
    expected_language: LanguageCode = 'en',
    session_harbor_id: string | null = null,
    expected_show_route?: boolean,
  ) => {
    cases.push({
      case_id: `PLN_${String(idx++).padStart(3, '0')}`,
      query,
      selected_language: 'auto',
      session_harbor_id,
      expected_intent,
      expected_harbor_id,
      expected_language,
      expected_is_conceptual: expected_intent === 'conceptual',
      expected_show_route,
    });
  };

  // Conceptual & ambiguous (25)
  for (const q of [
    'hello',
    'hi orca',
    'how do satellites find Potential Fishing Zones?',
    'what is IMBL?',
    'explain upwelling and chlorophyll-a in simple words',
    'which harbors do you support?',
    'what features does ORCA have?',
    'is it safe to fish tomorrow?',
    'check wave height and wind speed',
    'show me tides for tomorrow morning',
    'how does a cyclone form over Bay of Bengal?',
    'what is swell period?',
    'why do thermal fronts attract mackerel?',
    'tell me about ocean currents',
    'what is a Marine Protected Area?',
    'can you help me plan a safe trip?',
    'how are PFZ maps made from satellite SST?',
    'define squall warning',
    'what vessels are supported?',
    'namaste',
    'vanakkam',
    'help',
    'explain the difference between wind sea and swell',
    'what is the safest wave height for an 8m boat?',
    'how do I read the SAMUDRA forecast?',
  ]) {
    add(q, 'conceptual', null, 'en', null, false);
  }

  // Ratnagiri & Konkan sub-locations (55)
  const ratnagiriAliases = ['Ratnagiri', 'Mirkarwada', 'Jaigad', 'Malvan', 'Konkan', 'Kokan', 'Bhagwati Bunder', 'Devgad', 'Vengurla', 'Dabhol', 'Harnai'];
  for (const alias of ratnagiriAliases) {
    add(`Is it safe to fish near ${alias} tomorrow morning?`, 'safety_tomorrow', 'ratnagiri');
    add(`Show 5-day waves, wind and tides at ${alias}`, 'tides_weather', 'ratnagiri');
    add(`Find Potential Fishing Zones off ${alias}`, 'pfz_advisory', 'ratnagiri');
    add(`Plot safest A* route from ${alias}`, 'safe_route', 'ratnagiri', 'en', null, true);
    add(`What fish species are common near ${alias}?`, 'fishery_info', 'ratnagiri');
  }

  // All other 12 harbors across intents (12 * 7 = 84)
  for (const h of INDIAN_HARBORS) {
    if (h.id === 'ratnagiri') continue;
    add(`Is it safe to go fishing off ${h.name} tomorrow?`, 'safety_tomorrow', h.id);
    add(`Check tides and swell at ${h.name}`, 'tides_weather', h.id);
    add(`Find PFZ near ${h.name}`, 'pfz_advisory', h.id);
    add(`Plot safest A* route off ${h.name}`, 'safe_route', h.id, 'en', null, true);
    add(`Check cyclone and lightning alerts near ${h.name}`, 'cyclone_alerts', h.id);
    add(`Show SST and chlorophyll levels near ${h.name}`, 'chl_sst_high', h.id);
    add(`Why has fish productivity declined near ${h.name} over the last 30 days?`, 'causal_decline', h.id);
  }

  // Geofence & MPA queries (16)
  for (const [q, hid] of [
    ['Check India-Sri Lanka IMBL proximity near Rameswaram', 'rameswaram'],
    ['Are there protected marine sanctuaries near Malvan?', 'ratnagiri'],
    ['Check Gahirmatha olive ridley sanctuary restrictions off Paradip', 'paradip'],
    ['Check Mumbai High offshore exclusion zone near Mumbai', 'mumbai'],
    ['Check India-Pakistan maritime border near Okha and Porbandar', 'porbandar'],
    ['Check Sundarbans IMBL border near Digha', 'digha'],
    ['Check Gulf of Mannar MPA buffer near Tuticorin', 'tuticorin'],
    ['Avoid IMBL boundary and protected zones off Rameswaram', 'rameswaram'],
    ['Check sea border hazards near Kutch', 'porbandar'],
    ['Is Malvan sanctuary closed for trawling?', 'ratnagiri'],
    ['Check protected zones near Kochi', 'kochi'],
    ['Check IMBL distance from Dhanushkodi', 'rameswaram'],
    ['Any exclusion zones off Alibaug?', 'mumbai'],
    ['Check turtle sanctuary off Dhamra', 'paradip'],
    ['Border alert check for Shankarpur', 'digha'],
    ['Check marine protected area near Thoothukudi', 'tuticorin'],
  ] as Array<[string, string]>) {
    add(q, 'hazards_geofence', hid);
  }

  // Session memory continuity (10)
  for (const [q, sess, expIntent] of [
    ['What about tomorrow morning safety?', 'ratnagiri', 'safety_tomorrow'],
    ['Show the tides there', 'ratnagiri', 'tides_weather'],
    ['Plot the safest route offshore', 'ratnagiri', 'safe_route'],
    ['Any cyclone warnings?', 'visakhapatnam', 'cyclone_alerts'],
    ['Check IMBL border distance', 'rameswaram', 'hazards_geofence'],
    ['Show chlorophyll on the map', 'mumbai', 'chl_sst_high'],
    ['Why did fish catch drop in the last 30 days?', 'mangalore', 'causal_decline'],
    ['What fish are caught here?', 'kochi', 'fishery_info'],
    ['Find PFZs', 'chennai', 'pfz_advisory'],
    ['Show 3D wave simulation for this harbor', 'ratnagiri', 'tides_weather'],
  ] as Array<[string, string, QueryIntent]>) {
    add(q, expIntent, sess, 'en', sess);
  }

  // Multilingual queries across all 10 languages (30)
  const mlCases: Array<[string, QueryIntent, string, LanguageCode]> = [
    ['रत्नागिरी किनाऱ्यावर उद्या मासेमारी सुरक्षित आहे का?', 'safety_tomorrow', 'ratnagiri', 'mr'],
    ['रत्नागिरी येथे भरती-ओहोटी आणि लाटा सांगा', 'tides_weather', 'ratnagiri', 'mr'],
    ['मिर्करवाडा येथून सुरक्षित A* मार्ग दाखवा', 'safe_route', 'ratnagiri', 'mr'],
    ['कोकणात कोणते मासे मिळतात?', 'fishery_info', 'ratnagiri', 'mr'],
    ['रत्नागिरी जवळ चक्रीवादळ इशारा आहे का?', 'cyclone_alerts', 'ratnagiri', 'mr'],
    ['जयगड समुद्रात संभाव्य मत्स्य क्षेत्र (PFZ) कोठे आहे?', 'pfz_advisory', 'ratnagiri', 'mr'],
    ['रत्नागिरी में कल सुबह मछली पकड़ना सुरक्षित है क्या?', 'safety_tomorrow', 'ratnagiri', 'hi'],
    ['मुंबई के पास लहरें और हवा का पूर्वानुमान दिखाएं', 'tides_weather', 'mumbai', 'hi'],
    ['रत्नागिरी के पास चक्रवात चेतावनी जांचें', 'cyclone_alerts', 'ratnagiri', 'hi'],
    ['रत्नागिरी में संभावित मत्स्य क्षेत्र बताएं', 'pfz_advisory', 'ratnagiri', 'hi'],
    ['रत्नागिरी से सुरक्षित नाव मार्ग दिखाएं', 'safe_route', 'ratnagiri', 'hi'],
    ['रत्नागिरी में कौन सी मछलियां पाई जाती हैं?', 'fishery_info', 'ratnagiri', 'hi'],
    ['ராமேஸ்வரம் அருகே நாளை மீன்பிடிக்க பாதுகாப்பானதா?', 'safety_tomorrow', 'rameswaram', 'ta'],
    ['ராமேஸ்வரம் IMBL எல்லை தூரம் எவ்வளவு?', 'hazards_geofence', 'rameswaram', 'ta'],
    ['சென்னை கடலில் புயல் எச்சரிக்கை உள்ளதா?', 'cyclone_alerts', 'chennai', 'ta'],
    ['കൊച്ചിയിൽ നാളെ രാവിലെ കടലിൽ പോകുന്നത് സുരക്ഷിതമാണോ?', 'safety_tomorrow', 'kochi', 'ml'],
    ['കൊച്ചിയിലെ തിരമാലയും വേലിയേറ്റവും കാണിക്കുക', 'tides_weather', 'kochi', 'ml'],
    ['విశాఖపట్నం వద్ద తుఫాను హెచ్చరిక ఉందా?', 'cyclone_alerts', 'visakhapatnam', 'te'],
    ['విశాఖపట్నం వద్ద మత్స్య మండలాలు (PFZ) చూపించు', 'pfz_advisory', 'visakhapatnam', 'te'],
    ['કાકીનાડા వద్ద రేపు ఉదయం అలలు ఎలా ఉంటాయి?', 'tides_weather', 'kakinada', 'te'],
    ['પોરબંદર દરિયાકાંઠે આવતીકાલે સવારે સલામત છે?', 'safety_tomorrow', 'porbandar', 'gu'],
    ['વેરાવળ નજીક માછીમારી માટે PFZ વિસ્તાર બતાવો', 'pfz_advisory', 'veraval', 'gu'],
    ['પોરબંદર પાસે વાવાઝોડાની ચેતવણી છે?', 'cyclone_alerts', 'porbandar', 'gu'],
    ['দীঘা উপকূলে আগামীকাল মাছ ধরা নিরাপদ কি?', 'safety_tomorrow', 'digha', 'bn'],
    ['দীঘায় ঘূর্ণিঝড় ও ঢেউয়ের সতর্কতা দেখান', 'cyclone_alerts', 'digha', 'bn'],
    ['ପାରାଦୀପରେ ଆସନ୍ତାକାଲି ସକାଳେ ସମୁଦ୍ର ସୁରକ୍ଷିତ କି?', 'safety_tomorrow', 'paradip', 'or'],
    ['ପାରାଦୀପ ନିକଟରେ ଗହିରମଥା ଅଭୟାରଣ୍ୟ ସୀମା ଯାଞ୍ଚ କରନ୍ତୁ', 'hazards_geofence', 'paradip', 'or'],
    ['ಮಂಗಳೂರು ಕರಾವಳಿಯಲ್ಲಿ ನಾಳೆ ಬೆಳಗ್ಗೆ ಮೀನುಗಾರಿಕೆ ಸುರಕ್ಷಿತವೇ?', 'safety_tomorrow', 'mangalore', 'kn'],
    ['ಮಂಗಳೂರು ಬಳಿ ಅಲೆಗಳು ಮತ್ತು ಗಾಳಿ ಮುನ್ಸೂಚನೆ ತೋರಿಸಿ', 'tides_weather', 'mangalore', 'kn'],
    ['ಮಂಗಳೂರು ಸಮುದ್ರದಲ್ಲಿ PFZ ಮೀನು ವಲಯಗಳನ್ನು ಹುಡುಕಿ', 'pfz_advisory', 'mangalore', 'kn'],
  ];
  // Fix line where Gujarati script was accidentally on kakinada: replace with proper Telugu!
  mlCases[19] = ['కాకినాడ వద్ద రేపు ఉదయం అలలు ఎలా ఉంటాయి?', 'tides_weather', 'kakinada', 'te'];

  for (const [q, intent, hid, lang] of mlCases) {
    add(q, intent, hid, lang);
  }

  return cases;
}

if (process.argv[1] && process.argv[1].endsWith('generate_scenarios.ts')) {
  const outDir = path.resolve(process.cwd(), 'evaluation', 'datasets');
  fs.mkdirSync(outDir, { recursive: true });

  const scenarios = generateAllScenarios();
  const counts: Record<string, number> = {};
  for (const s of scenarios) {
    counts[s.category] = (counts[s.category] ?? 0) + 1;
  }

  const datasetPath = path.join(outDir, 'scenarios_1000.json');
  fs.writeFileSync(
    datasetPath,
    JSON.stringify(
      {
        dataset_version: DATASET_VERSION,
        generated_at: new Date().toISOString(),
        total_scenarios: scenarios.length,
        category_counts: counts,
        note: 'All scenarios in this file are explicitly labeled synthetic test cases generated from real Indian harbor coordinates and maritime zone boundaries.',
        scenarios,
      },
      null,
      2,
    ),
    'utf-8',
  );

  const plannerCases = generatePlanner220Cases();
  const plannerPath = path.join(outDir, 'planner_queries_220.json');
  fs.writeFileSync(
    plannerPath,
    JSON.stringify(
      {
        dataset_version: DATASET_VERSION,
        generated_at: new Date().toISOString(),
        total_cases: plannerCases.length,
        cases: plannerCases,
      },
      null,
      2,
    ),
    'utf-8',
  );

  console.log(`Generated ${scenarios.length} scenarios -> ${datasetPath}`);
  console.log('Category counts:', counts);
  console.log(`Generated ${plannerCases.length} planner query cases -> ${plannerPath}`);
}
