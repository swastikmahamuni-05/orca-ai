import { DemoScenarioId, EoOceanResult, Harbor } from '../data/types';

/**
 * Fetches ONLY verified live EO telemetry via server-side proxy (/api/eo/ocean-analysis):
 * - INCOIS GeoServer WMS GetFeatureInfo (SST + Chl-a — null if cloud-masked/unmapped)
 * - INCOIS THREDDS OSF (SST_NIO + CURRENTS_NIO)
 * - Open-Meteo Marine 30-day SST & Currents + Live Cloud Cover
 * Never synthesizes fake PFZ coordinates or fake Chlorophyll-a series when upstream feeds are blocked/masked.
 */
export async function analyzeOceanEO(
  harbor: Harbor,
  scenario: DemoScenarioId,
  historicalReplayDate = '2026-12-14',
): Promise<EoOceanResult> {
  if (scenario === 'historical_replay') {
    try {
      const replayRes = await fetch(
        `/api/demo/historical-replay?harborId=${encodeURIComponent(harbor.id)}&date=${encodeURIComponent(historicalReplayDate)}`,
      );
      if (replayRes.ok) {
        const data = (await replayRes.json()) as { eo: EoOceanResult };
        return data.eo;
      }
    } catch {
      // Fall through to honest unavailable state below
    }
  }

  const params = new URLSearchParams({
    harborId: harbor.id,
    harborName: harbor.name,
    basin: harbor.basin,
    lat: String(harbor.lat),
    lon: String(harbor.lon),
    bearing: String(harbor.offshoreBearingDeg),
    baselineSst: String(harbor.baselineSstC),
    shelfDepth: String(harbor.shelfDepthM),
    species: harbor.targetSpecies.join(','),
    scenario,
  });

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 11000);
  try {
    const res = await fetch(`/api/eo/ocean-analysis?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`EO proxy returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as EoOceanResult;
    if (!data || !Array.isArray(data.pfzZones)) {
      throw new Error('Incomplete EO proxy response');
    }
    return data;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'EO server proxy unreachable';
    // Return honest unavailable payload instead of fabricating fake PFZs or fake Chl-a
    return {
      harborId: harbor.id,
      satellitePassIso: new Date().toISOString(),
      cloudCoverPct: null,
      opticalDegraded: true,
      officialPfzStatus: {
        wfsAvailable: false,
        wmsOverlayAvailable: true,
        reason: `Live EO analysis unreachable (${reason}). Refusing to fabricate PFZ coordinates or Chlorophyll-a values.`,
      },
      sensorFallbackNote: `Live EO proxy unavailable (${reason}). Check server connectivity or inspect live INCOIS WMS raster overlay.`,
      pfzZones: [
        {
          id: `shelf_${harbor.id}_ref`,
          rank: 1,
          name: `${harbor.name} Offshore Reference Point`,
          isOfficialPfzAdvisory: false,
          advisoryStatusNote: 'Upstream EO feed unavailable; coordinates reflect harbor offshore vector only.',
          lat: Number((harbor.lat + 0.15 * Math.cos((harbor.offshoreBearingDeg * Math.PI) / 180)).toFixed(4)),
          lon: Number((harbor.lon + 0.15 * Math.sin((harbor.offshoreBearingDeg * Math.PI) / 180)).toFixed(4)),
          distanceKm: 16.7,
          distanceNm: 9.0,
          bearingDeg: harbor.offshoreBearingDeg,
          bearingCompass: 'Offshore',
          sstC: null,
          sstGradientCPer10Km: null,
          chlorophyllMgM3: null,
          depthM: harbor.shelfDepthM,
          confidencePct: 0,
          targetSpecies: harbor.targetSpecies.slice(0, 2),
          sensorSource: 'Unavailable',
          cloudCoverPct: null,
          hazardOverlap: scenario === 'cyclone_bob',
          hazardNote: null,
        },
      ],
      causalSeries30d: [],
      causalSummary: {
        meanSstAnomalyC: null,
        meanChlChangePct: null,
        chlSeriesAvailable: false,
        chlAvailabilityNote: 'Live EO proxy unavailable.',
        upwellingIndex: 'Unknown',
        primaryDriver: `Live 30-day SST archive unreachable (${reason}).`,
        ecologicalMechanism: 'No synthetic causal data generated.',
      },
      liveProvenance: {
        mode: 'unavailable',
        upstreamSources: [],
        incoisSstSampleC: null,
        incoisChlSampleMgM3: null,
        incoisThreddsSstC: null,
        incoisThreddsCurrentMs: null,
        openMeteoSstC: null,
        openMeteoCurrentMs: null,
        mosdacOnline: false,
        missingOfficialFeeds: [
          'INCOIS PFZ Vector WFS / Sagar Vani JSON API (HTTP 403)',
          'INCOIS Real-Time Tide Gauge Station JSON',
          'ISRO MOSDAC EOS-06 OCM-3 / INSAT-3DR Granule API',
        ],
      },
    };
  } finally {
    window.clearTimeout(timer);
  }
}
