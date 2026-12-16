import React from 'react';
import { Anchor, Compass, MapPin, Shield } from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../../data/maritimeZones';
import { Harbor } from '../../data/types';

interface MissionOverviewMapProps {
  selectedHarborId: string;
  onSelectHarbor: (harborId: string) => void;
}

// Bounding box spanning Indian coast: lon 65..91E, lat 5..24.5N
const MIN_LON = 65.0;
const MAX_LON = 91.0;
const MIN_LAT = 5.5;
const MAX_LAT = 24.5;
const W = 540;
const H = 380;

function proj(lon: number, lat: number): [number, number] {
  const x = ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * W;
  const y = H - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * H;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

// Simplified authentic peninsular India coastal polyline (Kutch -> Konkan -> Kerala -> Comorin -> Coromandel -> Bengal)
const INDIA_COAST_COORDS: [number, number][] = [
  [68.6, 23.8],
  [69.0, 22.4],
  [70.1, 21.0],
  [72.6, 21.3],
  [72.8, 19.0],
  [73.28, 17.0], // Ratnagiri
  [73.46, 16.05], // Malvan
  [74.1, 14.9],
  [74.84, 12.91], // Mangalore
  [76.26, 9.93], // Kochi
  [77.55, 8.08], // Kanyakumari
  [78.15, 8.76], // Tuticorin
  [79.31, 9.29], // Rameswaram
  [79.85, 11.4],
  [80.29, 13.12], // Chennai
  [80.1, 15.6],
  [82.25, 16.95], // Kakinada
  [83.3, 17.69], // Vizag
  [85.8, 19.8],
  [86.7, 20.3], // Paradip
  [87.52, 21.62], // Digha
  [89.0, 21.9],
  [89.0, 24.5],
  [68.6, 24.5],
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

  const [ratX, ratY] = proj(activeHarbor.lon, activeHarbor.lat);

  return (
    <div className="orca-glass rounded-xl p-3.5 flex flex-col gap-2.5 border border-[var(--orca-glass-border)]">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[var(--orca-ink)]">
          <Compass className="w-4 h-4 text-[var(--orca-cerulean)]" />
          <span>Arabian Sea &amp; Indian Coastal Surveillance Grid</span>
        </div>
        <span className="font-mono-data text-[10.5px] px-2 py-0.5 rounded bg-[var(--orca-cerulean-soft)] text-[var(--orca-cerulean)]">
          Focus: {activeHarbor.name} ({activeHarbor.lat.toFixed(2)}°N, {activeHarbor.lon.toFixed(2)}°E)
        </span>
      </div>

      <div className="relative rounded-lg overflow-hidden border border-[var(--orca-glass-border)] bg-[#07162B] dark:bg-[#050E1B]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[250px] sm:h-[275px] block select-none">
          <defs>
            <pattern id="orca-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path
                d="M 36 0 L 0 0 0 36"
                fill="none"
                stroke="rgba(56, 189, 248, 0.11)"
                strokeWidth="0.7"
              />
            </pattern>
            <radialGradient id="ratnagiri-focus" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.45)" />
              <stop offset="70%" stopColor="rgba(2, 115, 182, 0.14)" />
              <stop offset="100%" stopColor="rgba(2, 115, 182, 0)" />
            </radialGradient>
          </defs>

          {/* Deep Ocean Background + Grid */}
          <rect width={W} height={H} fill="#07162B" />
          <rect width={W} height={H} fill="url(#orca-grid)" />

          {/* Subtle basin labels */}
          <text
            x="64"
            y="185"
            fill="rgba(148, 197, 255, 0.35)"
            fontSize="11"
            letterSpacing="3"
            fontFamily="monospace"
          >
            ARABIAN SEA
          </text>
          <text
            x="388"
            y="210"
            fill="rgba(148, 197, 255, 0.32)"
            fontSize="11"
            letterSpacing="2.5"
            fontFamily="monospace"
          >
            BAY OF BENGAL
          </text>

          {/* Continental India Mass */}
          <path
            d={coastPath}
            fill="#102542"
            stroke="rgba(125, 211, 252, 0.45)"
            strokeWidth="1.2"
          />

          {/* IMBL Segments */}
          {IMBL_SEGMENTS.map((seg) => {
            const pts = seg.coordinates
              .map(([lon, lat]) => proj(lon, lat).join(','))
              .join(' ');
            return (
              <polyline
                key={seg.id}
                points={pts}
                fill="none"
                stroke="#F08A6C"
                strokeWidth="1.6"
                strokeDasharray="4 3"
              />
            );
          })}

          {/* MPA Polygons */}
          {MARINE_PROTECTED_AREAS.map((mpa) => {
            const pts = mpa.polygon.map(([lon, lat]) => proj(lon, lat).join(',')).join(' ');
            return (
              <polygon
                key={mpa.id}
                points={pts}
                fill="rgba(251, 191, 36, 0.25)"
                stroke="#FBBF24"
                strokeWidth="1.1"
              />
            );
          })}

          {/* Active Harbor Focus Ring (Ratnagiri by default) */}
          <circle cx={ratX} cy={ratY} r="36" fill="url(#ratnagiri-focus)" />
          <circle
            cx={ratX}
            cy={ratY}
            r="19"
            fill="none"
            stroke="rgba(56, 189, 248, 0.7)"
            strokeWidth="1"
            strokeDasharray="2 2"
          />

          {/* 13 Harbors */}
          {INDIAN_HARBORS.map((h) => {
            const [hx, hy] = proj(h.lon, h.lat);
            const active = h.id === activeHarbor.id;
            return (
              <g
                key={h.id}
                onClick={() => onSelectHarbor(h.id)}
                className="cursor-pointer"
              >
                <title>{`${h.name}, ${h.state} (${h.basin})`}</title>
                <circle
                  cx={hx}
                  cy={hy}
                  r={active ? 5.5 : 3.2}
                  fill={active ? '#38BDF8' : '#E2E8F0'}
                  stroke="#07162B"
                  strokeWidth="1.4"
                />
                {(active || h.id === 'ratnagiri' || h.id === 'mumbai' || h.id === 'kochi' || h.id === 'chennai' || h.id === 'visakhapatnam') && (
                  <text
                    x={hx + (h.basin === 'Bay of Bengal' ? 7 : -7)}
                    y={hy + 3}
                    textAnchor={h.basin === 'Bay of Bengal' ? 'start' : 'end'}
                    fill={active ? '#7DD3FC' : 'rgba(226, 232, 240, 0.78)'}
                    fontSize={active ? '10' : '8.5'}
                    fontWeight={active ? '700' : '500'}
                    fontFamily="sans-serif"
                  >
                    {h.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Legend + Selected Harbor Profile */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--orca-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3 text-[#38BDF8]" /> Active Harbor ({activeHarbor.name})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 border-t-2 border-dashed border-[#F08A6C]" /> IMBL Boundary
          </span>
          <span className="inline-flex items-center gap-1">
            <Shield className="w-3 h-3 text-amber-500" /> MPA Exclusion
          </span>
        </div>
        <span className="font-mono-data inline-flex items-center gap-1">
          <Anchor className="w-3 h-3" /> Shelf {activeHarbor.shelfDepthM}m · Click harbor pin to switch
        </span>
      </div>
    </div>
  );
};
