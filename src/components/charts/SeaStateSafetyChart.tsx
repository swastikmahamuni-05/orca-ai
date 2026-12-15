import React from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MarineForecastResult, SafetyAssessment, ThemeMode } from '../../data/types';

interface SeaStateSafetyChartProps {
  marine: MarineForecastResult;
  safety: SafetyAssessment;
  theme: ThemeMode;
}

export const SeaStateSafetyChart: React.FC<SeaStateSafetyChartProps> = ({
  marine,
  safety,
  theme,
}) => {
  const isDark = theme === 'dark';

  const colors = {
    grid: isDark ? 'rgba(148, 197, 255, 0.12)' : 'rgba(22, 42, 76, 0.08)',
    axis: isDark ? '#8CA2BE' : '#64748B',
    wave: isDark ? '#38BDF8' : '#1982C4',
    waveFill: isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(25, 130, 196, 0.16)',
    tide: isDark ? '#34D399' : '#0F8B6D',
    wind: isDark ? '#FBBF24' : '#C98216',
    limit: isDark ? '#F08A6C' : '#E87A5D',
    tooltipBg: isDark ? 'rgba(10, 20, 36, 0.96)' : 'rgba(255, 255, 255, 0.96)',
    tooltipBorder: isDark ? 'rgba(148, 197, 255, 0.2)' : 'rgba(22, 42, 76, 0.12)',
    tooltipInk: isDark ? '#F1F5F9' : '#162A4C',
  };

  const chartData = marine.hourly24h.map((pt) => ({
    hour: pt.hourLabel,
    waveM: pt.waveHeightM,
    tideM: pt.tideHeightM,
    windKmh: pt.windSpeedKmh,
    gustKmh: pt.windGustKmh,
    periodS: pt.wavePeriodS,
  }));

  const maxYLeft = Math.max(
    3.0,
    Math.ceil((Math.max(safety.peakWave24hM, safety.vesselWaveLimitM) + 0.6) * 2) / 2,
  );

  return (
    <div className="orca-glass rounded-2xl p-4 sm:p-5 my-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h4 className="font-editorial text-base sm:text-lg font-medium text-[var(--orca-ink)]">
            24h Sea-State, Tide &amp; Wind Safety Timeline
          </h4>
          <p className="text-xs text-[var(--orca-muted)] mt-0.5">
            {marine.harborName} · {safety.vesselName} limit{' '}
            <span className="font-mono-data text-[var(--orca-coral)] font-medium">
              {safety.vesselWaveLimitM.toFixed(1)}m
            </span>{' '}
            · High tide {marine.nextHighTide.time} ({marine.nextHighTide.heightM}m)
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[var(--orca-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: colors.wave }} />
            Wave (m)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: colors.tide }} />
            Tide (m)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: colors.wind }} />
            Wind (km/h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 border-t-2 border-dashed"
              style={{ borderColor: colors.limit }}
            />
            Vessel Limit
          </span>
        </div>
      </div>

      <div className="w-full h-[230px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="orcaWaveGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={colors.wave} stopOpacity={0.32} />
                <stop offset="95%" stopColor={colors.wave} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
            <XAxis
              dataKey="hour"
              tick={{ fontSize: 11, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={{ stroke: colors.grid }}
              interval={3}
            />
            <YAxis
              yAxisId="left"
              domain={[0, maxYLeft]}
              tick={{ fontSize: 11, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={false}
              unit="m"
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              domain={[0, Math.max(60, Math.ceil(safety.peakWind24hKmh / 10) * 10 + 10)]}
              tick={{ fontSize: 11, fill: colors.axis, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={false}
              unit="k"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: colors.tooltipBg,
                border: `1px solid ${colors.tooltipBorder}`,
                borderRadius: 12,
                color: colors.tooltipInk,
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
              }}
              formatter={(value: unknown, name: unknown) => {
                const num = Number(value);
                const label = String(name);
                if (label === 'waveM') return [`${num.toFixed(2)} m`, 'Wave Height'];
                if (label === 'tideM') return [`${num.toFixed(2)} m`, 'Tide Level'];
                if (label === 'windKmh') return [`${num.toFixed(1)} km/h`, 'Wind Speed'];
                return [String(value), label];
              }}
              labelFormatter={(l) => `${l} IST`}
            />
            <ReferenceLine
              yAxisId="left"
              y={safety.vesselWaveLimitM}
              stroke={colors.limit}
              strokeDasharray="6 4"
              strokeWidth={1.8}
              label={{
                value: `${safety.vesselWaveLimitM.toFixed(1)}m Vessel Limit`,
                position: 'insideTopRight',
                fill: colors.limit,
                fontSize: 10.5,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Area
              yAxisId="left"
              type="monotone"
              dataKey="waveM"
              stroke={colors.wave}
              strokeWidth={2.2}
              fill="url(#orcaWaveGrad)"
              activeDot={{ r: 4 }}
            />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="tideM"
              stroke={colors.tide}
              strokeWidth={1.7}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="windKmh"
              stroke={colors.wind}
              strokeWidth={1.7}
              strokeDasharray="3 3"
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
