import React from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EoOceanResult, Harbor, ThemeMode } from '../../data/types';

interface CausalAnomalyChartProps {
  eo: EoOceanResult;
  harbor: Harbor;
  theme: ThemeMode;
}

export const CausalAnomalyChart: React.FC<CausalAnomalyChartProps> = ({
  eo,
  harbor,
  theme,
}) => {
  const isDark = theme === 'dark';

  const colors = {
    grid: isDark ? 'rgba(148, 197, 255, 0.12)' : 'rgba(22, 42, 76, 0.08)',
    axis: isDark ? '#8CA2BE' : '#64748B',
    sstCurrent: isDark ? '#F08A6C' : '#E87A5D',
    sstBaseline: isDark ? '#64748B' : '#94A3B8',
    chlCurrent: isDark ? '#34D399' : '#0F8B6D',
    chlBaseline: isDark ? '#38BDF8' : '#1982C4',
    tooltipBg: isDark ? 'rgba(10, 20, 36, 0.96)' : 'rgba(255, 255, 255, 0.96)',
    tooltipBorder: isDark ? 'rgba(148, 197, 255, 0.2)' : 'rgba(22, 42, 76, 0.12)',
    tooltipInk: isDark ? '#F1F5F9' : '#162A4C',
  };

  return (
    <div className="orca-glass rounded-2xl p-4 sm:p-5 my-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h4 className="font-editorial text-base sm:text-lg font-medium text-[var(--orca-ink)]">
            30-Day Causal Ecosystem Anomaly — {harbor.name} ({harbor.basin})
          </h4>
          <p className="text-xs text-[var(--orca-muted)] mt-0.5">
            Mean SST shift{' '}
            <span className="font-mono-data text-[var(--orca-coral)] font-medium">
              +{eo.causalSummary.meanSstAnomalyC.toFixed(2)}°C
            </span>{' '}
            vs. 5-yr baseline · Chlorophyll-a{' '}
            <span className="font-mono-data text-[var(--orca-emerald)] font-medium">
              {eo.causalSummary.meanChlChangePct.toFixed(1)}%
            </span>{' '}
            · Upwelling: {eo.causalSummary.upwellingIndex}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Panel 1: SST Warming */}
        <div>
          <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
            <span className="font-medium text-[var(--orca-ink)]">Sea Surface Temp (°C)</span>
            <span className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5" style={{ backgroundColor: colors.sstCurrent }} />
                Current
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 border-t border-dashed"
                  style={{ borderColor: colors.sstBaseline }}
                />
                5-Yr Baseline
              </span>
            </span>
          </div>
          <div className="w-full h-[185px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={eo.causalSeries30d}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="orcaSstGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={colors.sstCurrent} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={colors.sstCurrent} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
                <XAxis
                  dataKey="dayLabel"
                  tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
                  tickLine={false}
                  axisLine={{ stroke: colors.grid }}
                  interval={6}
                />
                <YAxis
                  domain={['dataMin - 0.6', 'dataMax + 0.5']}
                  tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: colors.tooltipBg,
                    border: `1px solid ${colors.tooltipBorder}`,
                    borderRadius: 10,
                    color: colors.tooltipInk,
                    fontSize: 11.5,
                    fontFamily: 'var(--font-mono)',
                  }}
                  formatter={(v: unknown, name: unknown) => [
                    `${Number(v).toFixed(2)} °C`,
                    name === 'currentSstC' ? 'Current SST' : '5-Yr SST',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="currentSstC"
                  stroke={colors.sstCurrent}
                  strokeWidth={2}
                  fill="url(#orcaSstGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="baselineSstC"
                  stroke={colors.sstBaseline}
                  strokeDasharray="4 4"
                  strokeWidth={1.6}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Panel 2: Chlorophyll-a Drop */}
        <div>
          <div className="flex items-center justify-between text-[11px] text-[var(--orca-muted)] mb-1.5">
            <span className="font-medium text-[var(--orca-ink)]">Chlorophyll-a (mg/m³)</span>
            <span className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5" style={{ backgroundColor: colors.chlCurrent }} />
                Current
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 border-t border-dashed"
                  style={{ borderColor: colors.chlBaseline }}
                />
                5-Yr Baseline
              </span>
            </span>
          </div>
          <div className="w-full h-[185px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={eo.causalSeries30d}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="orcaChlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={colors.chlCurrent} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={colors.chlCurrent} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
                <XAxis
                  dataKey="dayLabel"
                  tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
                  tickLine={false}
                  axisLine={{ stroke: colors.grid }}
                  interval={6}
                />
                <YAxis
                  domain={[0, 'dataMax + 0.35']}
                  tick={{ fontSize: 10, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: colors.tooltipBg,
                    border: `1px solid ${colors.tooltipBorder}`,
                    borderRadius: 10,
                    color: colors.tooltipInk,
                    fontSize: 11.5,
                    fontFamily: 'var(--font-mono)',
                  }}
                  formatter={(v: unknown, name: unknown) => [
                    `${Number(v).toFixed(2)} mg/m³`,
                    name === 'currentChl' ? 'Current Chl-a' : '5-Yr Baseline',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="currentChl"
                  stroke={colors.chlCurrent}
                  strokeWidth={2}
                  fill="url(#orcaChlGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="baselineChl"
                  stroke={colors.chlBaseline}
                  strokeDasharray="4 4"
                  strokeWidth={1.6}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
