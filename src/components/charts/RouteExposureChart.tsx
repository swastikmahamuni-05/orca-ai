import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp, Download, RotateCcw } from 'lucide-react';
import {
  AStarRouteResult,
  GeofenceResult,
  Harbor,
  LanguageCode,
  MarineForecastResult,
  SafetyAssessment,
  ThemeMode,
} from '../../data/types';
import { getUiStrings } from '../../data/uiStrings';
import { distanceToPolylineKm, haversineKm } from '../../tools/geofence';
import { IMBL_SEGMENTS } from '../../data/maritimeZones';
import { exportRowsToCsv, OceanCrosshairHud } from './OceanChartPrimitives';

interface RouteExposureChartProps {
  harbor: Harbor;
  route: AStarRouteResult;
  geofence: GeofenceResult;
  marine: MarineForecastResult;
  safety: SafetyAssessment;
  theme: ThemeMode;
  language?: LanguageCode;
  expanded?: boolean;
}

export const RouteExposureChart: React.FC<RouteExposureChartProps> = ({
  harbor,
  route,
  geofence,
  marine,
  safety,
  theme,
  language = 'en',
  expanded = false,
}) => {
  const isDark = theme === 'dark';
  const ui = getUiStrings(language);
  const [nauticalUnits, setNauticalUnits] = useState(false);
  const [lockedWpIdx, setLockedWpIdx] = useState<number | null>(null);
  const [showWaypoints, setShowWaypoints] = useState(false);

  const heightFactor = nauticalUnits ? 3.28084 : 1;
  const heightUnit = nauticalUnits ? 'ft' : 'm';

  const waypointMetrics = useMemo(() => {
    let cumKm = 0;
    const totalPts = Math.max(1, route.waypoints.length - 1);
    return route.waypoints.map(([lon, lat], idx) => {
      if (idx > 0) {
        const prev = route.waypoints[idx - 1];
        cumKm += haversineKm(prev[0], prev[1], lon, lat);
      }

      let minImblKm = Infinity;
      for (const seg of IMBL_SEGMENTS) {
        const d = distanceToPolylineKm(lon, lat, seg.coordinates).distKm;
        if (d < minImblKm) minImblKm = d;
      }

      const frac = idx / totalPts;
      const forecastIdx = Math.min(
        marine.hourly24h.length - 1,
        Math.round(frac * route.etaHours),
      );
      const pt = marine.hourly24h[forecastIdx] ?? marine.current;

      return {
        idx,
        wpLabel: idx === 0 ? harbor.name : idx === route.waypoints.length - 1 ? 'Target' : `WP${idx}`,
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
        cumKm: Number(cumKm.toFixed(1)),
        cumNm: Number((cumKm / 1.852).toFixed(1)),
        imblKm: Number(minImblKm.toFixed(1)),
        waveM: pt.waveHeightM,
        waveDisp: Number((pt.waveHeightM * heightFactor).toFixed(2)),
        windKmh: pt.windSpeedKmh,
      };
    });
  }, [route, harbor.name, marine, heightFactor]);

  const colors = {
    grid: isDark ? 'rgba(148, 197, 255, 0.10)' : 'rgba(15, 34, 62, 0.08)',
    axis: isDark ? '#8CA2BE' : '#5C708A',
    wave: isDark ? '#38BDF8' : '#0273B6',
    imbl: isDark ? '#34D399' : '#0B7A5F',
    limit: isDark ? '#F08A6C' : '#D95D39',
    dangerBand: isDark ? 'rgba(248, 113, 113, 0.08)' : 'rgba(217, 93, 57, 0.07)',
  };

  const waveLimitDisp = Number((safety.vesselWaveLimitM * heightFactor).toFixed(2));
  const waveYMax = Math.max(
    waveLimitDisp * 1.3,
    Math.ceil(Math.max(...waypointMetrics.map((w) => w.waveDisp), waveLimitDisp) * 1.15),
  );

  const selectedWp =
    lockedWpIdx !== null && waypointMetrics[lockedWpIdx] ? waypointMetrics[lockedWpIdx] : null;

  const handleExportCsv = () => {
    exportRowsToCsv(
      `orca-route-${harbor.id}-to-${route.destinationPfzId}.csv`,
      ['Waypoint', 'Lat', 'Lon', 'Cum_Dist_km', 'Cum_Dist_NM', 'Wave_Hs_m', 'Wind_kmh', 'IMBL_Margin_km'],
      waypointMetrics.map((w) => [
        w.wpLabel,
        w.lat,
        w.lon,
        w.cumKm,
        w.cumNm,
        w.waveM,
        w.windKmh,
        w.imblKm,
      ]),
    );
  };

  return (
    <div className={expanded ? 'flex flex-col h-full gap-4' : 'orca-glass rounded-xl p-4 sm:p-5 my-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--orca-glass-border)]">
        <div className="min-w-0">
          <h4 className="font-editorial text-base sm:text-lg font-semibold text-[var(--orca-ink)]">
            Safe Route Wave Height &amp; Border Margin
          </h4>
          <p className="text-xs text-[var(--orca-muted)] mt-0.5 truncate">
            {harbor.name} → {route.destinationName} · {route.avoidedZones.length} hazard zones avoided
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setNauticalUnits((n) => !n)}
            className="px-2 py-1 rounded-lg border border-[var(--orca-glass-border)] text-[11px] font-mono-data text-[var(--orca-muted)] hover:text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/40 transition cursor-pointer whitespace-nowrap"
          >
            {nauticalUnits ? ui.unitsLabel.nautical : ui.unitsLabel.metric}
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

      {/* Calibrated Corridor Telemetry KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2 border-b border-[var(--orca-glass-border)]">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--orca-muted)]">
            <span>{selectedWp ? `${selectedWp.wpLabel} Dist` : 'Route Distance'}</span>
            {selectedWp && (
              <button
                type="button"
                onClick={() => setLockedWpIdx(null)}
                className="inline-flex items-center gap-0.5 text-[10px] font-mono-data text-[var(--orca-cerulean)] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                All
              </button>
            )}
          </div>
          <div className="mt-0.5 flex items-baseline">
            <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
              {selectedWp ? selectedWp.cumNm.toFixed(1) : route.distanceNm.toFixed(1)}
            </span>
            <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">NM</span>
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">
            {selectedWp ? `${selectedWp.wpLabel} Waves` : 'Trip Time'}
          </div>
          <div className="mt-0.5 flex items-baseline">
            <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
              {selectedWp ? selectedWp.waveDisp.toFixed(2) : route.etaHours.toFixed(1)}
            </span>
            <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">
              {selectedWp ? heightUnit : 'hr'}
            </span>
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">Estimated Fuel</div>
          <div className="mt-0.5 flex items-baseline">
            <span className="font-telemetry text-2xl sm:text-[28px] font-semibold leading-none text-[var(--orca-ink)]">
              {route.estimatedFuelLiters}
            </span>
            <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">L</span>
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[var(--orca-muted)]">
            {selectedWp ? `${selectedWp.wpLabel} Border` : 'Nearest Sea Border'}
          </div>
          <div className="mt-0.5 flex items-baseline">
            <span
              className={`font-telemetry text-2xl sm:text-[28px] font-semibold leading-none ${
                (selectedWp ? selectedWp.imblKm : geofence.nearestImblDistanceKm) <= 5
                  ? 'text-[var(--orca-coral)]'
                  : 'text-[var(--orca-emerald)]'
              }`}
            >
              {(selectedWp ? selectedWp.imblKm : geofence.nearestImblDistanceKm).toFixed(1)}
            </span>
            <span className="text-xs font-mono-data font-medium text-[var(--orca-muted)] ml-1">km</span>
          </div>
        </div>
      </div>

      {/* Dual-Axis Hydrographic Plot: Wave Hs (Left) + IMBL Buffer (Right) */}
      <div className={expanded ? 'w-full h-[230px] shrink-0 cursor-crosshair' : 'w-full h-[195px] cursor-crosshair'}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={waypointMetrics}
            margin={{ top: 10, right: 10, left: -14, bottom: 0 }}
            onClick={(st) => {
              if (typeof st?.activeTooltipIndex === 'number') {
                setLockedWpIdx(st.activeTooltipIndex);
              }
            }}
          >
            <CartesianGrid strokeDasharray="2 3" stroke={colors.grid} />
            <ReferenceArea
              yAxisId="wave"
              y1={waveLimitDisp}
              y2={waveYMax}
              fill={colors.dangerBand}
              ifOverflow="extendDomain"
            />
            <XAxis
              dataKey="wpLabel"
              tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
              tickLine={{ stroke: colors.grid }}
              axisLine={{ stroke: colors.grid }}
            />
            <YAxis
              yAxisId="wave"
              domain={[0, waveYMax]}
              tick={{ fontSize: 10.5, fill: colors.axis, fontFamily: 'var(--font-sans)' }}
              tickLine={false}
              axisLine={{ stroke: colors.grid }}
              unit={heightUnit}
            />
            <YAxis
              yAxisId="imbl"
              orientation="right"
              domain={[0, 'dataMax + 10']}
              tick={{ fontSize: 10.5, fill: colors.imbl, fontFamily: 'var(--font-sans)' }}
              tickLine={false}
              axisLine={false}
              unit="km"
            />
            <Tooltip
              cursor={{ stroke: colors.wave, strokeWidth: 1, strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as (typeof waypointMetrics)[number] | undefined;
                if (!active || !row) return null;
                return (
                  <OceanCrosshairHud
                    active={active}
                    label={`${row.wpLabel} (${row.cumNm.toFixed(1)} NM)`}
                    subtitle={`${row.lat.toFixed(3)}°N, ${row.lon.toFixed(3)}°E`}
                    items={[
                      {
                        label: 'Expected Waves',
                        value: `${row.waveDisp.toFixed(2)} ${heightUnit}`,
                        color: colors.wave,
                      },
                      {
                        label: 'Sea Border Margin',
                        value: `${row.imblKm.toFixed(1)} km`,
                        color: colors.imbl,
                      },
                      {
                        label: 'Wind Speed',
                        value: `${row.windKmh.toFixed(0)} km/h`,
                      },
                    ]}
                    statusBadge={{
                      text:
                        row.imblKm <= 5
                          ? 'NEAR SEA BORDER'
                          : row.waveM > safety.vesselWaveLimitM
                            ? 'WAVES TOO HIGH'
                            : 'ROUTE CLEAR',
                      tone:
                        row.imblKm <= 5 || row.waveM > safety.vesselWaveLimitM ? 'danger' : 'ok',
                    }}
                    isDark={isDark}
                  />
                );
              }}
            />
            <ReferenceLine
              yAxisId="wave"
              y={waveLimitDisp}
              stroke={colors.limit}
              strokeDasharray="5 3"
              strokeWidth={1.5}
              label={{
                value: `${waveLimitDisp} ${heightUnit} Limit`,
                position: 'insideTopRight',
                fill: colors.limit,
                fontSize: 10,
                fontFamily: 'var(--font-sans)',
              }}
            />
            <Line
              yAxisId="wave"
              type="linear"
              dataKey="waveDisp"
              stroke={colors.wave}
              strokeWidth={2.2}
              dot={{ r: 2.5, fill: colors.wave, strokeWidth: 0 }}
              activeDot={{ r: 4.5, stroke: colors.wave, strokeWidth: 2, fill: isDark ? '#07101C' : '#FFFFFF' }}
            />
            <Line
              yAxisId="imbl"
              type="linear"
              dataKey="imblKm"
              stroke={colors.imbl}
              strokeWidth={1.7}
              strokeDasharray="4 3"
              dot={{ r: 2, fill: colors.imbl, strokeWidth: 0 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* On-Demand Collapsible Waypoint Table */}
      {expanded && (
        <div className="border-t border-[var(--orca-glass-border)] pt-2.5">
          <button
            type="button"
            onClick={() => setShowWaypoints((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orca-muted)] hover:text-[var(--orca-ink)] transition cursor-pointer"
          >
            {showWaypoints ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>Route Waypoints ({waypointMetrics.length})</span>
          </button>

          <AnimatePresence initial={false}>
            {showWaypoints && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="mt-2.5 max-h-[240px] overflow-y-auto orca-scroll"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] text-[var(--orca-muted)] border-b border-[var(--orca-glass-border)]">
                      <th className="py-2 pr-3 font-medium">Waypoint</th>
                      <th className="py-2 pr-3 font-medium">Coordinates</th>
                      <th className="py-2 pr-3 font-medium">Distance</th>
                      <th className="py-2 pr-3 font-medium">Waves</th>
                      <th className="py-2 font-medium">Border Margin</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-data divide-y divide-[var(--orca-glass-border)]">
                    {waypointMetrics.map((wp, idx) => (
                      <tr
                        key={idx}
                        onClick={() => setLockedWpIdx(idx)}
                        className={`cursor-pointer transition-colors ${
                          lockedWpIdx === idx
                            ? 'bg-[var(--orca-cerulean-soft)]'
                            : 'hover:bg-[var(--orca-cerulean-soft)]/35'
                        }`}
                      >
                        <td className="py-2 pr-3 text-[var(--orca-ink)] font-medium">{wp.wpLabel}</td>
                        <td className="py-2 pr-3 text-[var(--orca-muted)]">
                          {wp.lat.toFixed(3)}°N, {wp.lon.toFixed(3)}°E
                        </td>
                        <td className="py-2 pr-3">{wp.cumNm} NM</td>
                        <td className="py-2 pr-3">
                          <span className={wp.waveM > safety.vesselWaveLimitM ? 'text-[var(--orca-coral)] font-semibold' : ''}>
                            {wp.waveDisp.toFixed(2)} {heightUnit}
                          </span>
                        </td>
                        <td className="py-2">
                          <span className={wp.imblKm <= 5 ? 'text-[var(--orca-coral)] font-semibold' : ''}>
                            {wp.imblKm.toFixed(1)} km
                          </span>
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
    </div>
  );
};
