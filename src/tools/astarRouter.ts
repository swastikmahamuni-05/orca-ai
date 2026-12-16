import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from '../data/maritimeZones';
import {
  AStarRouteResult,
  DemoScenarioId,
  Harbor,
  MarineForecastResult,
  PFZZone,
  VesselClass,
} from '../data/types';
import {
  distanceToPolygonEdgeKm,
  distanceToPolylineKm,
  haversineKm,
  isPointInPolygon,
} from './geofence';

interface GridNode {
  gx: number;
  gy: number;
  g: number;
  f: number;
  parentKey: string | null;
}

export interface AStarRouteOptions {
  /** Override max A* node expansions (defaults to 1400). */
  maxNodes?: number;
  /** Treat IMBL <6km buffer and MPA polygons as strictly impassable barriers. */
  strictImpassableZones?: boolean;
  /** Optional custom blocked predicate for grid testing of unreachable destinations. */
  isCellImpassable?: (lon: number, lat: number) => boolean;
}

function isValidLonLat(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Real 8-directional A* cost-surface maritime pathfinder over a 2D ocean grid.
 * Avoids IMBL 6km safety buffers, Marine Protected Area polygons, and storm/high-wave cells.
 * Never represents an unreached or invalid fallback path as a verified safe corridor.
 */
export function computeSafeAStarRoute(
  harbor: Harbor,
  targetPfz: PFZZone,
  vessel: VesselClass,
  marine: MarineForecastResult,
  scenario: DemoScenarioId,
  options?: AStarRouteOptions,
): AStarRouteResult {
  const startLon = harbor.lon;
  const startLat = harbor.lat;
  const goalLon = targetPfz.lon;
  const goalLat = targetPfz.lat;
  const maxNodes = options?.maxNodes ?? 1400;
  const strictImpassableZones = options?.strictImpassableZones ?? false;

  const activeCycloneDanger = (marine.activeCyclones ?? []).some((cyc) => {
    const level = (cyc.alertLevel ?? '').toLowerCase();
    return cyc.distanceKm < 350 || ((level === 'red' || level === 'orange') && cyc.distanceKm < 500);
  });
  const cycloneSuspended = scenario === 'cyclone_bob' || activeCycloneDanger;

  if (!isValidLonLat(startLon, startLat) || !isValidLonLat(goalLon, goalLat)) {
    const anchorLon = isValidLonLat(startLon, startLat) ? startLon : 0;
    const anchorLat = isValidLonLat(startLon, startLat) ? startLat : 0;
    const fallbackWaypoints: [number, number][] = [
      [anchorLon, anchorLat],
      [anchorLon, anchorLat],
    ];
    const fallbackReason =
      'Invalid or out-of-bounds route coordinates; hazard-safe passage cannot be established.';
    return {
      originHarborId: harbor.id,
      destinationPfzId: targetPfz.id,
      destinationName: targetPfz.name,
      waypoints: fallbackWaypoints,
      geojson: {
        type: 'Feature',
        properties: {
          origin: harbor.name,
          destination: targetPfz.name,
          distanceKm: 0,
          distanceNm: 0,
          vessel: vessel.name,
          status: 'FALLBACK_UNVERIFIED_HAZARD',
          isFallbackRoute: true,
        },
        geometry: {
          type: 'LineString',
          coordinates: fallbackWaypoints,
        },
      },
      distanceKm: 0,
      distanceNm: 0,
      etaHours: 0,
      estimatedFuelLiters: 0,
      avoidedZones: [],
      nodesExplored: 0,
      safetyScorePct: 0,
      routeBlockedByHazard: true,
      isFallbackRoute: true,
      reachedDestination: false,
      fallbackReason,
    };
  }

  const pad = 0.28;
  const minLon = Math.min(startLon, goalLon) - pad;
  const maxLon = Math.max(startLon, goalLon) + pad;
  const minLat = Math.min(startLat, goalLat) - pad;
  const maxLat = Math.max(startLat, goalLat) + pad;

  const gridSize = 26;
  const dLon = (maxLon - minLon) / (gridSize - 1);
  const dLat = (maxLat - minLat) / (gridSize - 1);

  const toGrid = (lon: number, lat: number): [number, number] => [
    Math.max(0, Math.min(gridSize - 1, Math.round((lon - minLon) / dLon))),
    Math.max(0, Math.min(gridSize - 1, Math.round((lat - minLat) / dLat))),
  ];

  const toCoords = (gx: number, gy: number): [number, number] => [
    Number((minLon + gx * dLon).toFixed(4)),
    Number((minLat + gy * dLat).toFixed(4)),
  ];

  const [sx, sy] = toGrid(startLon, startLat);
  const [ex, ey] = toGrid(goalLon, goalLat);

  // Synthetic localized squall / rough-sea cell centered slightly offset from direct rhumb line
  const midLon = (startLon + goalLon) / 2 + (harbor.basin === 'Bay of Bengal' ? 0.04 : -0.04);
  const midLat = (startLat + goalLat) / 2 + 0.03;
  const stormRadiusKm = scenario === 'cyclone_bob' ? 42 : marine.current.waveHeightM > 1.4 ? 12 : 6;

  const avoidedSet = new Set<string>();

  const cellPenalty = (gx: number, gy: number): number => {
    const [lon, lat] = toCoords(gx, gy);
    if (options?.isCellImpassable?.(lon, lat)) {
      avoidedSet.add('Unreachable Hazard Barrier');
      return Number.POSITIVE_INFINITY;
    }
    if ((gx === sx && gy === sy) || (gx === ex && gy === ey)) return 1;
    let multiplier = 1.0;

    // IMBL 6km buffer penalty (impassable when strictImpassableZones=true)
    for (const seg of IMBL_SEGMENTS) {
      const { distKm } = distanceToPolylineKm(lon, lat, seg.coordinates);
      if (distKm < 6.0) {
        avoidedSet.add(seg.name);
        return strictImpassableZones ? Number.POSITIVE_INFINITY : 140;
      }
      if (distKm < 12.0) {
        avoidedSet.add(seg.name);
        multiplier += 6.5;
      }
    }

    // MPA polygon avoidance (impassable when strictImpassableZones=true)
    for (const mpa of MARINE_PROTECTED_AREAS) {
      if (isPointInPolygon(lon, lat, mpa.polygon)) {
        avoidedSet.add(mpa.name);
        return strictImpassableZones ? Number.POSITIVE_INFINITY : 110;
      }
      const edgeDist = distanceToPolygonEdgeKm(lon, lat, mpa.polygon);
      if (edgeDist < 4.5) {
        avoidedSet.add(mpa.name);
        multiplier += 5.0;
      }
    }

    // Rough wave / localized squall cell avoidance
    const stormDist = haversineKm(lon, lat, midLon, midLat);
    if (stormDist < stormRadiusKm) {
      avoidedSet.add(
        scenario === 'cyclone_bob'
          ? 'Bay of Bengal Cyclonic Core (>3.5m waves)'
          : 'Localized High-Swell / Chop Cell',
      );
      multiplier += scenario === 'cyclone_bob' ? 25 : 4.2;
    }

    return multiplier;
  };

  const keyOf = (x: number, y: number) => `${x},${y}`;
  const openMap = new Map<string, GridNode>();
  const closedSet = new Set<string>();
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>();

  const startKey = keyOf(sx, sy);
  const goalKey = keyOf(ex, ey);
  gScore.set(startKey, 0);
  openMap.set(startKey, {
    gx: sx,
    gy: sy,
    g: 0,
    f: Math.hypot(ex - sx, ey - sy),
    parentKey: null,
  });

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let nodesExplored = 0;
  let reached = false;

  while (openMap.size > 0 && nodesExplored < maxNodes) {
    let bestKey = '';
    let bestNode: GridNode | null = null;
    for (const [k, node] of openMap.entries()) {
      if (!bestNode || node.f < bestNode.f) {
        bestNode = node;
        bestKey = k;
      }
    }
    if (!bestNode) break;

    if (bestKey === goalKey) {
      // Also verify destination cell itself is not inside an impassable barrier
      const destPenalty = cellPenalty(ex, ey);
      if (Number.isFinite(destPenalty)) {
        reached = true;
      }
      break;
    }

    openMap.delete(bestKey);
    closedSet.add(bestKey);
    nodesExplored++;

    for (const [dx, dy, stepCost] of dirs) {
      const nx = bestNode.gx + dx;
      const ny = bestNode.gy + dy;
      if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
      const nKey = keyOf(nx, ny);
      if (closedSet.has(nKey)) continue;

      const penalty = cellPenalty(nx, ny);
      if (!Number.isFinite(penalty)) continue;
      const tentativeG = bestNode.g + stepCost * penalty;
      const prevG = gScore.get(nKey) ?? Infinity;
      if (tentativeG < prevG) {
        cameFrom.set(nKey, bestKey);
        gScore.set(nKey, tentativeG);
        const h = Math.hypot(ex - nx, ey - ny);
        openMap.set(nKey, {
          gx: nx,
          gy: ny,
          g: tentativeG,
          f: tentativeG + h,
          parentKey: bestKey,
        });
      }
    }
  }

  // Reconstruct waypoint coordinates
  const rawWaypoints: [number, number][] = [];
  if (reached) {
    let curr: string | undefined = goalKey;
    while (curr) {
      const [gxStr, gyStr] = curr.split(',');
      rawWaypoints.push(toCoords(Number(gxStr), Number(gyStr)));
      curr = cameFrom.get(curr);
    }
    rawWaypoints.reverse();
  }

  const usedStraightFallback = !reached || rawWaypoints.length === 0;
  // Pin exact start harbor and exact destination PFZ coordinates & preserve same-cell direct leg
  const waypoints: [number, number][] =
    reached && rawWaypoints.length >= 2
      ? [[startLon, startLat], ...rawWaypoints.slice(1, -1), [goalLon, goalLat]]
      : reached && rawWaypoints.length === 1
        ? [
            [startLon, startLat],
            [goalLon, goalLat],
          ]
        : [
            [startLon, startLat],
            [Number(((startLon + goalLon) / 2).toFixed(4)), Number(((startLat + goalLat) / 2).toFixed(4))],
            [goalLon, goalLat],
          ];

  let fallbackCrossesHazard = false;
  if (usedStraightFallback) {
    for (const [wLon, wLat] of waypoints) {
      for (const seg of IMBL_SEGMENTS) {
        if (distanceToPolylineKm(wLon, wLat, seg.coordinates).distKm < 6.0) {
          fallbackCrossesHazard = true;
          avoidedSet.add(seg.name);
        }
      }
      for (const mpa of MARINE_PROTECTED_AREAS) {
        if (isPointInPolygon(wLon, wLat, mpa.polygon)) {
          fallbackCrossesHazard = true;
          avoidedSet.add(mpa.name);
        }
      }
    }
  }

  let totalKm = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    totalKm += haversineKm(
      waypoints[i][0],
      waypoints[i][1],
      waypoints[i + 1][0],
      waypoints[i + 1][1],
    );
  }
  const distanceKm = Number(totalKm.toFixed(1));
  const distanceNm = Number((distanceKm / 1.852).toFixed(1));
  const etaHours = Number((distanceNm / vessel.cruiseSpeedKnots).toFixed(1));
  const estimatedFuelLiters = Math.round(distanceNm * vessel.fuelLitersPerNm);
  const routeBlockedByHazard = cycloneSuspended || !reached || usedStraightFallback || fallbackCrossesHazard;
  const fallbackReason = usedStraightFallback
    ? 'A* pathfinder failed to reach destination within hazard/grid search bounds; straight-line fallback cannot establish hazard-safe passage.'
    : null;

  const routeStatus = cycloneSuspended
    ? 'SUSPENDED_HAZARD'
    : usedStraightFallback
      ? 'FALLBACK_UNVERIFIED_HAZARD'
      : 'SAFE_CORRIDOR';

  const safetyScorePct = cycloneSuspended
    ? 18
    : usedStraightFallback
      ? 15
      : scenario === 'imbl_palk_bay'
        ? 76
        : 94;

  return {
    originHarborId: harbor.id,
    destinationPfzId: targetPfz.id,
    destinationName: targetPfz.name,
    waypoints,
    geojson: {
      type: 'Feature',
      properties: {
        origin: harbor.name,
        destination: targetPfz.name,
        distanceKm,
        distanceNm,
        vessel: vessel.name,
        status: routeStatus,
        isFallbackRoute: usedStraightFallback,
      },
      geometry: {
        type: 'LineString',
        coordinates: waypoints,
      },
    },
    distanceKm,
    distanceNm,
    etaHours,
    estimatedFuelLiters,
    avoidedZones: Array.from(avoidedSet),
    nodesExplored,
    safetyScorePct,
    routeBlockedByHazard,
    isFallbackRoute: usedStraightFallback,
    reachedDestination: reached,
    fallbackReason,
  };
}
