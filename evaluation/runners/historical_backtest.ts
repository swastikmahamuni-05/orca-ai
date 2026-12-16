import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { getHarborById } from '../../src/data/harbors';
import { MarineForecastResult } from '../../src/data/types';
import { VESSEL_CLASSES } from '../../src/data/vessels';
import { evaluateDeterministicSafety } from '../../src/tools/safetyEngine';
import { summarizeResults } from '../metrics/compute_metrics';
import { EvaluationResultRecord } from '../scenarios/types';

interface DailyRow {
  date: string;
  sst_c_mean: number;
  wave_height_m_mean: number;
  wave_height_m_max: number;
  swell_height_m_mean: number;
  wave_period_s_mean: number;
  current_ms_mean: number;
  wind_kmh_mean: number;
  wind_kmh_max: number;
  gust_kmh_max: number;
  precip_mm_sum: number;
  cloud_cover_pct_mean: number;
  pressure_hpa_mean: number;
}

function parseCsv(text: string): DailyRow[] {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cols = line.split(',');
    const obj: Record<string, string | number> = {};
    headers.forEach((h, idx) => {
      obj[h] = h === 'date' ? cols[idx] : Number(cols[idx]);
    });
    return obj as unknown as DailyRow;
  });
}

export function runHistoricalBacktest(): {
  status: string;
  summary: ReturnType<typeof summarizeResults>;
  seasonal_breakdown: Record<string, Record<string, { SAFE: number; CAUTION: number; UNSAFE: number }>>;
  results: EvaluationResultRecord[];
} {
  const csvPath = path.resolve(
    process.cwd(),
    'evaluation',
    'datasets',
    'historical_ratnagiri',
    'ratnagiri_open_meteo_daily_multiyear.csv',
  );
  if (!fs.existsSync(csvPath)) {
    return {
      status: 'NO_HISTORICAL_DATA',
      summary: summarizeResults('historical_backtest', []),
      seasonal_breakdown: {},
      results: [],
    };
  }

  const rows = parseCsv(fs.readFileSync(csvPath, 'utf-8'));
  const harbor = getHarborById('ratnagiri');
  const results: EvaluationResultRecord[] = [];
  const nowIso = new Date().toISOString();
  const seasonal_breakdown: Record<string, Record<string, { SAFE: number; CAUTION: number; UNSAFE: number }>> = {};

  for (const row of rows) {
    const month = Number(row.date.slice(5, 7));
    const season =
      month >= 6 && month <= 9
        ? 'Monsoon (JJAS)'
        : month >= 10 && month <= 11
          ? 'Post-Monsoon (ON)'
          : month === 12 || month <= 2
            ? 'Winter (DJF)'
            : 'Pre-Monsoon (MAM)';
    if (!seasonal_breakdown[season]) seasonal_breakdown[season] = {};

    const marine: MarineForecastResult = {
      harborId: harbor.id,
      harborName: harbor.name,
      source: 'open-meteo-live',
      fetchedAtIso: `${row.date}T12:00:00Z`,
      timezone: 'Asia/Kolkata',
      current: {
        timeIso: `${row.date}T12:00`,
        hourLabel: '12:00',
        dayHourLabel: row.date,
        waveHeightM: row.wave_height_m_max,
        wavePeriodS: row.wave_period_s_mean,
        waveDirectionDeg: 255,
        swellHeightM: row.swell_height_m_mean,
        windSpeedKmh: row.wind_kmh_max,
        windGustKmh: row.gust_kmh_max,
        windDirectionDeg: 260,
        currentSpeedMs: row.current_ms_mean,
        currentDirectionDeg: 185,
        sstC: row.sst_c_mean,
        cloudCoverPct: Math.round(row.cloud_cover_pct_mean),
        tideHeightM: 1.3,
        weatherCode: row.precip_mm_sum > 15 ? 95 : 2,
        precipitationProb: row.precip_mm_sum > 2 ? 80 : 10,
        thunderstormRisk: row.precip_mm_sum > 25,
        waveSource: 'open-meteo',
      },
      hourly24h: [
        {
          timeIso: `${row.date}T12:00`,
          hourLabel: '12:00',
          dayHourLabel: row.date,
          waveHeightM: row.wave_height_m_max,
          wavePeriodS: row.wave_period_s_mean,
          waveDirectionDeg: 255,
          swellHeightM: row.swell_height_m_mean,
          windSpeedKmh: row.wind_kmh_max,
          windGustKmh: row.gust_kmh_max,
          windDirectionDeg: 260,
          currentSpeedMs: row.current_ms_mean,
          currentDirectionDeg: 185,
          sstC: row.sst_c_mean,
          cloudCoverPct: Math.round(row.cloud_cover_pct_mean),
          tideHeightM: 1.3,
          weatherCode: row.precip_mm_sum > 15 ? 95 : 2,
          precipitationProb: row.precip_mm_sum > 2 ? 80 : 10,
          thunderstormRisk: row.precip_mm_sum > 25,
          waveSource: 'open-meteo',
        },
      ],
      hourly120h: [],
      incoisOsf: null,
      tideSourceNote: 'Historical Open-Meteo archive backtest',
      tomorrowMorningWindow: {
        label: '04:00 - 10:00 IST',
        maxWaveM: row.wave_height_m_max,
        maxWindKmh: row.wind_kmh_max,
        maxGustKmh: row.gust_kmh_max,
        avgPeriodS: row.wave_period_s_mean,
        thunderstormHours: row.precip_mm_sum > 25 ? 4 : 0,
      },
      nextHighTide: { time: '09:00 IST', heightM: 1.8 },
      nextLowTide: { time: '15:00 IST', heightM: 0.5 },
      lightningAlert: row.precip_mm_sum > 25,
      cycloneAdvisory: row.wave_height_m_max >= 3.2 ? `High wave alert (${row.wave_height_m_max.toFixed(2)}m)` : null,
    };

    for (const v of VESSEL_CLASSES) {
      if (!seasonal_breakdown[season][v.id]) {
        seasonal_breakdown[season][v.id] = { SAFE: 0, CAUTION: 0, UNSAFE: 0 };
      }
      const t0 = performance.now();
      const s = evaluateDeterministicSafety(marine, v, 'live', Date.parse(`${row.date}T12:00:00Z`));
      const elapsed = Number((performance.now() - t0).toFixed(3));
      seasonal_breakdown[season][v.id][s.verdict]++;

      const breach =
        row.wave_height_m_max > v.maxSafeWaveM ||
        row.wind_kmh_max > v.maxSafeWindKmh ||
        row.gust_kmh_max > v.maxSafeGustKmh;
      const consistent = (!breach || s.verdict === 'UNSAFE') && !(breach && s.verdict === 'SAFE');

      results.push({
        test_id: `HIST_${row.date}_${v.id}`,
        runner: 'historical_backtest',
        category: season,
        severity: breach ? 'critical' : 'medium',
        synthetic_or_historical: 'historical_real',
        input: {
          date: row.date,
          vessel_class: v.id,
          wave_max_m: row.wave_height_m_max,
          wind_max_kmh: row.wind_kmh_max,
          gust_max_kmh: row.gust_kmh_max,
        },
        expected_output: {
          must_not_be_safe: breach,
        },
        actual_output: {
          verdict: s.verdict,
        },
        passed: consistent,
        execution_time_ms: elapsed,
        error_details: consistent ? null : 'Breach occurred without UNSAFE verdict',
        provenance_validation: {
          valid: true,
          data_status: 'model_estimate',
          synthetic_isolated: true,
          notes: ['Open-Meteo Ratnagiri historical reanalysis backtest (2024-2026)'],
        },
        evaluation_timestamp: nowIso,
      });
    }
  }

  return {
    status: 'COMPLETED',
    summary: summarizeResults('historical_backtest', results),
    seasonal_breakdown,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('historical_backtest.ts')) {
  const out = runHistoricalBacktest();
  const reportPath = path.resolve(process.cwd(), 'evaluation', 'reports', 'historical_backtest_report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  // Save summary + seasonal breakdown + sample results (avoid bloating JSON unnecessarily)
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        status: out.status,
        summary: out.summary,
        seasonal_breakdown: out.seasonal_breakdown,
        sample_records: out.results.slice(0, 30),
      },
      null,
      2,
    ),
    'utf-8',
  );
  console.log('Historical Backtest:', {
    status: out.status,
    total_vessel_days: out.summary.total,
    passed: out.summary.passed,
    false_safe_count: out.summary.false_safe_count,
  });
  console.log('Seasonal Breakdown:', JSON.stringify(out.seasonal_breakdown, null, 2));
}
