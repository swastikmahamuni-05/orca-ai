import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, RotateCcw } from 'lucide-react';

export interface HudItem {
  label: string;
  value: string;
  color?: string;
  note?: string;
}

export interface DouglasSeaScaleInfo {
  degree: number;
  label: string;
  tone: 'ok' | 'warn' | 'danger';
  incoisTier: string;
}

/**
 * WMO / INCOIS Douglas Sea State scale + High Wave Alert tiering.
 */
export function classifyDouglasSeaState(hsM: number): DouglasSeaScaleInfo {
  if (hsM <= 0.1) return { degree: 1, label: 'Calm (Rippled)', tone: 'ok', incoisTier: 'Calm' };
  if (hsM <= 0.5) return { degree: 2, label: 'Smooth', tone: 'ok', incoisTier: 'Smooth' };
  if (hsM <= 1.25) return { degree: 3, label: 'Slight', tone: 'ok', incoisTier: 'Slight' };
  if (hsM <= 2.5) return { degree: 4, label: 'Moderate', tone: 'warn', incoisTier: 'Moderate' };
  if (hsM <= 4.0) return { degree: 5, label: 'Rough (High Wave)', tone: 'danger', incoisTier: 'High Wave Alert' };
  if (hsM <= 6.0) return { degree: 6, label: 'Very Rough', tone: 'danger', incoisTier: 'Severe Surge' };
  return { degree: 7, label: 'High / Phenomenal', tone: 'danger', incoisTier: 'Extreme Sea' };
}

/**
 * WMO Beaufort Wind Force classification from 10m surface wind speed (km/h).
 */
export function classifyBeaufortWind(windKmh: number): { force: number; label: string } {
  if (windKmh < 2) return { force: 0, label: 'Calm' };
  if (windKmh <= 5) return { force: 1, label: 'Light Air' };
  if (windKmh <= 11) return { force: 2, label: 'Light Breeze' };
  if (windKmh <= 19) return { force: 3, label: 'Gentle Breeze' };
  if (windKmh <= 28) return { force: 4, label: 'Moderate Breeze' };
  if (windKmh <= 38) return { force: 5, label: 'Fresh Breeze' };
  if (windKmh <= 49) return { force: 6, label: 'Strong Breeze' };
  if (windKmh <= 61) return { force: 7, label: 'Near Gale' };
  if (windKmh <= 74) return { force: 8, label: 'Gale' };
  if (windKmh <= 88) return { force: 9, label: 'Strong Gale' };
  if (windKmh <= 102) return { force: 10, label: 'Storm' };
  return { force: 11, label: 'Violent Storm' };
}

/**
 * Spectral wave energy decomposition & steepness calculation:
 *   H_s^2 = H_swell^2 + H_windsea^2
 *   Deep-water wavelength L_0 = (g / 2*pi) * T_p^2 ≈ 1.56 * T_p^2
 */
export function computeWavePhysics(hsM: number, swellM: number, periodS: number) {
  const clampedSwell = Math.min(hsM, Math.max(0, swellM));
  const windSeaM = Number(Math.sqrt(Math.max(0, hsM * hsM - clampedSwell * clampedSwell)).toFixed(2));
  const swellSharePct = hsM > 0.05 ? Math.round(((clampedSwell * clampedSwell) / (hsM * hsM)) * 100) : 0;
  const wavelengthM = periodS > 0.5 ? 1.56 * periodS * periodS : 0;
  const steepness = wavelengthM > 1 ? hsM / wavelengthM : 0;
  return {
    windSeaM,
    swellSharePct,
    wavelengthM: Math.round(wavelengthM),
    steepnessRatio: Number(steepness.toFixed(4)),
    isSteepBreaking: steepness >= 0.04,
    isSwellDominant: swellSharePct >= 55,
  };
}

/**
 * Calibrated flat architectural crosshair tooltip HUD (zero generic rounded-blob shadows).
 */
export const OceanCrosshairHud: React.FC<{
  active?: boolean;
  label?: string;
  subtitle?: string;
  items: HudItem[];
  statusBadge?: { text: string; tone: 'ok' | 'warn' | 'danger' };
  isDark?: boolean;
}> = ({ active, label, subtitle, items, statusBadge, isDark }) => {
  if (!active || items.length === 0) return null;

  const badgeToneClass =
    statusBadge?.tone === 'danger'
      ? isDark
        ? 'text-rose-300 border-rose-400/40 bg-rose-500/15'
        : 'text-rose-700 border-rose-500/35 bg-rose-500/10'
      : statusBadge?.tone === 'warn'
        ? isDark
          ? 'text-amber-300 border-amber-400/40 bg-amber-500/15'
          : 'text-amber-800 border-amber-500/35 bg-amber-500/10'
        : isDark
          ? 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15'
          : 'text-emerald-800 border-emerald-600/30 bg-emerald-500/10';

  return (
    <div
      className={`px-3 py-2.5 rounded-md border text-[11px] font-mono-data min-w-[205px] ${
        isDark
          ? 'bg-[#081322]/96 border-[#38BDF8]/30 text-slate-100'
          : 'bg-[#FFFFFF]/96 border-[#0F223E]/20 text-[#0F223E]'
      }`}
    >
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-current/12">
        <div>
          <div className="font-semibold">{label}</div>
          {subtitle && <div className="text-[10px] opacity-70">{subtitle}</div>}
        </div>
        {statusBadge && (
          <span className={`px-1.5 py-0.5 rounded-sm border text-[10px] font-medium ${badgeToneClass}`}>
            {statusBadge.text}
          </span>
        )}
      </div>
      <div className="space-y-1">
        {items.map((item, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 opacity-80">
              {item.color && (
                <span
                  className="inline-block w-2.5 h-0.5 shrink-0"
                  style={{ backgroundColor: item.color }}
                />
              )}
              <span>{item.label}</span>
            </span>
            <span className="font-semibold tabular-nums">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Calibrated inline SVG Compass Rose with dynamic rotated bearing needle.
 */
export const CompassVectorDial: React.FC<{
  bearingDeg: number | null | undefined;
  label?: string;
  accentColor?: string;
  size?: number;
}> = ({ bearingDeg, label, accentColor = 'var(--orca-cerulean)', size = 48 }) => {
  const valid = bearingDeg !== null && bearingDeg !== undefined && Number.isFinite(bearingDeg);
  const angle = valid ? Number(bearingDeg) : 0;

  return (
    <div className="inline-flex items-center gap-2 shrink-0" title={valid ? `${angle}°` : 'Unavailable'}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        className="shrink-0 overflow-visible"
        aria-hidden="true"
      >
        <circle
          cx="24"
          cy="24"
          r="20"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="1"
        />
        <circle
          cx="24"
          cy="24"
          r="14"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.09"
          strokeDasharray="2 2"
          strokeWidth="1"
        />
        <text x="24" y="9" textAnchor="middle" fontSize="6" fill="currentColor" opacity="0.6" fontFamily="var(--font-sans)">
          N
        </text>
        <text x="40" y="26" textAnchor="middle" fontSize="6" fill="currentColor" opacity="0.48" fontFamily="var(--font-sans)">
          E
        </text>
        <text x="24" y="43" textAnchor="middle" fontSize="6" fill="currentColor" opacity="0.48" fontFamily="var(--font-sans)">
          S
        </text>
        <text x="8" y="26" textAnchor="middle" fontSize="6" fill="currentColor" opacity="0.48" fontFamily="var(--font-sans)">
          W
        </text>
        {valid && (
          <g
            transform={`rotate(${angle} 24 24)`}
            style={{ transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          >
            <line
              x1="24"
              y1="32"
              x2="24"
              y2="12"
              stroke={accentColor}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <polygon points="24,9 20.5,16 27.5,16" fill={accentColor} />
            <circle cx="24" cy="24" r="2.2" fill={accentColor} />
          </g>
        )}
      </svg>
      {label && <span className="text-[11px] font-mono-data text-[var(--orca-muted)]">{label}</span>}
    </div>
  );
};

/**
 * SAMUDRA Discrete Sea-State / Oceanographic Color Scale Bar with annotated bounds.
 */
export const SamudraColorScaleBar: React.FC<{
  title: string;
  stops: Array<{ color: string; label: string }>;
}> = ({ title, stops }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[10px] font-mono-data text-[var(--orca-muted)]">
      <span>{title}</span>
      <span>{stops[0]?.label} → {stops[stops.length - 1]?.label}</span>
    </div>
    <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}>
      {stops.map((s, idx) => (
        <div key={idx} className="flex flex-col gap-0.5">
          <div className="h-1.5 rounded-[1px]" style={{ backgroundColor: s.color }} />
          <span className="text-[9.5px] font-mono-data text-[var(--orca-muted)] truncate">
            {s.label}
          </span>
        </div>
      ))}
    </div>
  </div>
);

/**
 * SAMUDRA 5-Day Forecast Timeline Scrubber (Play/Pause + Time Slider).
 */
export const SamudraTimelineScrubber: React.FC<{
  count: number;
  activeIndex: number;
  isPlaying: boolean;
  labelText: string;
  sourceLabel: string;
  onTogglePlay: () => void;
  onChangeIndex: (idx: number) => void;
  onResetLive: () => void;
  isPinnedOrPlaying: boolean;
}> = ({
  count,
  activeIndex,
  isPlaying,
  labelText,
  sourceLabel,
  onTogglePlay,
  onChangeIndex,
  onResetLive,
  isPinnedOrPlaying,
}) => {
  if (count <= 1) return null;
  return (
    <div className="flex flex-wrap items-center gap-2.5 px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/70">
      <button
        type="button"
        onClick={onTogglePlay}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-[var(--orca-cerulean)] text-white hover:brightness-110 transition cursor-pointer shrink-0"
      >
        {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        <span>{isPlaying ? 'Pause' : 'Play 5d'}</span>
      </button>

      <input
        type="range"
        min={0}
        max={Math.max(0, count - 1)}
        value={Math.min(activeIndex, count - 1)}
        onChange={(e) => onChangeIndex(Number(e.target.value))}
        aria-label="Scrub SAMUDRA forecast timeline"
        className="flex-1 min-w-[120px] accent-[var(--orca-cerulean)] cursor-pointer h-1.5"
      />

      <span className="font-mono-data text-[11px] font-medium text-[var(--orca-ink)] whitespace-nowrap">
        {labelText}
      </span>

      <span className="font-mono-data text-[10px] text-[var(--orca-muted)] hidden sm:inline whitespace-nowrap">
        · {sourceLabel}
      </span>

      {isPinnedOrPlaying && (
        <button
          type="button"
          onClick={onResetLive}
          className="inline-flex items-center gap-0.5 text-[10.5px] font-mono-data text-[var(--orca-cerulean)] hover:underline cursor-pointer shrink-0"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          Now
        </button>
      )}
    </div>
  );
};

/**
 * Animated SVG Sparkline for dual-axis OSF cards (smooth path draw + active scrub indicator).
 */
export const AnimatedWaveSparkline: React.FC<{
  values: Array<number | null | undefined>;
  color: string;
  activeIndex?: number | null;
  threshold?: number;
  width?: number;
  height?: number;
}> = ({ values, color, activeIndex = null, threshold, width = 92, height = 28 }) => {
  const prefersReduced = useReducedMotion();
  const numericPts = values
    .map((v, i) => (typeof v === 'number' && Number.isFinite(v) ? { v, i } : null))
    .filter((p): p is { v: number; i: number } => p !== null);

  if (numericPts.length < 2) {
    return <div style={{ width, height }} className="opacity-25 border-b border-current/20 shrink-0" />;
  }

  const allVals = numericPts.map((p) => p.v);
  if (typeof threshold === 'number' && Number.isFinite(threshold)) {
    allVals.push(threshold);
  }
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(0.01, maxV - minV);
  const maxI = Math.max(1, values.length - 1);
  const padY = 3;
  const plotH = height - padY * 2;

  const toX = (i: number) => Number(((i / maxI) * (width - 4) + 2).toFixed(1));
  const toY = (v: number) => Number((padY + plotH - ((v - minV) / span) * plotH).toFixed(1));

  const d = numericPts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.i)},${toY(p.v)}`)
    .join(' ');

  const activePt =
    activeIndex !== null && activeIndex >= 0 && activeIndex < values.length
      ? typeof values[activeIndex] === 'number' && Number.isFinite(values[activeIndex])
        ? { x: toX(activeIndex), y: toY(values[activeIndex] as number) }
        : null
      : null;

  const threshY =
    typeof threshold === 'number' && Number.isFinite(threshold) ? toY(threshold) : null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {threshY !== null && (
        <line
          x1={2}
          y1={threshY}
          x2={width - 2}
          y2={threshY}
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
      )}
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0.35 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      />
      {activePt && (
        <circle
          cx={activePt.x}
          cy={activePt.y}
          r="2.6"
          fill={color}
          stroke="var(--orca-canvas)"
          strokeWidth="1.2"
        />
      )}
    </svg>
  );
};

/**
 * Download tabular time-series rows as clean RFC-4180 CSV.
 */
export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): void {
  const escape = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
