import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp, Download, HelpCircle, RotateCcw } from 'lucide-react';
import { EoOceanResult, Harbor, LanguageCode, ThemeMode } from '../../data/types';
import { getUiStrings } from '../../data/uiStrings';
import { exportRowsToCsv, HudItem, OceanCrosshairHud } from './OceanChartPrimitives';

interface CausalAnomalyChartProps {
  eo: EoOceanResult;
  harbor: Harbor;
  theme: ThemeMode;
  language?: LanguageCode;
  expanded?: boolean;
}

type Panel2Mode = 'coupled' | 'chl' | 'anomaly';

export const CausalAnomalyChart: React.FC<CausalAnomalyChartProps> = ({
  eo,
  harbor,
  theme,
  language = 'en',
  expanded = false,
}) => {
  const isDark = theme === 'dark';
  const ui = getUiStrings(language);
  const hasChlSeries = Boolean(eo.causalSummary.chlSeriesAvailable);
  const [panel2Mode, setPanel2Mode] = useState<Panel2Mode>(hasChlSeries ? 'coupled' : 'anomaly');
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);
  const [showExplain, setShowExplain] = useState(false);
  const [showStations, setShowStations] = useState(false);

  const resolvedPanel2: Panel2Mode = hasChlSeries ? panel2Mode : 'anomaly';

  const colors = {
    grid: isDark ? 'rgba(148, 197, 255, 0.10)' : 'rgba(15, 34, 62, 0.08)',
    axis: isDark ? '#8CA2BE' : '#5C708A',
    sstCurrent: isDark ? '#F08A6C' : '#D95D39',
    sstBaseline: isDark ? '#64748B' : '#8A9BB0',
    cool: isDark ? '#38BDF8' : '#0273B6',
    chl: isDark ? '#34D399' : '#0B7A5F',
    masked: isDark ? 'rgba(148, 197, 255, 0.18)' : 'rgba(15, 34, 62, 0.11)',
    cursorLine: isDark ? 'rgba(241, 245, 249, 0.5)' : 'rgba(15, 34, 62, 0.45)',
  };

  const meanAnom = eo.causalSummary.meanSstAnomalyC;
  const latestPt =
    eo.causalSeries30d.length > 0
      ? eo.causalSeries30d[eo.causalSeries30d.length - 1]
      : null;

  const activePt =
    lockedIdx !== null && eo.causalSeries30d[lockedIdx]
      ? eo.causalSeries30d[lockedIdx]
      : null;

  const latestNasaChl = hasChlSeries
    ? [...eo.causalSeries30d]
        .reverse()
        .find((pt) => typeof pt.currentChl === 'number')?.currentChl ?? null
    : null;

  const measuredChl = activePt
    ? activePt.currentChl
    : (eo.liveProvenance?.incoisChlSampleMgM3 ?? latestNasaChl);

  const chlLabel = activePt
    ? `Plankton (${activePt.dayLabel})`
    : eo.liveProvenance?.incoisChlSampleMgM3 !== null &&
        eo.liveProvenance?.incoisChlSampleMgM3 !== undefined
      ? 'Plankton Today'
      : hasChlSeries
        ? 'Latest Plankton'
        : 'Plankton Today';

  const measuredSst = activePt
    ? activePt.currentSstC
    : (eo.liveProvenance?.incoisSstSampleC ??
      eo.liveProvenance?.incoisThreddsSstC ??
      latestPt?.currentSstC ??
      null);

  const sstAnomDisplay = activePt ? activePt.sstAnomalyC : meanAnom;
  const sstAnomLabel = activePt
    ? `Temp vs Normal (${activePt.dayLabel})`
    : '30d Avg Temp vs Normal';

  const chartRows = useMemo(
    () =>
      eo.causalSeries30d.map((pt, idx) => ({
        ...pt,
        idx,
        isChlMasked: pt.currentChl === null || pt.currentChl === undefined,
        chlMaskMarker: pt.currentChl === null || pt.currentChl === undefined ? 0.08 : 0,
      })),
    [eo.causalSeries30d],
  );

  const validChlDays = useMemo(
    () => chartRows.filter((r) => typeof r.currentChl === 'number').length,
    [chartRows],
  );

  const activeDayLabel = activePt ? activePt.dayLabel : null;

  const handleExportCsv = () => {
    exportRowsToCsv(
      `orca-${harbor.id}-30d-sst-chl.csv`,
      ['Day', 'Observed_SST_C', 'Baseline_SST_C', 'SST_Anomaly_C', 'NASA_Chl_a_mg_m3'],
      eo.causalSeries30d.map((pt) => [
        pt.dayLabel,
        pt.currentSstC,
        pt.baselineSstC,
        pt.sstAnomalyC,
        pt.currentChl,
      ]),
    );
  };

  return (
    <div className={expanded ? 'flex flex-col h-full gap-4' : 'orca-glass rounded-xl p-4 sm:p-5 my-4 space-y-3'}>
      {/* Header + 3-Mode Panel 2 Switch + Plain-English Toggle + CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--orca-glass-border)]">
        <div className="min-w-0 flex items-center gap-2">
          <h4 className="font-editorial text-base sm:text-lg font-semibold text-[var(--orca-ink)] truncate">
            Water Temp &amp; Plankton (30d) — {harbor.name}
          </h4>
          <button
            type="button"
            onClick={() => setShowExplain((v) => !v)}
            title="Plain-language guide"
            aria-label="Explain these charts in simple words"
            className={`p-1 rounded-md transition cursor-pointer shrink-0 ${
              showExplain
                ? 'text-[var(--orca-cerulean)] bg-[var(--orca-cerulean-soft)]'
                : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasChlSeries && (
            <div className="flex items-center p-0.5 rounded-lg bg-[var(--orca-seafoam)] dark:bg-[#0C1D35] border border-[var(--orca-glass-border)]">
              {(
                [
                  { id: 'coupled', label: 'Temp + Plankton' },
                  { id: 'chl', label: 'Plankton' },
                  { id: 'anomaly', label: 'Temp Shift' },
                ] as const
              ).map((tab) => {
                const active = resolvedPanel2 === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPanel2Mode(tab.id)}
                    className={`relative px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[var(--orca-ink)]'
                        : 'text-[var(--orca-muted)] hover:text-[var(--orca-ink)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`causalPanelTab-${harbor.id}`}
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-md bg-[var(--orca-canvas)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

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

      <AnimatePresence initial={false}>
        {showExplain && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/75 px-3 py-2 text-xs text-[var(--orca-body)] leading-relaxed"
          >
            Cooler-than-usual surface water paired with higher green plankton (Chlorophyll-a) signals nutrient-rich water rising from below — often drawing baitfish closer to the coast.
          </motion.div>
        )}
      </AnimatePresence>

      {/* Calibrated KPI Strip */}
      <div className="grid grid-cols-3 gap-3 py-2 border-b border-[var(--orca-glass-border)]">
        <div>
          <div className="flex items-center gap-2 text-[11px] text-[var(--orca-muted)]">
            <span>{activePt ? `Water Temp (${activePt.dayLabel})` : 'Latest Water Temp'}</span>
            {activePt && (
              <button
                type="button"
                onClick={() => setLockedIdx(null)}
                className="inline-flex items-center gap-0.5 text-[10px] font-mono-data text-[var(--orca-cerulean)] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Live
              </button>
            )}
          </div>
          <div className="mt-0.5 flex items-baseline">
            <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
              {measuredSst !== null ? measuredSst.toFixed(1) : '—'}
            </span>
            {measuredSst !== null && (
              <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">°C</span>
            )}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">{sstAnomLabel}</div>
          <div className="mt-0.5 flex items-baseline">
            <span
              className={`font-telemetry text-2xl sm:text-[28px] font-semibold leading-none ${
                sstAnomDisplay !== null && sstAnomDisplay < 0
                  ? 'text-[var(--orca-cerulean)]'
                  : 'text-[var(--orca-coral)]'
              }`}
            >
              {sstAnomDisplay !== null
                ? `${sstAnomDisplay >= 0 ? '+' : ''}${sstAnomDisplay.toFixed(2)}`
                : '—'}
            </span>
            {sstAnomDisplay !== null && (
              <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">°C</span>
            )}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">{chlLabel}</div>
          <div className="mt-0.5 flex items-baseline">
            <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
              {measuredChl !== null && measuredChl !== undefined ? measuredChl.toFixed(2) : 'Blank'}
            </span>
            <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">
              {measuredChl !== null && measuredChl !== undefined ? 'mg/m³' : '(Cloudy)'}
            </span>
          </div>
        </div>
      </div>

      {/* Dual Synchronized 30-Day Telemetry Plots */}
      {chartRows.length > 0 ? (
        <div className={expanded ? 'grid grid-cols-1 gap-4 shrink-0' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
          {/* Panel 1: Water Temp vs Normal Seasonal Temp */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
              <span className="font-medium text-[var(--orca-ink)]">
                Water Temp vs Normal Seasonal Temp (°C)
              </span>
              <span className="font-mono-data">30-Day History</span>
            </div>
            <div className="w-full h-[200px] cursor-crosshair">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  syncId="orca-causal-30d"
                  data={chartRows}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  onClick={(st) => {
                    if (typeof st?.activeTooltipIndex === 'number') {
                      setLockedIdx(st.activeTooltipIndex);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                  <XAxis
                    dataKey="dayLabel"
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={{ stroke: colors.grid }}
                    axisLine={{ stroke: colors.grid }}
                    interval={6}
                  />
                  <YAxis
                    domain={['dataMin - 0.5', 'dataMax + 0.5']}
                    tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                    tickLine={false}
                    axisLine={{ stroke: colors.grid }}
                    unit="°"
                  />
                  <Tooltip
                    cursor={{ stroke: colors.sstCurrent, strokeWidth: 1, strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as (typeof chartRows)[number] | undefined;
                      if (!active || !row) return null;
                      const items: HudItem[] = [
                        { label: 'Water Temp', value: `${row.currentSstC.toFixed(2)} °C`, color: colors.sstCurrent },
                        { label: 'Normal Avg', value: `${row.baselineSstC.toFixed(2)} °C`, color: colors.sstBaseline },
                        {
                          label: 'Difference',
                          value: `${row.sstAnomalyC >= 0 ? '+' : ''}${row.sstAnomalyC.toFixed(2)} °C`,
                        },
                      ];
                      return (
                        <OceanCrosshairHud
                          active={active}
                          label={row.dayLabel}
                          subtitle="Click day to pin"
                          items={items}
                          statusBadge={{
                            text: row.sstAnomalyC >= 0.8 ? 'WARMER' : row.sstAnomalyC <= -0.5 ? 'COOL NUTRIENT' : 'NORMAL',
                            tone: row.sstAnomalyC >= 0.8 ? 'warn' : 'ok',
                          }}
                          isDark={isDark}
                        />
                      );
                    }}
                  />
                  {activeDayLabel && <ReferenceLine x={activeDayLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                  <Line
                    type="linear"
                    dataKey="currentSstC"
                    stroke={colors.sstCurrent}
                    strokeWidth={2.2}
                    dot={{ r: 2, fill: colors.sstCurrent, strokeWidth: 0 }}
                    activeDot={{ r: 4.5, stroke: colors.sstCurrent, strokeWidth: 2, fill: isDark ? '#07101C' : '#FFFFFF' }}
                  />
                  <Line
                    type="linear"
                    dataKey="baselineSstC"
                    stroke={colors.sstBaseline}
                    strokeDasharray="4 3"
                    strokeWidth={1.6}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel 2: Temp + Plankton OR Plankton Only OR Daily Temp Difference */}
          {resolvedPanel2 === 'coupled' ? (
            <div>
              <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
                <span className="font-medium text-[var(--orca-ink)]">
                  Cool Water &amp; Green Plankton
                </span>
                <span className="font-mono-data">
                  {validChlDays}/{chartRows.length} clear days
                </span>
              </div>
              <div className="w-full h-[200px] cursor-crosshair">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    syncId="orca-causal-30d"
                    data={chartRows}
                    margin={{ top: 8, right: 6, left: -16, bottom: 0 }}
                    onClick={(st) => {
                      if (typeof st?.activeTooltipIndex === 'number') {
                        setLockedIdx(st.activeTooltipIndex);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                    <XAxis
                      dataKey="dayLabel"
                      tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                      tickLine={{ stroke: colors.grid }}
                      axisLine={{ stroke: colors.grid }}
                      interval={6}
                    />
                    <YAxis
                      yAxisId="chl"
                      domain={[0, 'dataMax + 0.4']}
                      tick={{ fontSize: 10, fill: colors.chl, fontFamily: 'var(--font-sans)' }}
                      tickLine={false}
                      axisLine={{ stroke: colors.grid }}
                    />
                    <YAxis
                      yAxisId="sst"
                      orientation="right"
                      domain={['dataMin - 0.5', 'dataMax + 0.5']}
                      tick={{ fontSize: 10, fill: colors.sstCurrent, fontFamily: 'var(--font-sans)' }}
                      tickLine={false}
                      axisLine={false}
                      unit="°"
                    />
                    <Tooltip
                      cursor={{ stroke: colors.chl, strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        const row = payload?.[0]?.payload as (typeof chartRows)[number] | undefined;
                        if (!active || !row) return null;
                        return (
                          <OceanCrosshairHud
                            active={active}
                            label={row.dayLabel}
                            subtitle="Temp & Plankton Link"
                            items={[
                              {
                                label: 'Green Plankton',
                                value:
                                  row.currentChl !== null && row.currentChl !== undefined
                                    ? `${row.currentChl.toFixed(3)} mg/m³`
                                    : 'Cloudy (Blank)',
                                color: colors.chl,
                              },
                              {
                                label: 'Water Temp',
                                value: `${row.currentSstC.toFixed(2)} °C`,
                                color: colors.sstCurrent,
                              },
                              {
                                label: 'Temp vs Normal',
                                value: `${row.sstAnomalyC >= 0 ? '+' : ''}${row.sstAnomalyC.toFixed(2)} °C`,
                              },
                            ]}
                            statusBadge={{
                              text: row.isChlMasked
                                ? 'CLOUDY'
                                : (row.currentChl ?? 0) >= 0.8
                                  ? 'RICH PLANKTON'
                                  : 'CLEAR VIEW',
                              tone: row.isChlMasked ? 'warn' : 'ok',
                            }}
                            isDark={isDark}
                          />
                        );
                      }}
                    />
                    <ReferenceLine
                      yAxisId="chl"
                      y={0.2}
                      stroke={colors.chl}
                      strokeDasharray="3 3"
                      strokeOpacity={0.5}
                      label={{
                        value: '0.2 Feed Line',
                        position: 'insideTopRight',
                        fill: colors.chl,
                        fontSize: 9.5,
                        fontFamily: 'var(--font-sans)',
                      }}
                    />
                    {activeDayLabel && <ReferenceLine yAxisId="chl" x={activeDayLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                    <Bar yAxisId="chl" dataKey="chlMaskMarker" fill={colors.masked} barSize={5} />
                    <Line
                      yAxisId="sst"
                      type="linear"
                      dataKey="currentSstC"
                      stroke={colors.sstCurrent}
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                      dot={false}
                    />
                    <Line
                      yAxisId="chl"
                      type="linear"
                      dataKey="currentChl"
                      stroke={colors.chl}
                      strokeWidth={2.2}
                      connectNulls={false}
                      dot={{ r: 3, fill: colors.chl, strokeWidth: 0 }}
                      activeDot={{ r: 5, stroke: colors.chl, strokeWidth: 2, fill: isDark ? '#07101C' : '#FFFFFF' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : resolvedPanel2 === 'chl' ? (
            <div>
              <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
                <span className="font-medium text-[var(--orca-ink)]">
                  Satellite Green Plankton (mg/m³)
                </span>
                <span className="font-mono-data">
                  {validChlDays}/{chartRows.length} clear days
                </span>
              </div>
              <div className="w-full h-[200px] cursor-crosshair">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    syncId="orca-causal-30d"
                    data={chartRows}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    onClick={(st) => {
                      if (typeof st?.activeTooltipIndex === 'number') {
                        setLockedIdx(st.activeTooltipIndex);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                    <XAxis
                      dataKey="dayLabel"
                      tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                      tickLine={{ stroke: colors.grid }}
                      axisLine={{ stroke: colors.grid }}
                      interval={6}
                    />
                    <YAxis
                      domain={[0, 'dataMax + 0.4']}
                      tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                      tickLine={false}
                      axisLine={{ stroke: colors.grid }}
                    />
                    <Tooltip
                      cursor={{ stroke: colors.chl, strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        const row = payload?.[0]?.payload as (typeof chartRows)[number] | undefined;
                        if (!active || !row) return null;
                        return (
                          <OceanCrosshairHud
                            active={active}
                            label={row.dayLabel}
                            subtitle="NASA Satellite"
                            items={[
                              {
                                label: 'Green Plankton',
                                value:
                                  row.currentChl !== null && row.currentChl !== undefined
                                    ? `${row.currentChl.toFixed(3)} mg/m³`
                                    : 'Cloudy (Blank)',
                                color: colors.chl,
                              },
                              {
                                label: 'Water Temp',
                                value: `${row.currentSstC.toFixed(2)} °C`,
                                color: colors.sstCurrent,
                              },
                            ]}
                            statusBadge={{
                              text: row.isChlMasked ? 'CLOUDY' : 'CLEAR VIEW',
                              tone: row.isChlMasked ? 'warn' : 'ok',
                            }}
                            isDark={isDark}
                          />
                        );
                      }}
                    />
                    {activeDayLabel && <ReferenceLine x={activeDayLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                    <Bar dataKey="chlMaskMarker" fill={colors.masked} barSize={6} />
                    <Line
                      type="linear"
                      dataKey="currentChl"
                      stroke={colors.chl}
                      strokeWidth={2.2}
                      connectNulls={false}
                      dot={{ r: 3.2, fill: colors.chl, strokeWidth: 0 }}
                      activeDot={{ r: 5, stroke: colors.chl, strokeWidth: 2, fill: isDark ? '#07101C' : '#FFFFFF' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
                <span className="font-medium text-[var(--orca-ink)]">Daily Temp Difference from Normal (°C)</span>
                <span className="font-mono-data">
                  {hasChlSeries ? 'Warmer vs Cooler' : 'No satellite plankton data'}
                </span>
              </div>
              <div className="w-full h-[200px] cursor-crosshair">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    syncId="orca-causal-30d"
                    data={chartRows}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    onClick={(st) => {
                      if (typeof st?.activeTooltipIndex === 'number') {
                        setLockedIdx(st.activeTooltipIndex);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
                    <XAxis
                      dataKey="dayLabel"
                      tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                      tickLine={{ stroke: colors.grid }}
                      axisLine={{ stroke: colors.grid }}
                      interval={6}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
                      tickLine={false}
                      axisLine={{ stroke: colors.grid }}
                      unit="°"
                    />
                    <ReferenceLine y={0} stroke={colors.sstBaseline} strokeDasharray="3 3" />
                    {activeDayLabel && <ReferenceLine x={activeDayLabel} stroke={colors.cursorLine} strokeWidth={1.5} />}
                    <Tooltip
                      cursor={{ stroke: colors.axis, strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        const row = payload?.[0]?.payload as (typeof chartRows)[number] | undefined;
                        if (!active || !row) return null;
                        return (
                          <OceanCrosshairHud
                            active={active}
                            label={row.dayLabel}
                            items={[
                              {
                                label: 'Temp vs Normal',
                                value: `${row.sstAnomalyC >= 0 ? '+' : ''}${row.sstAnomalyC.toFixed(2)} °C`,
                                color: row.sstAnomalyC >= 0 ? colors.sstCurrent : colors.cool,
                              },
                              {
                                label: 'Water Temp',
                                value: `${row.currentSstC.toFixed(2)} °C`,
                              },
                            ]}
                            statusBadge={{
                              text: row.sstAnomalyC >= 0 ? 'WARMER' : 'COOLER',
                              tone: row.sstAnomalyC >= 0.8 ? 'warn' : 'ok',
                            }}
                            isDark={isDark}
                          />
                        );
                      }}
                    />
                    <Bar dataKey="sstAnomalyC" radius={[2, 2, 0, 0]} maxBarSize={12}>
                      {chartRows.map((row, idx) => (
                        <Cell
                          key={idx}
                          fill={row.sstAnomalyC >= 0 ? colors.sstCurrent : colors.cool}
                          fillOpacity={lockedIdx === null || lockedIdx === idx ? 0.82 : 0.32}
                        />
                      ))}
                    </Bar>
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--orca-glass-border)] p-4 text-xs text-[var(--orca-muted)]">
          30-day historical SST archive was unreachable for this request. Refusing to render synthetic trend data.
        </div>
      )}

      {/* On-Demand Collapsible Offshore Station Telemetry */}
      {eo.pfzZones.length > 0 && (
        <div className="border-t border-[var(--orca-glass-border)] pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowStations((s) => !s)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] transition cursor-pointer"
            >
              {showStations ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Offshore Stations ({eo.pfzZones.length})</span>
            </button>
            <span className="text-[11px] font-mono-data text-[var(--orca-muted)]">
              Cool Water Rising: {eo.causalSummary.upwellingIndex}
            </span>
          </div>

          <AnimatePresence initial={false}>
            {showStations && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="mt-2.5 overflow-x-auto orca-scroll"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] text-[var(--orca-muted)] border-b border-[var(--orca-glass-border)]">
                      <th className="py-1.5 pr-3 font-medium">Station</th>
                      <th className="py-1.5 pr-3 font-medium">Distance &amp; Bearing</th>
                      <th className="py-1.5 pr-3 font-medium">Depth</th>
                      <th className="py-1.5 pr-3 font-medium">Water Temp</th>
                      <th className="py-1.5 pr-3 font-medium">Plankton</th>
                      <th className="py-1.5 font-medium">Current</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-data divide-y divide-[var(--orca-glass-border)]">
                    {eo.pfzZones.map((z) => (
                      <tr key={z.id} className="hover:bg-[var(--orca-cerulean-soft)]/30 transition-colors">
                        <td className="py-1.5 pr-3 text-[var(--orca-ink)] font-medium whitespace-nowrap">
                          {z.name}
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          {z.distanceKm} km ({z.distanceNm} NM) {z.bearingCompass}
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">{z.depthM} m</td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          {z.sstC !== null ? `${z.sstC.toFixed(1)} °C` : '—'}
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          {z.chlorophyllMgM3 !== null ? `${z.chlorophyllMgM3.toFixed(2)} mg/m³` : 'Cloud-masked'}
                        </td>
                        <td className="py-1.5 whitespace-nowrap">
                          {z.currentSpeedMs !== null && z.currentSpeedMs !== undefined
                            ? `${z.currentSpeedMs.toFixed(2)} m/s`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {eo.causalSummary.chlAvailabilityNote && (
        <div className="text-[11px] text-[var(--orca-muted)] leading-relaxed">
          {eo.causalSummary.chlAvailabilityNote}
        </div>
      )}
    </div>
  );
};
