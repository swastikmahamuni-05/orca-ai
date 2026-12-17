import React from 'react';
import { Anchor, Compass, MapPin, Shield } from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../data/maritimeZones';
import { Harbor } from '../../data/types';

interface MissionOverviewMapProps {
  selectedHarborId: string | null;
  onSelectHarbor: (harborId: string) => void;
}

// Bounding box spanning Indian coast + Sri Lanka: lon 65.5..90.5E, lat 5.5..24.2N
const MIN_LON = 65.5;
const MAX_LON = 90.5;
const MIN_LAT = 5.5;
const MAX_LAT = 24.2;
const W = 540;
const H = 376;

function proj(lon: number, lat: number): [number, number] {
  const x = ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * W;
  const y = H - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * H;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

// Higher-resolution peninsular India coastline (Kutch -> Khambhat -> Konkan -> Malabar -> Comorin -> Palk Strait -> Coromandel -> Odisha -> Sundarbans)
const INDIA_COAST_COORDS: [number, number][] = [
  [68.45, 23.85],
  [68.92, 23.08],
  [69.75, 22.92],
  [70.25, 22.46],
  [69.05, 22.24],
  [69.6, 21.64], // Porbandar
  [70.36, 20.9], // Veraval
  [71.15, 20.72],
  [72.18, 21.72], // Gulf of Khambhat W
  [72.62, 21.75], // Gulf of Khambhat E
  [72.82, 20.92],
  [72.78, 19.65],
  [72.82, 18.96], // Mumbai
  [73.02, 18.2],
  [73.28, 16.99], // Ratnagiri
  [73.46, 16.05], // Malvan
  [73.78, 15.42], // Goa
  [74.12, 14.81], // Karwar
  [74.45, 13.95],
  [74.84, 12.91], // Mangalore
  [75.36, 11.86],
  [75.78, 11.25], // Kozhikode
  [76.26, 9.93], // Kochi
  [76.58, 8.88],
  [77.54, 8.08], // Kanyakumari
  [78.15, 8.76], // Tuticorin
  [78.92, 9.18],
  [79.31, 9.29], // Rameswaram / Pamban
  [79.12, 9.88], // Palk Bay W
  [79.85, 10.3], // Point Calimere
  [79.84, 11.48],
  [80.29, 13.12], // Chennai
  [80.18, 14.9],
  [80.32, 15.88],
  [81.15, 15.72], // Krishna Delta
  [82.25, 16.95], // Kakinada
  [83.22, 17.69], // Visakhapatnam
  [84.62, 18.95],
  [85.55, 19.65], // Chilika
  [86.71, 20.32], // Paradip
  [87.02, 21.15],
  [87.52, 21.62], // Digha
  [88.15, 21.7], // Sagar / Hooghly
  [89.05, 21.85], // Sundarbans
  [89.6, 24.2],
  [68.45, 24.2],
];

// Sri Lanka outline for Palk Bay & Gulf of Mannar IMBL clarity
const SRI_LANKA_COAST: [number, number][] = [
  [79.95, 9.78], // Jaffna
  [80.82, 9.05],
  [81.23, 8.58], // Trincomalee
  [81.84, 7.7],
  [81.6, 6.45],
  [80.42, 5.94],
  [79.84, 6.92], // Colombo
  [79.82, 8.1],
  [79.72, 9.02], // Mannar
];

export const MissionOverviewMap: React.FC<MissionOverviewMapProps> = ({
  selectedHarborId,
  onSelectHarbor,
}) => {
  const activeHarbor: Harbor =
    INDIAN_HARBORS.find((h) => h.id === selectedHarborId) ??
    INDIAN_HARBORS.find((h) => h.id === 'ratnagiri')!;

  const coastPath =
    INDIA_COAST_COORDS.map(([lon, lat], i) => {
      const [x, y] = proj(lon, lat);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    }).join(' ') + ' Z';

  const sriLankaPath =
    SRI_LANKA_COAST.map(([lon, lat], i) => {
      const [x, y] = proj(lon, lat);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    }).join(' ') + ' Z';

  const [activeX, activeY] = proj(activeHarbor.lon, activeHarbor.lat);
  const latTicks = [10, 15, 20];
  const lonTicks = [70, 75, 80, 85];

  return (
    <div className="orca-panel rounded-xl p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[var(--orca-ink)]">
          <Compass className="w-4 h-4 text-[var(--orca-cerulean)] shrink-0" />
          <span>Indian Coastal Harbors Map</span>
        </div>
        <span className="font-mono-data text-[11px] text-[var(--orca-muted)] tabular-nums">
          {activeHarbor.name} · {activeHarbor.lat.toFixed(2)}°N, {activeHarbor.lon.toFixed(2)}°E
        </span>
      </div>

      <div className="relative rounded-lg overflow-hidden border border-[var(--orca-glass-border)] bg-[#071526]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[252px] sm:h-[278px] block select-none">
          <defs>
            <linearGradient id="ocean-depth" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#081A30" />
              <stop offset="100%" stopColor="#050F1E" />
            </linearGradient>
            <radialGradient id="harbor-focus-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.34)" />
              <stop offset="70%" stopColor="rgba(2, 115, 182, 0.1)" />
              <stop offset="100%" stopColor="rgba(2, 115, 182, 0)" />
            </radialGradient>
          </defs>

          <rect width={W} height={H} fill="url(#ocean-depth)" />

          {/* Calibrated Lat / Lon Graticules */}
          {latTicks.map((lat) => {
            const [, y] = proj(MIN_LON, lat);
            return (
              <g key={`lat-${lat}`}>
                <line x1={0} y1={y} x2={W} y2={y} stroke="rgba(148, 197, 255, 0.10)" strokeWidth="0.7" />
                <text x={7} y={y - 3} fill="rgba(148, 197, 255, 0.45)" fontSize="8.5" fontFamily="var(--font-sans)">
                  {lat}°N
                </text>
              </g>
            );
          })}
          {lonTicks.map((lon) => {
            const [x] = proj(lon, MIN_LAT);
            return (
              <g key={`lon-${lon}`}>
                <line x1={x} y1={0} x2={x} y2={H} stroke="rgba(148, 197, 255, 0.10)" strokeWidth="0.7" />
                <text x={x + 3} y={H - 6} fill="rgba(148, 197, 255, 0.45)" fontSize="8.5" fontFamily="var(--font-sans)">
                  {lon}°E
                </text>
              </g>
            );
          })}

          {/* Ocean Basin Labels */}
          <text
            x="48"
            y="196"
            fill="rgba(148, 197, 255, 0.30)"
            fontSize="10.5"
            letterSpacing="3"
            fontFamily="var(--font-sans)"
          >
            ARABIAN SEA
          </text>
          <text
            x="386"
            y="214"
            fill="rgba(148, 197, 255, 0.28)"
            fontSize="10.5"
            letterSpacing="2.5"
            fontFamily="var(--font-sans)"
          >
            BAY OF BENGAL
          </text>

          {/* Subtle Continental Shelf Bathymetry Halo */}
          <path
            d={coastPath}
            fill="none"
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth="12"
            strokeLinejoin="round"
          />

          {/* Peninsular India & Sri Lanka Landmasses */}
          <path
            d={coastPath}
            fill="#102542"
            stroke="rgba(125, 211, 252, 0.5)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d={sriLankaPath}
            fill="#102542"
            stroke="rgba(125, 211, 252, 0.35)"
            strokeWidth="1"
            strokeLinejoin="round"
          />

          {/* IMBL Segments */}
          {IMBL_SEGMENTS.map((seg) => {
            const pts = seg.coordinates.map(([lon, lat]) => proj(lon, lat).join(',')).join(' ');
            return (
              <polyline
                key={seg.id}
                points={pts}
                fill="none"
                stroke="#F08A6C"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            );
          })}

          {/* MPA Exclusion Polygons */}
          {MARINE_PROTECTED_AREAS.map((mpa) => {
            const pts = mpa.polygon.map(([lon, lat]) => proj(lon, lat).join(',')).join(' ');
            return (
              <polygon
                key={mpa.id}
                points={pts}
                fill="rgba(251, 191, 36, 0.24)"
                stroke="#FBBF24"
                strokeWidth="1.1"
              />
            );
          })}

          {/* Active Harbor Calibration Reticle */}
          <circle cx={activeX} cy={activeY} r="32" fill="url(#harbor-focus-glow)" />
          <circle
            cx={activeX}
            cy={activeY}
            r="14"
            fill="none"
            stroke="rgba(56, 189, 248, 0.72)"
            strokeWidth="1"
            strokeDasharray="2 2"
          />

          {/* 13 Interactive Harbors */}
          {INDIAN_HARBORS.map((h) => {
            const [hx, hy] = proj(h.lon, h.lat);
            const active = h.id === activeHarbor.id;
            const labelRight = h.basin === 'Bay of Bengal' || h.id === 'rameswaram';
            const showLabel =
              active ||
              h.id === 'ratnagiri' ||
              h.id === 'mumbai' ||
              h.id === 'kochi' ||
              h.id === 'chennai' ||
              h.id === 'visakhapatnam' ||
              h.id === 'porbandar';
            return (
              <g
                key={h.id}
                onClick={() => onSelectHarbor(h.id)}
                className="cursor-pointer"
              >
                <title>{`${h.name}, ${h.state} (${h.basin})`}</title>
                <circle cx={hx} cy={hy} r={10} fill="transparent" />
                <circle
                  cx={hx}
                  cy={hy}
                  r={active ? 5 : 3.2}
                  fill={active ? '#38BDF8' : '#E2E8F0'}
                  stroke="#071526"
                  strokeWidth="1.4"
                />
                {showLabel && (
                  <text
                    x={hx + (labelRight ? 7 : -7)}
                    y={hy + 3}
                    textAnchor={labelRight ? 'start' : 'end'}
                    fill={active ? '#7DD3FC' : 'rgba(226, 232, 240, 0.80)'}
                    fontSize={active ? '10' : '8.5'}
                    fontWeight={active ? '700' : '500'}
                    fontFamily="var(--font-sans)"
                  >
                    {h.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Unboxed Footer Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--orca-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3 text-[var(--orca-cerulean)]" /> {activeHarbor.name}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 border-t-2 border-dashed border-[#F08A6C]" /> Sea Border
          </span>
          <span className="inline-flex items-center gap-1">
            <Shield className="w-3 h-3 text-amber-500" /> Protected Zone
          </span>
        </div>
        <span className="font-mono-data inline-flex items-center gap-1 tabular-nums">
          <Anchor className="w-3 h-3" /> Sea Depth {activeHarbor.shelfDepthM} m · Tap pin to switch
        </span>
      </div>
    </div>
  );
};
