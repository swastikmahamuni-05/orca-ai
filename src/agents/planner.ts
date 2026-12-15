import { getHarborById, INDIAN_HARBORS } from '../data/harbors';
import { detectScriptLanguage } from '../data/languages';
import {
  ArtifactTabId,
  DemoScenarioId,
  Harbor,
  LanguageCode,
  PlannerOutput,
  QueryIntent,
  VisualDirectives,
} from '../data/types';

function resolveHarbor(
  query: string,
  sessionHarborId: string | null,
  scenario: DemoScenarioId,
): { harbor: Harbor; source: PlannerOutput['harborSource'] } {
  const lower = query.toLowerCase();

  for (const h of INDIAN_HARBORS) {
    if (h.aliases.some((alias) => lower.includes(alias.toLowerCase()))) {
      return { harbor: h, source: 'query' };
    }
  }

  // Regional hints
  if (lower.includes('kerala') || lower.includes('arabian')) {
    return { harbor: getHarborById('kochi'), source: 'query' };
  }
  if (lower.includes('bay of bengal') || lower.includes('andhra')) {
    return { harbor: getHarborById('visakhapatnam'), source: 'query' };
  }
  if (lower.includes('gujarat') || lower.includes('saurashtra')) {
    return { harbor: getHarborById('porbandar'), source: 'query' };
  }
  if (lower.includes('odisha') || lower.includes('gahirmatha')) {
    return { harbor: getHarborById('paradip'), source: 'query' };
  }
  if (lower.includes('bengal') || lower.includes('sundarban')) {
    return { harbor: getHarborById('digha'), source: 'query' };
  }
  if (lower.includes('karnataka')) {
    return { harbor: getHarborById('mangalore'), source: 'query' };
  }
  if (lower.includes('maharashtra') || lower.includes('konkan')) {
    return { harbor: getHarborById('mumbai'), source: 'query' };
  }
  if (lower.includes('sri lanka') || lower.includes('palk') || lower.includes('mannar')) {
    return { harbor: getHarborById('rameswaram'), source: 'query' };
  }

  if (sessionHarborId) {
    return { harbor: getHarborById(sessionHarborId), source: 'session-memory' };
  }

  if (scenario === 'cyclone_bob') {
    return { harbor: getHarborById('visakhapatnam'), source: 'scenario-default' };
  }
  if (scenario === 'imbl_palk_bay') {
    return { harbor: getHarborById('rameswaram'), source: 'scenario-default' };
  }
  if (scenario === 'monsoon_cloud') {
    return { harbor: getHarborById('kochi'), source: 'scenario-default' };
  }

  return { harbor: getHarborById('kochi'), source: 'default' };
}

function classifyIntent(
  query: string,
  harborFromQuery: boolean,
): { intent: QueryIntent; isConceptual: boolean; wants3dSea: boolean; wantsWater3d: boolean; wantsSpatialAutoOpen: boolean } {
  const q = query.toLowerCase().trim();

  const operationalSignals =
    /\b(tomorrow|today|now|tonight|morning|forecast|safe to fish|go out|tide|tides|wave|waves|wind|cyclone|lightning|squall|alert|warning|route|a\*|astar|navigate|way|path|imbl|border|mpa|sanctuary|avoid|hazard|geofence|decline|declined|drop|dropped|30 day|30-day|5-year|anomaly|find|show|plot|simulate|3d|near|off|around)\b/i;

  const conceptualStarts =
    /^(how do|how does|how are|what is|what are|explain|why do|define|tell me how|describe how|mechanism of)/i;

  const isCausalDecline =
    /(decline|declined|dropping|dropped|less fish|fewer fish|low catch|productivity|why has fish|anomaly|5-year|30-day|warming|heatwave)/i.test(
      q,
    );

  // Conceptual query detection: educational ocean-science question without operational location/forecast intent
  if (
    !isCausalDecline &&
    !harborFromQuery &&
    conceptualStarts.test(q) &&
    !operationalSignals.test(q)
  ) {
    return {
      intent: 'conceptual',
      isConceptual: true,
      wants3dSea: false,
      wantsWater3d: false,
      wantsSpatialAutoOpen: false,
    };
  }

  // Specific check for classic conceptual prompt: "How do satellites find Potential Fishing Zones?"
  if (
    !isCausalDecline &&
    !harborFromQuery &&
    /(how do satellites|how does satellite|what is a pfz|what is imbl|how does upwelling|how are pfz|what is chlorophyll)/i.test(
      q,
    )
  ) {
    return {
      intent: 'conceptual',
      isConceptual: true,
      wants3dSea: false,
      wantsWater3d: false,
      wantsSpatialAutoOpen: false,
    };
  }

  const wantsRoute = /\b(route|a\*|astar|safest path|navigate|corridor|plot|waypoints|replay)\b/i.test(q);
  const wants3dSea = /\b(3d wave|3d sea|sea-state sim|vessel sim|pitch|roll|3d sim|3d boat)\b/i.test(q);
  const wantsWater3d = /\b(water column|water-column|3d ocean|thermocline|bathymetry|cross-section|fish school)\b/i.test(q);
  const wantsSpatialAutoOpen = wantsRoute || wants3dSea || wantsWater3d || /\b(open map|show map|show on map)\b/i.test(q);

  if (isCausalDecline) {
    return { intent: 'causal_decline', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (wantsRoute) {
    return { intent: 'safe_route', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen: true };
  }
  if (/\b(cyclone|storm|lightning|thunder|squall|depression|alert|warning)\b/i.test(q)) {
    return { intent: 'cyclone_alerts', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (/\b(imbl|border|sri lanka|pakistan|bangladesh|mpa|protected|sanctuary|hazard|geofence|avoid|exclusion)\b/i.test(q)) {
    return { intent: 'hazards_geofence', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (/\b(tomorrow|safe to|go fishing|safe|go\/no-go|departure)\b/i.test(q)) {
    return { intent: 'safety_tomorrow', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (/\b(tide|tides|weather|wave|swell|wind|sea state|sea-state)\b/i.test(q)) {
    return { intent: 'tides_weather', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (/\b(chlorophyll|sst|thermal front|upwelling|bloom)\b/i.test(q)) {
    return { intent: 'chl_sst_high', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }
  if (/\b(pfz|fishing zone|fish zone|best fish|where to fish|catch)\b/i.test(q)) {
    return { intent: 'pfz_advisory', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
  }

  return { intent: 'general_operational', isConceptual: false, wants3dSea, wantsWater3d, wantsSpatialAutoOpen };
}

/**
 * Planner & Language Agent:
 * Resolves Indian harbors with session memory, detects conceptual vs. operational intent,
 * determines language locale, and outputs strict visualDirectives for on-demand generative UI.
 */
export function runPlannerAgent(
  query: string,
  selectedLanguage: LanguageCode,
  sessionHarborId: string | null,
  scenario: DemoScenarioId,
): PlannerOutput {
  const detectedLanguage = detectScriptLanguage(query);
  const effectiveLanguage: LanguageCode =
    selectedLanguage === 'auto' ? detectedLanguage : selectedLanguage;

  const { harbor, source: harborSource } = resolveHarbor(query, sessionHarborId, scenario);
  const { intent, isConceptual, wants3dSea, wantsWater3d, wantsSpatialAutoOpen } = classifyIntent(
    query,
    harborSource === 'query',
  );

  if (isConceptual) {
    return {
      intent: 'conceptual',
      isConceptual: true,
      harbor,
      harborSource,
      detectedLanguage,
      effectiveLanguage,
      domainsToRun: {
        marineSafety: false,
        eoOcean: false,
        geofenceAndRouting: false,
      },
      visualDirectives: {
        needsInlineChart: false,
        chartType: 'none',
        needsArtifact: false,
        autoOpenArtifact: false,
        preferredTab: 'map',
        artifactTitle: '',
        artifactSubtitle: '',
      },
      reasoningNote:
        'Classified as conceptual ocean-science inquiry — bypassing operational telemetry & keeping artifact canvas closed.',
    };
  }

  let needsInlineChart = false;
  let chartType: VisualDirectives['chartType'] = 'none';
  let preferredTab: ArtifactTabId = 'map';
  let artifactTitle = `${harbor.name} Operational Ocean Canvas`;
  let artifactSubtitle = 'MapLibre PFZ & A* Corridor · 3D Sea-State · 3D Water Column';

  if (intent === 'causal_decline') {
    needsInlineChart = true;
    chartType = 'causal_anomaly';
    preferredTab = 'water3d';
    artifactTitle = `${harbor.name} Ecosystem Anomaly & 3D Water Column`;
    artifactSubtitle = '30-Day SST/Chl-a Shift · Thermocline Stratification · PFZ Map';
  } else if (
    intent === 'safety_tomorrow' ||
    intent === 'tides_weather' ||
    intent === 'cyclone_alerts'
  ) {
    needsInlineChart = true;
    chartType = 'sea_state';
    preferredTab = wantsWater3d ? 'water3d' : intent === 'cyclone_alerts' ? 'map' : 'sea3d';
    artifactTitle = `${harbor.name} Sea-State Safety & Vessel Sim`;
    artifactSubtitle = 'Live 24h Wave/Wind Envelope · 3D Scale Vessel · Ocean Map';
  } else if (intent === 'safe_route') {
    needsInlineChart = false;
    chartType = 'none';
    preferredTab = 'map';
    artifactTitle = `${harbor.name} Safe A* Offshore Corridor`;
    artifactSubtitle = '8-Dir A* Route · IMBL & MPA Buffers · Animated Playback';
  } else if (intent === 'chl_sst_high') {
    needsInlineChart = false;
    chartType = 'none';
    preferredTab = wants3dSea ? 'sea3d' : 'water3d';
    artifactTitle = `${harbor.name} SST Fronts & Chlorophyll-a Column`;
    artifactSubtitle = 'EOS-06 OCM-3 PFZ Ranking · 3D Water Column · Ocean Map';
  } else if (intent === 'hazards_geofence') {
    needsInlineChart = scenario === 'cyclone_bob';
    chartType = scenario === 'cyclone_bob' ? 'sea_state' : 'none';
    preferredTab = 'map';
    artifactTitle = `${harbor.name} IMBL & MPA Geofence Map`;
    artifactSubtitle = 'Haversine IMBL Buffers · Protected Sanctuaries · Safe Route';
  } else if (intent === 'pfz_advisory') {
    needsInlineChart = false;
    chartType = 'none';
    preferredTab = wantsWater3d ? 'water3d' : wants3dSea ? 'sea3d' : 'map';
    artifactTitle = `${harbor.name} Potential Fishing Zones & Route`;
    artifactSubtitle = 'Top 3 Ranked PFZs · A* Corridor · 3D Water Column';
  } else {
    needsInlineChart = true;
    chartType = 'sea_state';
    preferredTab = 'map';
  }

  if (wants3dSea) preferredTab = 'sea3d';
  if (wantsWater3d) preferredTab = 'water3d';

  return {
    intent,
    isConceptual: false,
    harbor,
    harborSource,
    detectedLanguage,
    effectiveLanguage,
    domainsToRun: {
      marineSafety: true,
      eoOcean: true,
      geofenceAndRouting: true,
    },
    visualDirectives: {
      needsInlineChart,
      chartType,
      needsArtifact: true,
      autoOpenArtifact: wantsSpatialAutoOpen,
      preferredTab,
      artifactTitle,
      artifactSubtitle,
    },
    reasoningNote: `Resolved harbor ${harbor.name} (${harbor.basin}) via ${harborSource}; intent=${intent}; inlineChart=${chartType}; autoOpen=${wantsSpatialAutoOpen}.`,
  };
}
