import {
  CausalAnomalyPoint,
  DemoScenarioId,
  EoOceanResult,
  Harbor,
  PFZZone,
} from '../data/types';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function compassFromBearing(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

function destinationPoint(lat: number, lon: number, distKm: number, bearingDeg: number): [number, number] {
  const R = 6371;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lon1 = toRad(lon);
  const ang = distKm / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brng),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(ang) * Math.cos(lat1),
      Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [Number(((lat2 * 180) / Math.PI).toFixed(4)), Number(((lon2 * 180) / Math.PI).toFixed(4))];
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * ISRO Oceansat-3 (OCM-3) & INSAT-3DR Earth Observation PFZ + Causal Analytics Tool.
 * Ranks 3 offshore Potential Fishing Zones and constructs a 30-day vs. 5-year
 * SST warming & Chlorophyll-a drop anomaly time-series for causal decline diagnostics.
 */
export function analyzeOceanEO(harbor: Harbor, scenario: DemoScenarioId): EoOceanResult {
  const seed = hashSeed(harbor.id);
  const opticalDegraded = scenario === 'monsoon_cloud';
  const cloudCoverPct = opticalDegraded
    ? 84
    : scenario === 'cyclone_bob'
      ? 91
      : 18 + (seed % 22);

  const sensorSource = opticalDegraded
    ? 'EOS-06 OCM-3 Optical Degraded (84% Cloud) → AMSR2 Microwave SST + Sentinel-3 Altimetry Eddy Fallback'
    : 'ISRO EOS-06 (Oceansat-3) OCM-3 Chl-a + INSAT-3DR Thermal IR SST Composite';

  // Generate 3 ranked PFZ zones offshore along the harbor's continental shelf vector
  const zoneTemplates: Array<{
    rank: 1 | 2 | 3;
    distKm: number;
    bearingOffset: number;
    chlBoost: number;
    sstDelta: number;
    grad: number;
    depthFactor: number;
    suffix: string;
  }> = [
    {
      rank: 1,
      distKm: harbor.basin === 'Palk Bay' ? 14.5 : 28 + (seed % 11),
      bearingOffset: -12,
      chlBoost: 0.72,
      sstDelta: -0.45,
      grad: 1.45,
      depthFactor: 0.92,
      suffix: 'Primary Thermal Front',
    },
    {
      rank: 2,
      distKm: harbor.basin === 'Palk Bay' ? 19.2 : 41 + (seed % 14),
      bearingOffset: 16,
      chlBoost: 0.48,
      sstDelta: -0.25,
      grad: 1.12,
      depthFactor: 1.28,
      suffix: 'Shelf-Break Eddy',
    },
    {
      rank: 3,
      distKm: harbor.basin === 'Palk Bay' ? 11.4 : 21 + (seed % 9),
      bearingOffset: 28,
      chlBoost: 0.31,
      sstDelta: 0.1,
      grad: 0.88,
      depthFactor: 0.68,
      suffix: 'Coastal Upwelling Plume',
    },
  ];

  const pfzZones: PFZZone[] = zoneTemplates.map((tpl) => {
    const bearingDeg = Math.round(((harbor.offshoreBearingDeg + tpl.bearingOffset) % 360 + 360) % 360);
    const [lat, lon] = destinationPoint(harbor.lat, harbor.lon, tpl.distKm, bearingDeg);
    const chl = Number(Math.max(0.45, harbor.baselineChlMgM3 + tpl.chlBoost - (opticalDegraded ? 0.14 : 0)).toFixed(2));
    const sst = Number((harbor.baselineSstC + tpl.sstDelta).toFixed(2));
    const distanceNm = Number((tpl.distKm / 1.852).toFixed(1));
    const baseConf = tpl.rank === 1 ? 89 : tpl.rank === 2 ? 81 : 74;
    const confidencePct = opticalDegraded ? Math.max(54, baseConf - 22) : baseConf;

    const hazardOverlap = scenario === 'cyclone_bob' || (scenario === 'imbl_palk_bay' && tpl.rank === 2);
    const hazardNote =
      scenario === 'cyclone_bob'
        ? 'Overlaps active Cyclonic Storm 3.5m+ wave hazard corridor — DO NOT TRANSIT'
        : scenario === 'imbl_palk_bay' && tpl.rank === 2
          ? 'Proximity warning: within 2.5 km buffer of India–Sri Lanka IMBL'
          : null;

    return {
      id: `pfz_${harbor.id}_${tpl.rank}`,
      rank: tpl.rank,
      name: `${harbor.name} ${tpl.suffix} #${tpl.rank}`,
      lat,
      lon,
      distanceKm: Number(tpl.distKm.toFixed(1)),
      distanceNm,
      bearingDeg,
      bearingCompass: compassFromBearing(bearingDeg),
      sstC: sst,
      sstGradientCPer10Km: tpl.grad,
      chlorophyllMgM3: chl,
      depthM: Math.round(harbor.shelfDepthM * tpl.depthFactor),
      confidencePct,
      targetSpecies: harbor.targetSpecies.slice(0, tpl.rank === 1 ? 3 : 2),
      sensorSource,
      cloudCoverPct,
      hazardOverlap,
      hazardNote,
    };
  });

  // Construct 30-day vs 5-year causal ecosystem anomaly series (SST warming + Chl-a drop)
  const causalSeries30d: CausalAnomalyPoint[] = [];
  let sumSstAnom = 0;
  let sumChlPct = 0;

  for (let dayIdx = 0; dayIdx < 30; dayIdx++) {
    const progress = dayIdx / 29; // 0 -> 1 over last 30 days
    const seasonalWave = Math.sin(dayIdx * 0.24 + (seed % 5)) * 0.18;
    const baselineSst = Number((harbor.baselineSstC + seasonalWave * 0.5).toFixed(2));
    // Marine heatwave / weakened Ekman upwelling warming trend (+0.4°C to +1.85°C)
    const sstWarming = 0.42 + 1.38 * Math.pow(progress, 1.25) + Math.sin(dayIdx * 0.55) * 0.14;
    const currentSst = Number((baselineSst + sstWarming).toFixed(2));
    const sstAnomaly = Number((currentSst - baselineSst).toFixed(2));

    const baselineChl = Number(
      (harbor.baselineChlMgM3 + Math.cos(dayIdx * 0.21) * 0.14).toFixed(2),
    );
    // Thermal stratification suppresses nutrient upwelling, dropping Chlorophyll-a by ~38%
    const chlSuppressionFactor = 1 - (0.08 + 0.34 * Math.pow(progress, 1.15)) + Math.cos(dayIdx * 0.6) * 0.03;
    const currentChl = Number(Math.max(0.28, baselineChl * chlSuppressionFactor).toFixed(2));
    const chlAnomalyPct = Number((((currentChl - baselineChl) / baselineChl) * 100).toFixed(1));

    sumSstAnom += sstAnomaly;
    sumChlPct += chlAnomalyPct;

    const dt = new Date(Date.now() - (29 - dayIdx) * 86400000);
    const dayLabel = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

    causalSeries30d.push({
      dayLabel,
      dayOffset: -(29 - dayIdx),
      currentSstC: currentSst,
      baselineSstC: baselineSst,
      sstAnomalyC: sstAnomaly,
      currentChl,
      baselineChl,
      chlAnomalyPct,
    });
  }

  const meanSstAnomalyC = Number((sumSstAnom / 30).toFixed(2));
  const meanChlChangePct = Number((sumChlPct / 30).toFixed(1));

  return {
    harborId: harbor.id,
    satellitePassIso: new Date(Date.now() - 2.4 * 3600 * 1000).toISOString(),
    cloudCoverPct,
    opticalDegraded,
    sensorFallbackNote: opticalDegraded
      ? 'Monsoon cloud deck (84% optical occlusion over OCM-3 / MODIS) — switched to microwave SST (AMSR2) + sea-surface height eddy persistence (72h composite). Confidence downgraded accordingly.'
      : null,
    pfzZones,
    causalSeries30d,
    causalSummary: {
      meanSstAnomalyC,
      meanChlChangePct,
      upwellingIndex: 'Suppressed',
      primaryDriver:
        harbor.basin === 'Arabian Sea'
          ? 'Positive Indian Ocean Dipole / surface thermal stratification weakening coastal Ekman upwelling'
          : 'Upper-ocean warm pool stratification (+1.2°C–1.8°C) and reduced vertical nutrient mixing',
      ecologicalMechanism:
        'Persistent surface warming deepens the thermocline and cuts off nitrate-rich bottom waters from the euphotic zone, causing phytoplankton biomass (Chlorophyll-a) to decline and forcing pelagic shoals (sardines, mackerel) deeper or further offshore along cooler shelf-break fronts.',
    },
  };
}
