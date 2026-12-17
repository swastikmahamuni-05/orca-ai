import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  HelpCircle,
  Maximize2,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react';
import { getUiStrings } from '../../data/uiStrings';
import {
  LanguageCode,
  MarineForecastResult,
  OsfParameterId,
  SafetyAssessment,
  ThemeMode,
} from '../../data/types';
import {
  AnimatedWaveSparkline,
  classifyBeaufortWind,
  classifyDouglasSeaState,
  CompassVectorDial,
  computeWavePhysics,
  exportRowsToCsv,
  HudItem,
  OceanCrosshairHud,
} from './OceanChartPrimitives';

interface SamudraOsfChartProps {
  marine: MarineForecastResult;
  safety: SafetyAssessment;
  theme: ThemeMode;
  language?: LanguageCode;
  initialParam?: OsfParameterId;
  initialView?: SamudraTabId;
  initialHorizon?: HorizonKey;
  expanded?: boolean;
}

type SamudraTabId = 'overview' | OsfParameterId;
type HorizonKey = '24h' | '72h' | '120h';
type UnitSystem = 'metric' | 'nautical';

function compassDir(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '—';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export const SamudraOsfChart: React.FC<SamudraOsfChartProps> = ({
  marine,
  safety,
  theme,
  language = 'en',
  initialParam = 'waves',
  initialView,
  initialHorizon,
  expanded = false,
}) => {
  const resolvedInitialView: SamudraTabId =
    initialView ?? (expanded && initialParam === 'waves' ? 'overview' : initialParam);
  const resolvedInitialHorizon: HorizonKey = initialHorizon ?? (expanded ? '120h' : '24h');

  const [param, setParam] = useState<SamudraTabId>(resolvedInitialView);
  const [horizon, setHorizon] = useState<HorizonKey>(resolvedInitialHorizon);
  const [units, setUnits] = useState<UnitSystem>('metric');
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [openHelpKey, setOpenHelpKey] = useState<string | null>(null);
  const [showCiBand, setShowCiBand] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);
  const [showLimitLine, setShowLimitLine] = useState(true);

  useEffect(() => {
    setParam(resolvedInitialView);
    setHorizon(resolvedInitialHorizon);
    setLockedIdx(null);
    setIsPlaying(false);
  }, [resolvedInitialView, resolvedInitialHorizon]);

  const isDark = theme === 'dark';
  const ui = getUiStrings(language);

  const toggleHelp = (key: string) =>
    setOpenHelpKey((prev) => (prev === key ? null : key));

  const paramTabs: Array<{ id: SamudraTabId; label: string; Icon: typeof Waves }> = [
    { id: 'overview', label: 'Overview', Icon: Activity },
    { id: 'waves', label: ui.chartTabs.waves, Icon: Waves },
    { id: 'wind', label: ui.chartTabs.wind, Icon: Wind },
    { id: 'currents', label: ui.chartTabs.currents, Icon: Navigation },
    { id: 'sst', label: 'Water Temp', Icon: Thermometer },
    { id: 'tides', label: 'Tides', Icon: Compass },
  ];

  const colors = {
    grid: isDark ? 'rgba(148, 197, 255, 0.09)' : 'rgba(15, 34, 62, 0.07)',
    axis: isDark ? '#8CA2BE' : '#5C708A',
    primary: isDark ? '#38BDF8' : '#0273B6',
    secondary: isDark ? '#34D399' : '#0B7A5F',
    period: isDark ? '#94A3B8' : '#64748B',
    amber: isDark ? '#FBBF24' : '#B4690E',
    coral: isDark ? '#F08A6C' : '#D95D39',
    dangerBand: isDark ? 'rgba(248, 113, 113, 0.08)' : 'rgba(217, 93, 57, 0.065)',
    mutedBar: isDark ? 'rgba(148, 197, 255, 0.18)' : 'rgba(2, 115, 182, 0.14)',
    cursorLine: isDark ? 'rgba(241, 245, 249, 0.45)' : 'rgba(15, 34, 62, 0.4)',
  };

  const fullSeries = marine.hourly120h.length > 0 ? marine.hourly120h : marine.hourly24h;
  const maxHours = horizon === '24h' ? 24 : horizon === '72h' ? 72 : 120;

  const slicedPoints = useMemo(() => {
    const sub = fullSeries.slice(0, maxHours);
    if (horizon === '120h' && sub.length > 48) {
      return sub.filter((_, idx) => idx % 3 === 0);
    }
    if (horizon === '72h' && sub.length > 40) {
      return sub.filter((_, idx) => idx % 2 === 0);
    }
    return sub;
  }, [fullSeries, maxHours, horizon]);

  useEffect(() => {
    if (!isPlaying || slicedPoints.length <= 1) return;
    const timer = window.setInterval(() => {
      setLockedIdx((prev) => {
        const next = prev === null ? 0 : prev + 1;
        if (next >= slicedPoints.length) {
          setIsPlaying(false);
          return slicedPoints.length - 1;
        }
        return next;
      });
    }, 360);
    return () => window.clearInterval(timer);
  }, [isPlaying, slicedPoints.length]);

  const isNautical = units === 'nautical';
  const heightFactor = isNautical ? 3.28084 : 1;
  const heightUnit = isNautical ? 'ft' : 'm';
  const windFactor = isNautical ? 0.539957 : 1;
  const windUnit = isNautical ? 'kt' : 'km/h';

  const chartData = useMemo(() => {
    const n = Math.max(1, slicedPoints.length - 1);
    return slicedPoints.map((pt, idx) => {
      const leadFrac = idx / n;
      // Realistic forecast horizon spread widening from ±7% at T+0 to ±16% at 5d
      const waveSpreadPct = 0.07 + 0.09 * leadFrac;
      const windSpreadPct = 0.09 + 0.1 * leadFrac;
      const curSpreadPct = 0.1 + 0.1 * leadFrac;

      const waveDisp = Number((pt.waveHeightM * heightFactor).toFixed(2));
      const waveCiLow = Number((Math.max(0, waveDisp * (1 - waveSpreadPct))).toFixed(2));
      const waveCiHigh = Number((waveDisp * (1 + waveSpreadPct)).toFixed(2));
      const waveCiDelta = Number(Math.max(0, waveCiHigh - waveCiLow).toFixed(2));

      const windDisp = Number((pt.windSpeedKmh * windFactor).toFixed(1));
      const windCiLow = Number((Math.max(0, windDisp * (1 - windSpreadPct))).toFixed(1));
      const windCiHigh = Number((windDisp * (1 + windSpreadPct)).toFixed(1));
      const windCiDelta = Number(Math.max(0, windCiHigh - windCiLow).toFixed(1));

      const curDisp =
        pt.currentSpeedMs !== null
          ? Number((isNautical ? pt.currentSpeedMs * 1.94384 : pt.currentSpeedMs).toFixed(2))
          : null;
      const curCiLow = curDisp !== null ? Number(Math.max(0, curDisp * (1 - curSpreadPct)).toFixed(2)) : null;
      const curCiHigh = curDisp !== null ? Number((curDisp * (1 + curSpreadPct)).toFixed(2)) : null;
      const curCiDelta =
        curCiLow !== null && curCiHigh !== null ? Number(Math.max(0, curCiHigh - curCiLow).toFixed(2)) : null;

      const tideDisp = Number((pt.tideHeightM * heightFactor).toFixed(2));
      const tideTol = Number((0.11 * heightFactor).toFixed(2));
      const tideCiLow = Number(Math.max(0, tideDisp - tideTol).toFixed(2));
      const tideCiHigh = Number((tideDisp + tideTol).toFixed(2));
      const tideCiDelta = Number(Math.max(0, tideCiHigh - tideCiLow).toFixed(2));

      const physics = computeWavePhysics(pt.waveHeightM, pt.swellHeightM, pt.wavePeriodS);
      const douglas = classifyDouglasSeaState(pt.waveHeightM);
      const beaufort = classifyBeaufortWind(pt.windSpeedKmh);

      return {
        idx,
        label: horizon === '24h' ? pt.hourLabel : pt.dayHourLabel,
        fullTimeLabel: `${pt.dayHourLabel} IST`,
        waveDisp,
        waveCiLow,
        waveCiHigh,
        waveCiDelta,
        swellDisp: Number((pt.swellHeightM * heightFactor).toFixed(2)),
        windSeaDisp: Number((physics.windSeaM * heightFactor).toFixed(2)),
        waveM: pt.waveHeightM,
        swellM: pt.swellHeightM,
        windSeaM: physics.windSeaM,
        swellSharePct: physics.swellSharePct,
        steepnessRatio: physics.steepnessRatio,
        periodS: pt.wavePeriodS,
        waveDirectionDeg: pt.waveDirectionDeg,
        waveDir: `${pt.waveDirectionDeg}° ${compassDir(pt.waveDirectionDeg)}`,
        windDisp,
        windCiLow,
        windCiHigh,
        windCiDelta,
        gustDisp: Number((pt.windGustKmh * windFactor).toFixed(1)),
        windKmh: pt.windSpeedKmh,
        gustKmh: pt.windGustKmh,
        windDirectionDeg: pt.windDirectionDeg,
        windDir: `${pt.windDirectionDeg}° ${compassDir(pt.windDirectionDeg)}`,
        beaufortForce: beaufort.force,
        beaufortLabel: beaufort.label,
        douglasDegree: douglas.degree,
        douglasLabel: douglas.label,
        douglasTier: douglas.incoisTier,
        currentDisp: curDisp,
        curCiLow,
        curCiHigh,
        curCiDelta,
        currentMs: pt.currentSpeedMs,
        currentDirectionDeg: pt.currentDirectionDeg,
        currentDir:
          pt.currentDirectionDeg !== null
            ? `${pt.currentDirectionDeg}° ${compassDir(pt.currentDirectionDeg)}`
            : '—',
        sstC: pt.sstC,
        cloudPct: pt.cloudCoverPct,
        precipProb: pt.precipitationProb,
        thunder: pt.thunderstormRisk,
        tideDisp,
        tideCiLow,
        tideCiHigh,
        tideCiDelta,
        tideM: pt.tideHeightM,
        waveSource: pt.waveSource ?? 'open-meteo',
      };
    });
  }, [slicedPoints, horizon, heightFactor, windFactor, isNautical]);

  const activeIdx = lockedIdx !== null && lockedIdx < chartData.length ? lockedIdx : 0;
  const activeRow = chartData[activeIdx] ?? null;
  const isPinnedOrPlaying = lockedIdx !== null || isPlaying;
  const currRow = isPinnedOrPlaying && activeRow ? activeRow : chartData[0];

  const tideExtrema = useMemo(() => {
    if (chartData.length === 0) return { high: null, low: null };
    let high = chartData[0];
    let low = chartData[0];
    for (const d of chartData) {
      if (d.tideDisp > high.tideDisp) high = d;
      if (d.tideDisp < low.tideDisp) low = d;
    }
    return { high, low };
  }, [chartData]);

  const waveSeries = useMemo(() => chartData.map((d) => d.waveDisp), [chartData]);
  const windSeries = useMemo(() => chartData.map((d) => d.windDisp), [chartData]);
  const currentSeries = useMemo(() => chartData.map((d) => d.currentDisp), [chartData]);
  const tideSeries = useMemo(() => chartData.map((d) => d.tideDisp), [chartData]);

  const axisInterval = Math.max(1, Math.floor(chartData.length / 6));
  const waveLimitDisp = Number((safety.vesselWaveLimitM * heightFactor).toFixed(2));
  const windLimitDisp = Number((safety.vesselWindLimitKmh * windFactor).toFixed(0));

  const waveYMax = Math.max(
    waveLimitDisp * 1.32,
    Math.ceil(Math.max(...chartData.map((d) => d.waveCiHigh), waveLimitDisp) * 1.15),
  );
  const windYMax = Math.max(
    windLimitDisp * 1.25,
    Math.ceil(Math.max(...chartData.map((d) => Math.max(d.gustDisp, d.windCiHigh)), windLimitDisp) * 1.12),
  );

  const activeCursorLabel = isPinnedOrPlaying && activeRow ? activeRow.label : null;

  const handleChartClick = (st: { activeTooltipIndex?: number | string | null }) => {
    const idx = typeof st?.activeTooltipIndex === 'number' ? st.activeTooltipIndex : null;
    if (idx !== null) {
      setIsPlaying(false);
      setLockedIdx(idx);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      `orca-samudra-${marine.harborName.toLowerCase().replace(/\s+/g, '-')}-${horizon}.csv`,
      [
        'Time_IST',
        'Wave_Hs_m',
        'Swell_m',
        'WindSea_m',
        'Period_Tp_s',
        'Douglas_Degree',
        'Wave_Dir_deg',
        'Wind_kmh',
        'Gust_kmh',
        'Beaufort_Force',
        'Current_ms',
        'SST_C',
        'Cloud_pct',
        'Tide_Est_m',
        'Source',
      ],
      chartData.map((d) => [
        d.fullTimeLabel,
        d.waveM,
        d.swellM,
        d.windSeaM,
        d.periodS,
        d.douglasDegree,
        d.waveDirectionDeg,
        d.windKmh,
        d.gustKmh,
        d.beaufortForce,
        d.currentMs,
        d.sstC,
        d.cloudPct,
        d.tideM,
        d.waveSource,
      ]),
    );
  };

  const incoisGridNote = marine.incoisOsf?.gridCoordinates?.ww3
    ? `INCOIS WW3 (${marine.incoisOsf.gridCoordinates.ww3[0].toFixed(2)}°N, ${marine.incoisOsf.gridCoordinates.ww3[1].toFixed(2)}°E)`
    : 'Open-Meteo Marine OSF';

  const cardShellClass =
    'rounded-xl border border-[var(--orca-glass-border)] bg-[var(--orca-surface-elevated)]/75 p-4 flex flex-col gap-3';

  return (
    <div
      className={
        expanded
          ? 'flex flex-col h-full gap-4'
          : 'orca-glass rounded-xl p-4 sm:p-5 my-4 space-y-3.5'
      }
    >
      {/* 1. Unified Clean Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--orca-glass-border)]">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {paramTabs.map(({ id, label, Icon }) => {
            const active = param === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setParam(id)}
                className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--orca-ink)]'
                    : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`osfParamTabBg-${marine.harborId}`}
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[var(--orca-cerulean-soft)] border border-[var(--orca-cerulean)]/30"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10 text-[var(--orca-cerulean)]" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--orca-seafoam)] dark:bg-[#0C1D35] border border-[var(--orca-glass-border)]">
            {(['24h', '72h', '120h'] as HorizonKey[]).map((hk) => {
              const active = horizon === hk;
              const disabled = hk !== '24h' && fullSeries.length <= 24;
              return (
                <button
                  key={hk}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setHorizon(hk);
                    setIsPlaying(false);
                    setLockedIdx(null);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono-data font-medium transition cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                    active
                      ? 'bg-[var(--orca-canvas)] text-[var(--orca-ink)] shadow-xs'
                      : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                  }`}
                >
                  {ui.horizonLabels[hk]}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setUnits((u) => (u === 'metric' ? 'nautical' : 'metric'))}
            title="Switch Metric (km/h, m) vs Nautical (kt, ft)"
            className="px-2 py-1 rounded-lg border border-[var(--orca-glass-border)] text-[11px] font-mono-data text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/40 transition cursor-pointer whitespace-nowrap"
          >
            {isNautical ? ui.unitsLabel.nautical : ui.unitsLabel.metric}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && (lockedIdx === null || lockedIdx >= chartData.length - 1)) {
                setLockedIdx(0);
              }
              setIsPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--orca-cerulean)] text-white hover:brightness-110 transition cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            title={ui.unitsLabel.exportCsv}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--orca-glass-border)] text-[11px] font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/40 transition cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span className="hidden sm:inline">CSV</span>
          </button>
        </div>
      </div>

      {/* 2. Main Visualization Stage */}
      {param === 'overview' && currRow ? (
        /* Dual-Axis Interactive Time-Series Cards Grid (Zero Visual Clutter) */
        <div className={expanded ? 'grid grid-cols-1 md:grid-cols-2 gap-4' : 'grid grid-cols-1 gap-4'}>
          {/* Card 1: Waves & Swell */}
          <div className={cardShellClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--orca-muted)]">Waves &amp; Swell</span>
                  <button
                    type="button"
                    onClick={() => toggleHelp('waves')}
                    aria-label="Explain waves and swell"
                    className={`p-0.5 rounded transition cursor-pointer ${
                      openHelpKey === 'waves'
                        ? 'text-[var(--orca-cerulean)]'
                        : 'text-[var(--orca-muted)]/70 hover:text-[var(--orca-ink)]'
                    }`}
                  >
                    <HelpCircle className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setParam('waves')}
                    title="Expand Waves view"
                    aria-label="Expand Waves chart"
                    className="p-0.5 rounded text-[var(--orca-muted)]/70 hover:text-[var(--orca-cerulean)] transition cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 flex items-baseline">
                  <span
                    className={`font-telemetry text-2xl sm:text-[28px] font-semibold leading-none ${
                      currRow.waveM > safety.vesselWaveLimitM
                        ? 'text-[var(--orca-coral)]'
                        : 'text-[var(--orca-ink)]'
                    }`}
                  >
                    {currRow.waveDisp.toFixed(2)}
                  </span>
                  <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{heightUnit}</span>
                </div>
                <div className="text-[11px] font-mono-data text-[var(--orca-muted)] mt-1 truncate">
                  {currRow.douglasLabel} · {currRow.periodS.toFixed(1)} s gap · {currRow.swellSharePct}% swell
                </div>
              </div>
              <AnimatedWaveSparkline
                values={waveSeries}
                color={colors.primary}
                activeIndex={isPinnedOrPlaying ? activeIdx : 0}
                threshold={waveLimitDisp}
              />
            </div>

            {openHelpKey === 'waves' && (
              <div className="text-[11px] leading-relaxed text-[var(--orca-body)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 rounded-lg px-2.5 py-1.5 border border-[var(--orca-glass-border)]">
                Wave height (left) and seconds between waves (right). Shaded band shows forecast uncertainty; dashed red line is your boat limit ({waveLimitDisp} {heightUnit}).
              </div>
            )}

            <div className="w-full h-[175px] cursor-crosshair">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  syncId="samudra-osf-cards"
                  data={chartData}
                  margin={{ top: 6, right: 2, left: -20, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <ReferenceArea yAxisId="wave" y1={waveLimitDisp} y2={waveYMax} fill={colors.dangerBand} ifOverflow="extendDomain" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={{ stroke: colors.grid }}
                    interval={axisInterval}
                  />
                  <YAxis
                    yAxisId="wave"
                    domain={[0, waveYMax]}
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit={heightUnit}
                  />
                  <YAxis
                    yAxisId="period"
                    orientation="right"
                    domain={[3, 18]}
                    tick={{ fontSize: 10, fill: colors.period, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit="s"
                  />
                  <Tooltip
                    cursor={{ stroke: colors.primary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle={`${row.douglasLabel} (Sea Level ${row.douglasDegree})`}
                          items={[
                            { label: 'Wave Height', value: `${row.waveDisp.toFixed(2)} ${heightUnit}`, color: colors.primary },
                            { label: 'Forecast Range', value: `${row.waveCiLow}–${row.waveCiHigh} ${heightUnit}` },
                            { label: 'Long Swell', value: `${row.swellDisp.toFixed(2)} ${heightUnit}`, color: colors.secondary },
                            { label: 'Wave Spacing', value: `${row.periodS.toFixed(1)} s · ${row.waveDir}`, color: colors.period },
                          ]}
                          statusBadge={{
                            text: row.waveM > safety.vesselWaveLimitM ? 'ABOVE BOAT LIMIT' : 'WITHIN LIMIT',
                            tone: row.waveM > safety.vesselWaveLimitM ? 'danger' : 'ok',
                          }}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  <ReferenceLine yAxisId="wave" y={waveLimitDisp} stroke={colors.coral} strokeDasharray="4 3" strokeWidth={1.2} />
                  {activeCursorLabel && <ReferenceLine yAxisId="wave" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.3} />}
                  <Area yAxisId="wave" type="monotone" dataKey="waveCiLow" stackId="waveCi" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area yAxisId="wave" type="monotone" dataKey="waveCiDelta" stackId="waveCi" stroke="none" fill={colors.primary} fillOpacity={0.14} isAnimationActive={false} />
                  <Line yAxisId="wave" type="linear" dataKey="waveDisp" stroke={colors.primary} strokeWidth={2} dot={false} />
                  <Line yAxisId="wave" type="linear" dataKey="swellDisp" stroke={colors.secondary} strokeWidth={1.3} strokeDasharray="4 3" dot={false} />
                  <Line yAxisId="period" type="linear" dataKey="periodS" stroke={colors.period} strokeWidth={1.2} strokeDasharray="2 2" dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Card 2: Wind, Gusts & Rain */}
          <div className={cardShellClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--orca-muted)]">Wind &amp; Rain</span>
                  <button
                    type="button"
                    onClick={() => toggleHelp('wind')}
                    aria-label="Explain wind and gusts"
                    className={`p-0.5 rounded transition cursor-pointer ${
                      openHelpKey === 'wind'
                        ? 'text-[var(--orca-cerulean)]'
                        : 'text-[var(--orca-muted)]/70 hover:text-[var(--orca-ink)]'
                    }`}
                  >
                    <HelpCircle className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setParam('wind')}
                    title="Expand Wind view"
                    aria-label="Expand Wind chart"
                    className="p-0.5 rounded text-[var(--orca-muted)]/70 hover:text-[var(--orca-cerulean)] transition cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 flex items-baseline">
                  <span
                    className={`font-telemetry text-2xl sm:text-[28px] font-semibold leading-none ${
                      currRow.gustKmh > safety.vesselWindLimitKmh
                        ? 'text-[var(--orca-coral)]'
                        : 'text-[var(--orca-ink)]'
                    }`}
                  >
                    {currRow.windDisp.toFixed(1)}
                  </span>
                  <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{windUnit}</span>
                </div>
                <div className="text-[11px] font-mono-data text-[var(--orca-muted)] mt-1 truncate">
                  {currRow.beaufortLabel} · Gust {currRow.gustDisp.toFixed(0)} {windUnit} · {currRow.windDir}
                </div>
              </div>
              <AnimatedWaveSparkline
                values={windSeries}
                color={colors.amber}
                activeIndex={isPinnedOrPlaying ? activeIdx : 0}
                threshold={windLimitDisp}
              />
            </div>

            {openHelpKey === 'wind' && (
              <div className="text-[11px] leading-relaxed text-[var(--orca-body)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 rounded-lg px-2.5 py-1.5 border border-[var(--orca-glass-border)]">
                Steady wind (solid), sudden gusts (dashed coral), and rain chance % (right axis). Stay cautious when gusts cross the {windLimitDisp} {windUnit} line.
              </div>
            )}

            <div className="w-full h-[175px] cursor-crosshair">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  syncId="samudra-osf-cards"
                  data={chartData}
                  margin={{ top: 6, right: 2, left: -20, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <ReferenceArea yAxisId="wind" y1={windLimitDisp} y2={windYMax} fill={colors.dangerBand} ifOverflow="extendDomain" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={{ stroke: colors.grid }}
                    interval={axisInterval}
                  />
                  <YAxis
                    yAxisId="wind"
                    domain={[0, windYMax]}
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="precip"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fontSize: 10, fill: colors.period, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ stroke: colors.amber, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle={`${row.beaufortLabel} (Wind Level ${row.beaufortForce})`}
                          items={[
                            { label: 'Steady Wind', value: `${row.windDisp.toFixed(1)} ${windUnit}`, color: colors.amber },
                            { label: 'Forecast Range', value: `${row.windCiLow}–${row.windCiHigh} ${windUnit}` },
                            { label: 'Wind Gusts', value: `${row.gustDisp.toFixed(1)} ${windUnit}`, color: colors.coral },
                            { label: 'Rain Chance', value: `${row.precipProb}%`, color: colors.period },
                          ]}
                          statusBadge={{
                            text: row.gustKmh > safety.vesselWindLimitKmh ? 'HIGH GUST' : 'WITHIN LIMIT',
                            tone: row.gustKmh > safety.vesselWindLimitKmh ? 'danger' : 'ok',
                          }}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  <ReferenceLine yAxisId="wind" y={windLimitDisp} stroke={colors.coral} strokeDasharray="4 3" strokeWidth={1.2} />
                  {activeCursorLabel && <ReferenceLine yAxisId="wind" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.3} />}
                  <Area yAxisId="wind" type="monotone" dataKey="windCiLow" stackId="windCi" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area yAxisId="wind" type="monotone" dataKey="windCiDelta" stackId="windCi" stroke="none" fill={colors.amber} fillOpacity={0.13} isAnimationActive={false} />
                  <Line yAxisId="wind" type="linear" dataKey="windDisp" stroke={colors.amber} strokeWidth={2} dot={false} />
                  <Line yAxisId="wind" type="linear" dataKey="gustDisp" stroke={colors.coral} strokeWidth={1.3} strokeDasharray="4 3" dot={false} />
                  <Line yAxisId="precip" type="stepAfter" dataKey="precipProb" stroke={colors.period} strokeWidth={1.1} strokeDasharray="2 2" dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Card 3: Ocean Currents & Water Temp */}
          <div className={cardShellClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--orca-muted)]">Currents &amp; Water Temp</span>
                  <button
                    type="button"
                    onClick={() => toggleHelp('currents')}
                    aria-label="Explain currents and water temperature"
                    className={`p-0.5 rounded transition cursor-pointer ${
                      openHelpKey === 'currents'
                        ? 'text-[var(--orca-cerulean)]'
                        : 'text-[var(--orca-muted)]/70 hover:text-[var(--orca-ink)]'
                    }`}
                  >
                    <HelpCircle className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setParam('currents')}
                    title="Expand Currents view"
                    aria-label="Expand Currents chart"
                    className="p-0.5 rounded text-[var(--orca-muted)]/70 hover:text-[var(--orca-cerulean)] transition cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 flex items-baseline">
                  <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
                    {currRow.currentDisp !== null ? currRow.currentDisp.toFixed(2) : '—'}
                  </span>
                  <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">
                    {currRow.currentDisp !== null ? (isNautical ? 'kt' : 'm/s') : ''}
                  </span>
                </div>
                <div className="text-[11px] font-mono-data text-[var(--orca-muted)] mt-1 truncate">
                  Temp {currRow.sstC !== null ? `${currRow.sstC.toFixed(1)} °C` : 'N/A'} · Flow {currRow.currentDir} · Cloud {currRow.cloudPct !== null ? `${currRow.cloudPct}%` : '—'}
                </div>
              </div>
              <AnimatedWaveSparkline
                values={currentSeries}
                color={colors.secondary}
                activeIndex={isPinnedOrPlaying ? activeIdx : 0}
              />
            </div>

            {openHelpKey === 'currents' && (
              <div className="text-[11px] leading-relaxed text-[var(--orca-body)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 rounded-lg px-2.5 py-1.5 border border-[var(--orca-glass-border)]">
                Surface water drift speed (green) affects fuel burn and boat drift; water temperature (coral) helps spot nutrient boundaries.
              </div>
            )}

            <div className="w-full h-[175px] cursor-crosshair">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  syncId="samudra-osf-cards"
                  data={chartData}
                  margin={{ top: 6, right: 2, left: -20, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={{ stroke: colors.grid }}
                    interval={axisInterval}
                  />
                  <YAxis
                    yAxisId="cur"
                    domain={[0, 'dataMax + 0.25']}
                    tick={{ fontSize: 10, fill: colors.secondary, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="sst"
                    orientation="right"
                    domain={['dataMin - 0.5', 'dataMax + 0.5']}
                    tick={{ fontSize: 10, fill: colors.coral, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit="°"
                  />
                  <Tooltip
                    cursor={{ stroke: colors.secondary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          items={[
                            {
                              label: 'Drift Speed',
                              value: row.currentDisp !== null ? `${row.currentDisp.toFixed(2)} ${isNautical ? 'kt' : 'm/s'}` : 'N/A',
                              color: colors.secondary,
                            },
                            {
                              label: 'Forecast Range',
                              value: row.curCiLow !== null && row.curCiHigh !== null ? `${row.curCiLow}–${row.curCiHigh}` : 'N/A',
                            },
                            { label: 'Flow Direction', value: row.currentDir },
                            {
                              label: 'Water Temp',
                              value: row.sstC !== null ? `${row.sstC.toFixed(2)} °C` : 'N/A',
                              color: colors.coral,
                            },
                          ]}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeCursorLabel && <ReferenceLine yAxisId="cur" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.3} />}
                  <Area yAxisId="cur" type="stepAfter" dataKey="curCiLow" stackId="curCi" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area yAxisId="cur" type="stepAfter" dataKey="curCiDelta" stackId="curCi" stroke="none" fill={colors.secondary} fillOpacity={0.14} isAnimationActive={false} />
                  <Line yAxisId="cur" type="stepAfter" dataKey="currentDisp" stroke={colors.secondary} strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="sst" type="linear" dataKey="sstC" stroke={colors.coral} strokeWidth={1.7} dot={false} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Card 4: Tide Estimate & Long Swell */}
          <div className={cardShellClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--orca-muted)]">Tides (Est.) &amp; Swell</span>
                  <button
                    type="button"
                    onClick={() => toggleHelp('tides')}
                    aria-label="Explain tide estimate and swell"
                    className={`p-0.5 rounded transition cursor-pointer ${
                      openHelpKey === 'tides'
                        ? 'text-[var(--orca-cerulean)]'
                        : 'text-[var(--orca-muted)]/70 hover:text-[var(--orca-ink)]'
                    }`}
                  >
                    <HelpCircle className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setParam('tides')}
                    title="Expand Tides view"
                    aria-label="Expand Tides chart"
                    className="p-0.5 rounded text-[var(--orca-muted)]/70 hover:text-[var(--orca-cerulean)] transition cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 flex items-baseline">
                  <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
                    {currRow.tideDisp.toFixed(2)}
                  </span>
                  <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{heightUnit}</span>
                </div>
                <div className="text-[11px] font-mono-data text-[var(--orca-muted)] mt-1 truncate">
                  Swell {currRow.swellDisp.toFixed(2)} {heightUnit} · High {marine.nextHighTide.time} · Low {marine.nextLowTide.time}
                </div>
              </div>
              <AnimatedWaveSparkline
                values={tideSeries}
                color={colors.secondary}
                activeIndex={isPinnedOrPlaying ? activeIdx : 0}
              />
            </div>

            {openHelpKey === 'tides' && (
              <div className="text-[11px] leading-relaxed text-[var(--orca-body)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 rounded-lg px-2.5 py-1.5 border border-[var(--orca-glass-border)]">
                Astronomical tide prediction (not a live harbor gauge) alongside long-distance ocean swell — helpful for checking shallow bar crossings.
              </div>
            )}

            <div className="w-full h-[175px] cursor-crosshair">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  syncId="samudra-osf-cards"
                  data={chartData}
                  margin={{ top: 6, right: 2, left: -20, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={{ stroke: colors.grid }}
                    interval={axisInterval}
                  />
                  <YAxis
                    yAxisId="tide"
                    domain={[0, 'dataMax + 0.35']}
                    tick={{ fontSize: 10, fill: colors.secondary, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit={heightUnit}
                  />
                  <YAxis
                    yAxisId="swell"
                    orientation="right"
                    domain={[0, waveYMax]}
                    tick={{ fontSize: 10, fill: colors.primary, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={false}
                    unit={heightUnit}
                  />
                  <Tooltip
                    cursor={{ stroke: colors.secondary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle="Predicted Tide (Est.)"
                          items={[
                            { label: 'Tide Level', value: `${row.tideDisp.toFixed(2)} ${heightUnit}`, color: colors.secondary },
                            { label: 'Estimate Range', value: `${row.tideCiLow}–${row.tideCiHigh} ${heightUnit}` },
                            { label: 'Long Swell', value: `${row.swellDisp.toFixed(2)} ${heightUnit}`, color: colors.primary },
                          ]}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeCursorLabel && <ReferenceLine yAxisId="tide" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.3} />}
                  <Area yAxisId="tide" type="monotone" dataKey="tideCiLow" stackId="tideCi" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area yAxisId="tide" type="monotone" dataKey="tideCiDelta" stackId="tideCi" stroke="none" fill={colors.secondary} fillOpacity={0.13} isAnimationActive={false} />
                  <Line yAxisId="tide" type="monotone" dataKey="tideDisp" stroke={colors.secondary} strokeWidth={2} dot={false} />
                  <Line yAxisId="swell" type="linear" dataKey="swellDisp" stroke={colors.primary} strokeWidth={1.4} strokeDasharray="4 3" dot={false} />
                  {tideExtrema.high && (
                    <ReferenceDot yAxisId="tide" x={tideExtrema.high.label} y={tideExtrema.high.tideDisp} r={3.5} fill={colors.primary} stroke="var(--orca-canvas)" strokeWidth={1.5} />
                  )}
                  {tideExtrema.low && (
                    <ReferenceDot yAxisId="tide" x={tideExtrema.low.label} y={tideExtrema.low.tideDisp} r={3.5} fill={colors.coral} stroke="var(--orca-canvas)" strokeWidth={1.5} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        /* Focused Single-Parameter High-Resolution Dual-Axis Plot with Layer Toggles */
        <div className={cardShellClass}>
          {currRow && (
            <div className="space-y-3 pb-2.5 border-b border-[var(--orca-glass-border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setParam('overview')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--orca-cerulean)] hover:underline cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Overview</span>
                  </button>
                  <span className="text-xs text-[var(--orca-muted)]">·</span>
                  <span className="text-xs font-medium text-[var(--orca-ink)] truncate">
                    {param === 'waves'
                      ? `Waves & Swell (${currRow.douglasLabel})`
                      : param === 'wind'
                        ? `Wind & Gusts (${currRow.beaufortLabel})`
                        : param === 'currents'
                          ? `Surface Drift (${currRow.currentDir})`
                          : param === 'sst'
                            ? `Water Temperature & Cloud Cover`
                            : `Predicted Tide (Est.) & Swell`}
                  </span>
                </div>

                {/* Smart Interactive Layer Toggles */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {param !== 'sst' && (
                    <button
                      type="button"
                      onClick={() => setShowCiBand((v) => !v)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                        showCiBand
                          ? 'bg-[var(--orca-cerulean-soft)] border-[var(--orca-cerulean)]/35 text-[var(--orca-ink)]'
                          : 'border-[var(--orca-glass-border)] text-[var(--orca-muted)]'
                      }`}
                    >
                      Range Band
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowSecondary((v) => !v)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                      showSecondary
                        ? 'bg-[var(--orca-cerulean-soft)] border-[var(--orca-cerulean)]/35 text-[var(--orca-ink)]'
                        : 'border-[var(--orca-glass-border)] text-[var(--orca-muted)]'
                    }`}
                  >
                    {param === 'waves'
                      ? 'Swell & Spacing'
                      : param === 'wind'
                        ? 'Gusts & Rain'
                        : param === 'currents'
                          ? 'Water Temp'
                          : param === 'sst'
                            ? 'Cloud %'
                            : 'Swell'}
                  </button>
                  {(param === 'waves' || param === 'wind') && (
                    <button
                      type="button"
                      onClick={() => setShowLimitLine((v) => !v)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                        showLimitLine
                          ? 'bg-[var(--orca-cerulean-soft)] border-[var(--orca-cerulean)]/35 text-[var(--orca-ink)]'
                          : 'border-[var(--orca-glass-border)] text-[var(--orca-muted)]'
                      }`}
                    >
                      Boat Limit
                    </button>
                  )}
                </div>
              </div>

              {/* High-Density 4-Column Inline Readout Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <div className="text-[11px] font-medium text-[var(--orca-muted)]">Selected Reading</div>
                  <div className="mt-0.5 flex items-baseline">
                    <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
                      {param === 'waves'
                        ? currRow.waveDisp.toFixed(2)
                        : param === 'wind'
                          ? currRow.windDisp.toFixed(1)
                          : param === 'currents'
                            ? currRow.currentDisp !== null
                              ? currRow.currentDisp.toFixed(2)
                              : '—'
                            : param === 'sst'
                              ? currRow.sstC !== null
                                ? currRow.sstC.toFixed(1)
                                : '—'
                              : currRow.tideDisp.toFixed(2)}
                    </span>
                    <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">
                      {param === 'waves' || param === 'tides'
                        ? heightUnit
                        : param === 'wind'
                          ? windUnit
                          : param === 'currents'
                            ? isNautical
                              ? 'kt'
                              : 'm/s'
                            : '°C'}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--orca-muted)]">
                    {param === 'waves'
                      ? 'Wave Spacing'
                      : param === 'wind'
                        ? 'Peak Gusts'
                        : param === 'currents'
                          ? 'Flow Direction'
                          : param === 'sst'
                            ? 'Cloud Cover'
                            : 'Next High Tide'}
                  </div>
                  <div className="mt-0.5 flex items-baseline">
                    <span className="font-telemetry text-xl sm:text-2xl font-semibold leading-none text-[var(--orca-ink)]">
                      {param === 'waves'
                        ? currRow.periodS.toFixed(1)
                        : param === 'wind'
                          ? currRow.gustDisp.toFixed(0)
                          : param === 'currents'
                            ? currRow.currentDir
                            : param === 'sst'
                              ? `${currRow.cloudPct ?? '—'}`
                              : marine.nextHighTide.time}
                    </span>
                    {param === 'waves' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">s</span>
                    )}
                    {param === 'wind' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{windUnit}</span>
                    )}
                    {param === 'sst' && currRow.cloudPct !== null && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">%</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--orca-muted)]">
                    {param === 'waves'
                      ? 'Long Swell'
                      : param === 'wind'
                        ? 'Rain Chance'
                        : param === 'currents'
                          ? 'Water Temp'
                          : param === 'sst'
                            ? 'Wave Height'
                            : 'Next Low Tide'}
                  </div>
                  <div className="mt-0.5 flex items-baseline">
                    <span className="font-telemetry text-xl sm:text-2xl font-semibold leading-none text-[var(--orca-ink)]">
                      {param === 'waves'
                        ? currRow.swellDisp.toFixed(2)
                        : param === 'wind'
                          ? currRow.precipProb
                          : param === 'currents'
                            ? currRow.sstC !== null
                              ? currRow.sstC.toFixed(1)
                              : '—'
                            : param === 'sst'
                              ? currRow.waveDisp.toFixed(2)
                              : marine.nextLowTide.time}
                    </span>
                    {param === 'waves' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{heightUnit}</span>
                    )}
                    {param === 'wind' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-0.5">%</span>
                    )}
                    {param === 'currents' && currRow.sstC !== null && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">°C</span>
                    )}
                    {param === 'sst' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{heightUnit}</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--orca-muted)]">
                    {param === 'waves' || param === 'wind' ? 'Boat Safe Limit' : 'Condition'}
                  </div>
                  <div className="mt-0.5 flex items-baseline">
                    <span className="font-telemetry text-xl sm:text-2xl font-semibold leading-none text-[var(--orca-ink)]">
                      {param === 'waves'
                        ? waveLimitDisp
                        : param === 'wind'
                          ? windLimitDisp
                          : param === 'tides'
                            ? 'Estimate'
                            : currRow.douglasLabel}
                    </span>
                    {param === 'waves' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{heightUnit}</span>
                    )}
                    {param === 'wind' && (
                      <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">{windUnit}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className={expanded ? 'w-full h-[290px] cursor-crosshair' : 'w-full h-[230px] cursor-crosshair'}>
            <ResponsiveContainer width="100%" height="100%">
              {param === 'waves' ? (
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={handleChartClick}>
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  {showLimitLine && <ReferenceArea yAxisId="wave" y1={waveLimitDisp} y2={waveYMax} fill={colors.dangerBand} ifOverflow="extendDomain" />}
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={{ stroke: colors.grid }} interval={axisInterval} />
                  <YAxis yAxisId="wave" domain={[0, waveYMax]} tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit={heightUnit} />
                  {showSecondary && <YAxis yAxisId="period" orientation="right" domain={[3, 18]} tick={{ fontSize: 10, fill: colors.period, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit="s" />}
                  <Tooltip
                    cursor={{ stroke: colors.primary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      const items: HudItem[] = [
                        { label: 'Wave Height', value: `${row.waveDisp.toFixed(2)} ${heightUnit}`, color: colors.primary },
                        { label: 'Forecast Range', value: `${row.waveCiLow}–${row.waveCiHigh} ${heightUnit}` },
                        { label: 'Long Swell', value: `${row.swellDisp.toFixed(2)} ${heightUnit}`, color: colors.secondary },
                        { label: 'Wave Spacing', value: `${row.periodS.toFixed(1)} s · ${row.waveDir}`, color: colors.period },
                      ];
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle={`${row.douglasLabel} (Sea Level ${row.douglasDegree})`}
                          items={items}
                          statusBadge={{
                            text: row.waveM > safety.vesselWaveLimitM ? 'ABOVE BOAT LIMIT' : 'WITHIN LIMIT',
                            tone: row.waveM > safety.vesselWaveLimitM ? 'danger' : 'ok',
                          }}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {showLimitLine && <ReferenceLine yAxisId="wave" y={waveLimitDisp} stroke={colors.coral} strokeDasharray="5 3" strokeWidth={1.4} />}
                  {activeCursorLabel && <ReferenceLine yAxisId="wave" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  {showCiBand && <Area yAxisId="wave" type="monotone" dataKey="waveCiLow" stackId="ci" stroke="none" fill="transparent" isAnimationActive={false} />}
                  {showCiBand && <Area yAxisId="wave" type="monotone" dataKey="waveCiDelta" stackId="ci" stroke="none" fill={colors.primary} fillOpacity={0.14} isAnimationActive={false} />}
                  <Line yAxisId="wave" type="linear" dataKey="waveDisp" stroke={colors.primary} strokeWidth={2.2} dot={{ r: 2, fill: colors.primary, strokeWidth: 0 }} />
                  {showSecondary && <Line yAxisId="wave" type="linear" dataKey="swellDisp" stroke={colors.secondary} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />}
                  {showSecondary && <Line yAxisId="period" type="linear" dataKey="periodS" stroke={colors.period} strokeWidth={1.2} strokeDasharray="2 2" dot={false} />}
                </ComposedChart>
              ) : param === 'wind' ? (
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} onClick={handleChartClick}>
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  {showLimitLine && <ReferenceArea yAxisId="wind" y1={windLimitDisp} y2={windYMax} fill={colors.dangerBand} ifOverflow="extendDomain" />}
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={{ stroke: colors.grid }} interval={axisInterval} />
                  <YAxis yAxisId="wind" domain={[0, windYMax]} tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} />
                  {showSecondary && <YAxis yAxisId="precip" orientation="right" domain={[0, 100]} tick={{ fontSize: 10, fill: colors.period, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit="%" />}
                  <Tooltip
                    cursor={{ stroke: colors.amber, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle={`${row.beaufortLabel} (Wind Level ${row.beaufortForce})`}
                          items={[
                            { label: 'Steady Wind', value: `${row.windDisp.toFixed(1)} ${windUnit}`, color: colors.amber },
                            { label: 'Forecast Range', value: `${row.windCiLow}–${row.windCiHigh} ${windUnit}` },
                            { label: 'Wind Gusts', value: `${row.gustDisp.toFixed(1)} ${windUnit}`, color: colors.coral },
                            { label: 'Rain Chance', value: `${row.precipProb}%`, color: colors.period },
                          ]}
                          statusBadge={{
                            text: row.gustKmh > safety.vesselWindLimitKmh ? 'HIGH GUST' : 'WITHIN LIMIT',
                            tone: row.gustKmh > safety.vesselWindLimitKmh ? 'danger' : 'ok',
                          }}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {showLimitLine && <ReferenceLine yAxisId="wind" y={windLimitDisp} stroke={colors.coral} strokeDasharray="5 3" strokeWidth={1.4} />}
                  {activeCursorLabel && <ReferenceLine yAxisId="wind" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  {showCiBand && <Area yAxisId="wind" type="monotone" dataKey="windCiLow" stackId="wci" stroke="none" fill="transparent" isAnimationActive={false} />}
                  {showCiBand && <Area yAxisId="wind" type="monotone" dataKey="windCiDelta" stackId="wci" stroke="none" fill={colors.amber} fillOpacity={0.14} isAnimationActive={false} />}
                  <Line yAxisId="wind" type="linear" dataKey="windDisp" stroke={colors.amber} strokeWidth={2.2} dot={{ r: 2, fill: colors.amber, strokeWidth: 0 }} />
                  {showSecondary && <Line yAxisId="wind" type="linear" dataKey="gustDisp" stroke={colors.coral} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />}
                  {showSecondary && <Line yAxisId="precip" type="stepAfter" dataKey="precipProb" stroke={colors.period} strokeWidth={1.2} strokeDasharray="2 2" dot={false} />}
                </ComposedChart>
              ) : param === 'currents' ? (
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={handleChartClick}>
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={{ stroke: colors.grid }} interval={axisInterval} />
                  <YAxis yAxisId="cur" domain={[0, 'dataMax + 0.25']} tick={{ fontSize: 10.5, fill: colors.secondary, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} />
                  {showSecondary && <YAxis yAxisId="sst" orientation="right" width={38} domain={['dataMin - 0.5', 'dataMax + 0.5']} tickFormatter={(v: number) => `${Number(v).toFixed(1)}°`} tick={{ fontSize: 10, fill: colors.coral, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} />}
                  <Tooltip
                    cursor={{ stroke: colors.secondary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          items={[
                            { label: 'Drift Speed', value: row.currentDisp !== null ? `${row.currentDisp.toFixed(2)} ${isNautical ? 'kt' : 'm/s'}` : 'N/A', color: colors.secondary },
                            { label: 'Flow Direction', value: row.currentDir },
                            { label: 'Water Temp', value: row.sstC !== null ? `${row.sstC.toFixed(2)} °C` : 'N/A', color: colors.coral },
                          ]}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeCursorLabel && <ReferenceLine yAxisId="cur" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  {showCiBand && <Area yAxisId="cur" type="stepAfter" dataKey="curCiLow" stackId="cci" stroke="none" fill="transparent" isAnimationActive={false} />}
                  {showCiBand && <Area yAxisId="cur" type="stepAfter" dataKey="curCiDelta" stackId="cci" stroke="none" fill={colors.secondary} fillOpacity={0.14} isAnimationActive={false} />}
                  <Line yAxisId="cur" type="stepAfter" dataKey="currentDisp" stroke={colors.secondary} strokeWidth={2.2} dot={{ r: 2, fill: colors.secondary, strokeWidth: 0 }} connectNulls />
                  {showSecondary && <Line yAxisId="sst" type="linear" dataKey="sstC" stroke={colors.coral} strokeWidth={1.6} dot={false} connectNulls />}
                </ComposedChart>
              ) : param === 'sst' ? (
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={handleChartClick}>
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={{ stroke: colors.grid }} interval={axisInterval} />
                  <YAxis yAxisId="sst" width={40} domain={['dataMin - 0.6', 'dataMax + 0.6']} tickFormatter={(v: number) => `${Number(v).toFixed(1)}°`} tick={{ fontSize: 10.5, fill: colors.coral, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} />
                  {showSecondary && <YAxis yAxisId="cloud" orientation="right" domain={[0, 100]} tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit="%" />}
                  <Tooltip
                    cursor={{ stroke: colors.coral, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          items={[
                            { label: 'Water Temp', value: row.sstC !== null ? `${row.sstC.toFixed(2)} °C` : 'N/A', color: colors.coral },
                            { label: 'Cloud Cover', value: row.cloudPct !== null ? `${row.cloudPct}%` : 'N/A', color: colors.primary },
                          ]}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeCursorLabel && <ReferenceLine yAxisId="sst" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  {showSecondary && <Bar yAxisId="cloud" dataKey="cloudPct" fill={colors.mutedBar} barSize={9} />}
                  <Line yAxisId="sst" type="linear" dataKey="sstC" stroke={colors.coral} strokeWidth={2.2} dot={{ r: 2, fill: colors.coral, strokeWidth: 0 }} connectNulls />
                </ComposedChart>
              ) : (
                <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={handleChartClick}>
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={{ stroke: colors.grid }} interval={axisInterval} />
                  <YAxis yAxisId="tide" domain={[0, 'dataMax + 0.4']} tick={{ fontSize: 10.5, fill: colors.secondary, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit={heightUnit} />
                  {showSecondary && <YAxis yAxisId="swell" orientation="right" domain={[0, waveYMax]} tick={{ fontSize: 10, fill: colors.primary, fontFamily: 'var(--font-sans)' }} tickLine={false} axisLine={false} unit={heightUnit} />}
                  <Tooltip
                    cursor={{ stroke: colors.secondary, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!active || !row) return null;
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.fullTimeLabel}
                          subtitle="Predicted Tide (Est.)"
                          items={[
                            { label: 'Tide Level', value: `${row.tideDisp.toFixed(2)} ${heightUnit}`, color: colors.secondary },
                            { label: 'Estimate Band', value: `${row.tideCiLow}–${row.tideCiHigh} ${heightUnit}` },
                            { label: 'Long Swell', value: `${row.swellDisp.toFixed(2)} ${heightUnit}`, color: colors.primary },
                          ]}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeCursorLabel && <ReferenceLine yAxisId="tide" x={activeCursorLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  {showCiBand && <Area yAxisId="tide" type="monotone" dataKey="tideCiLow" stackId="tci" stroke="none" fill="transparent" isAnimationActive={false} />}
                  {showCiBand && <Area yAxisId="tide" type="monotone" dataKey="tideCiDelta" stackId="tci" stroke="none" fill={colors.secondary} fillOpacity={0.14} isAnimationActive={false} />}
                  <Line yAxisId="tide" type="monotone" dataKey="tideDisp" stroke={colors.secondary} strokeWidth={2.2} dot={false} />
                  {showSecondary && <Line yAxisId="swell" type="linear" dataKey="swellDisp" stroke={colors.primary} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />}
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 3. Calm Synchronized Timeline Bar + Compass + On-Demand Table Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3 flex-1 min-w-[230px]">
          <input
            type="range"
            min={0}
            max={Math.max(0, chartData.length - 1)}
            value={Math.min(activeIdx, Math.max(0, chartData.length - 1))}
            onChange={(e) => {
              setIsPlaying(false);
              setLockedIdx(Number(e.target.value));
            }}
            aria-label="Scrub SAMUDRA forecast timeline"
            className="flex-1 min-w-[100px] accent-[var(--orca-cerulean)] cursor-pointer h-1"
          />
          <span className="font-mono-data text-[11px] text-[var(--orca-ink)] whitespace-nowrap">
            {currRow ? currRow.fullTimeLabel : '—'}
          </span>
          {isPinnedOrPlaying && (
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setLockedIdx(null);
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-mono-data text-[var(--orca-cerulean)] hover:underline cursor-pointer shrink-0"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Now
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <CompassVectorDial
            bearingDeg={currRow?.waveDirectionDeg}
            label={currRow ? currRow.waveDir : undefined}
            size={36}
          />
          <span className="hidden sm:inline text-[11px] font-mono-data text-[var(--orca-muted)]">
            {incoisGridNote}
          </span>
          {expanded && (
            <button
              type="button"
              onClick={() => setShowTable((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--orca-glass-border)] text-[11px] font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] transition cursor-pointer whitespace-nowrap"
            >
              {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{showTable ? 'Hide Table' : 'Hourly Table'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 4. On-Demand Collapsible Hourly Table (Keeps Artifact Canvas Uncluttered by Default) */}
      <AnimatePresence initial={false}>
        {expanded && showTable && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-y-auto max-h-[260px] orca-scroll border-t border-[var(--orca-glass-border)] pt-3"
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-[11px] text-[var(--orca-muted)] border-b border-[var(--orca-glass-border)]">
                  <th className="py-2 pr-3 font-medium">Time (IST)</th>
                  <th className="py-2 pr-3 font-medium">Wave (Range)</th>
                  <th className="py-2 pr-3 font-medium">Spacing / Sea</th>
                  <th className="py-2 pr-3 font-medium">Wind / Gust</th>
                  <th className="py-2 pr-3 font-medium">Current</th>
                  <th className="py-2 font-medium">Water Temp</th>
                </tr>
              </thead>
              <tbody className="font-mono-data divide-y divide-[var(--orca-glass-border)]">
                {chartData.map((d) => (
                  <tr
                    key={d.idx}
                    onClick={() => {
                      setIsPlaying(false);
                      setLockedIdx(d.idx);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isPinnedOrPlaying && activeIdx === d.idx
                        ? 'bg-[var(--orca-cerulean-soft)]'
                        : 'hover:bg-[var(--orca-cerulean-soft)]/35'
                    }`}
                  >
                    <td className="py-2 pr-3 text-[var(--orca-ink)] whitespace-nowrap">
                      {horizon === '24h' ? `${d.label} IST` : d.label}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span
                        className={
                          d.waveM > safety.vesselWaveLimitM
                            ? 'text-[var(--orca-coral)] font-semibold'
                            : 'text-[var(--orca-ink)] font-semibold'
                        }
                      >
                        {d.waveDisp.toFixed(2)} {heightUnit}
                      </span>
                      <span className="text-[var(--orca-muted)]">
                        {' '}({d.waveCiLow}–{d.waveCiHigh})
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-[var(--orca-muted)] whitespace-nowrap">
                      {d.periodS.toFixed(1)} s · D{d.douglasDegree}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {d.windDisp.toFixed(0)} / {d.gustDisp.toFixed(0)} {windUnit}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {d.currentDisp !== null
                        ? `${d.currentDisp.toFixed(2)} ${isNautical ? 'kt' : 'm/s'}`
                        : '—'}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      {d.sstC !== null ? `${d.sstC.toFixed(1)} °C` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
