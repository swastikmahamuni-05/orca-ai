import { getHarborById, INDIAN_HARBORS } from '../data/harbors';
import { detectScriptLanguage } from '../data/languages';
import {
  ArtifactTabId,
  DemoScenarioId,
  Harbor,
  LanguageCode,
  OsfParameterId,
  PlannerOutput,
  QueryIntent,
  VisualDirectives,
  WmsOverlayId,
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
  if (lower.includes('maharashtra') || lower.includes('konkan') || lower.includes('kokan')) {
    return { harbor: getHarborById('ratnagiri'), source: 'query' };
  }
  if (lower.includes('sri lanka') || lower.includes('palk') || lower.includes('mannar')) {
    return { harbor: getHarborById('rameswaram'), source: 'query' };
  }

  if (sessionHarborId) {
    return { harbor: getHarborById(sessionHarborId), source: 'session-memory' };
  }

  if (scenario === 'historical_replay') {
    return { harbor: getHarborById('ratnagiri'), source: 'scenario-default' };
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

function detectRequestedOsfParam(q: string): OsfParameterId {
  if (/\b(tide|tides|tidal|high tide|low tide)\b/i.test(q)) return 'tides';
  if (/\b(current|currents|drift|flow)\b/i.test(q)) return 'currents';
  if (/\b(wind|winds|gust|gusts|squall|breeze)\b/i.test(q)) return 'wind';
  if (/\b(sst|sea[- ]surface temp(?:erature)?|water temp(?:erature)?|thermal|warm|oceanographic)\b/i.test(q)) return 'sst';
  return 'waves';
}

function classifyIntent(
  query: string,
  harborFromQuery: boolean,
  harborSource: PlannerOutput['harborSource'],
): {
  intent: QueryIntent;
  isConceptual: boolean;
  wants3dSea: boolean;
  wantsWater3d: boolean;
  wantsRoute: boolean;
  wantsMap: boolean;
  wantsChartsOrForecast: boolean;
  wantsVisualOrSim: boolean;
  requestedParam: OsfParameterId;
} {
  const q = query.toLowerCase().trim();
  const requestedParam = detectRequestedOsfParam(q);

  const isGreetingOrMeta =
    /^(hi|hello|hey|namaste|vanakkam|help|menu|features|capabilities)\b/i.test(q) ||
    (!harborFromQuery &&
      /\b(which harbo[u]?rs?|list.*harbo[u]?rs?|supported harbo[u]?rs?|what ports|which ports|list.*ports|what features|what can you do|how can you help|capabilities|what do you support)\b/i.test(
        q,
      ));

  const operationalSignals =
    /\b(tomorrow|today|now|tonight|morning|forecast|safe to fish|go out|tide|tides|wave|waves|swell|current|currents|wind|cyclone|lightning|squall|alert|warning|route|a\*|astar|navigate|way|path|imbl|border|mpa|sanctuary|avoid|hazard|geofence|decline|declined|drop|dropped|30 day|30-day|5-year|5-day|anomaly|find|show|plot|simulate|3d|near|off|around|samudra|osf|pfzs?)\b|(सुरक्षित|मासेमारी|भरती|ओहोटी|लाटा|हवामान|लहरें|हवा|ज्वार|भाटा|चक्रीवादळ|चक्रवात|मार्ग|मासे|मछलियां|समुद्र|பாதுகாப்ப|மீன்பிடி|புயல்|அலை|എന്താ|സുരക്ഷിത|തിരമാല|വേലിയേറ്റം|తుఫాను|అలలు|మత్స్య|સલામત|માછીમારી|વાવાઝોડા|নিরাপদ|ঘূর্ণিঝড়|ঢেউ|ସୁରକ୍ଷିତ|ମାର୍ଗ|ସୀମା|ಸುರಕ್ಷಿತ|ಅಲೆಗಳು|ಗಾಳಿ)/i;

  const conceptualStarts =
    /^(how do|how does|how are|what is|what are|explain|why do|define|tell me how|describe how|mechanism of|tell me about (ocean|waves|tides|upwelling|monsoon|currents|chlorophyll|plankton|pfz))/i;

  const isCausalDecline =
    /(decline|declined|dropping|dropped|\bdrop\b|less fish|fewer fish|low catch|productivity|why has fish|anomaly|5-year|30-day|warming|heatwave)/i.test(
      q,
    );

  // Never silently fall back to Kochi telemetry when no harbor was mentioned and no session harbor exists (outside demo scenarios),
  // and always handle greetings, harbor/feature list questions, and general marine-science questions without inventing harbor graphs.
  if (
    isGreetingOrMeta ||
    harborSource === 'default' ||
    (!isCausalDecline && !harborFromQuery && conceptualStarts.test(q) && !operationalSignals.test(q)) ||
    (!isCausalDecline &&
      conceptualStarts.test(q) &&
      !/\b(alert|warning|forecast|tomorrow|today|safe|route|a\*|imbl|border|hazard|hazards|potential fishing|pfz|sea[- ]surface temp(?:erature)?|oceanographic|conditions?)\b/i.test(q)) ||
    (!isCausalDecline &&
      !harborFromQuery &&
      /(how do satellites|how does satellite|what is a pfz|what is imbl|how does upwelling|how are pfz|what is chlorophyll)/i.test(
        q,
      ))
  ) {
    return {
      intent: 'conceptual',
      isConceptual: true,
      wants3dSea: false,
      wantsWater3d: false,
      wantsRoute: false,
      wantsMap: false,
      wantsChartsOrForecast: false,
      wantsVisualOrSim: false,
      requestedParam,
    };
  }

  const wantsRoute = /\b(route|a\*|astar|safest path|navigate|corridor|waypoints|replay)\b|(मार्ग|ମାର୍ଗ|रस्ता)/i.test(q);
  const wants3dSea = /\b(3d wave|3d sea|sea-state sim|vessel sim|pitch|roll|3d sim|3d boat|3d simulation)\b/i.test(q);
  const wantsWater3d = /\b(water column|water-column|3d ocean|thermocline|bathymetry|cross-section|fish school)\b/i.test(q);
  const wantsMap = /\b(open map|show map|show on map|map view|pfz map|overlay|wms)\b/i.test(q);
  const wantsChartsOrForecast =
    /\b(graph|graphs|chart|charts|plot|canvas|show|forecast|5-day|5 day|30-day|30 day|trend|anomaly|analyze|analyse|oceanographic|environmental patterns|osf|samudra|simulate|simulation|visualize|time series|hourly|history)\b/i.test(
      q,
    );
  const wantsVisualOrSim =
    wantsRoute || wants3dSea || wantsWater3d || wantsMap || wantsChartsOrForecast;

  if (isCausalDecline) {
    return {
      intent: 'causal_decline',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
    };
  }
  if (wantsRoute) {
    return {
      intent: 'safe_route',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute: true,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim: true,
      requestedParam,
    };
  }
  if (/\b(imbl|border|sri lanka|pakistan|bangladesh|mpa|protected|sanctuary|hazard|geofence|avoid|exclusion)\b|(सीमा|समुद्री सीमा|எல்லை|അതിർത്തി|సరిహద్దు|સરહદ|সীমা|ସୀମା|अभयारण्य|ଗହିରମଥା)/i.test(q)) {
    return {
      intent: 'hazards_geofence',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
    };
  }
  if (/\b(cyclone|storm|lightning|thunder|squall|depression|alert|warning)\b|(चक्रीवादळ|चक्रवात|वादळ|तूफान|புயல்|ചുഴലിക്കാറ്റ്|తుఫాను|વાવાઝોડા|ঘূর্ণিঝড়|ବାତ୍ୟା|ಚಂಡಮಾರುತ)/i.test(q)) {
    return {
      intent: 'cyclone_alerts',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
    };
  }
  if (/\b(tomorrow|safe to|go fishing|safe|go\/no-go|departure)\b|(सुरक्षित|സുരക്ഷിത|பாதுகாப்ப|સલામત|নিরাপদ|ସୁରକ୍ଷିତ|ಸುರಕ್ಷಿತ)/i.test(q)) {
    return {
      intent: 'safety_tomorrow',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
    };
  }
  if (/\b(tide|tides|weather|wave|swell|wind|current|currents|sea state|sea-state|osf|samudra|5-day|forecast)\b|(भरती|ओहोटी|लाटा|ज्वार|भाटा|लहरें|हवा|തിരമാല|വേലിയേറ്റം|అలలు|ঢেউ|ಅಲೆಗಳು|ಗಾಳಿ)/i.test(q)) {
    return {
      intent: 'tides_weather',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
    };
  }
  if (/\b(chlorophyll|sst|sea[- ]surface temp(?:erature)?|water temp|water temperature|sea temp|thermal front|upwelling|bloom|oceanographic|environmental patterns)\b/i.test(q)) {
    return {
      intent: 'chl_sst_high',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
    };
  }
  if (/\b(pfzs?|fishing zones?|fish zones?|best fish|where to fish|potential fishing)\b|(संभाव्य मत्स्य|मत्स्य क्षेत्र|மண்டல|മത്സ്യബന്ധന മേഖല|మత్స్య మండల|મત્સ્ય|মৎস্য|ಮೀನು ವಲಯ)/i.test(q)) {
    return {
      intent: 'pfz_advisory',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
    };
  }
  if (
    /\b(fish|fishes|species|mackerel|sardine|pomfret|tuna|prawn|prawns|seer|bangda|surmai|paplet|tarli|bombil|hilsa|crab|squid|season|catch)\b|(मासे|मछलियां|मछली|மீன்|മത്സ്യം|చేప|માછલી|মাছ|ମାଛ|ಮೀನು)/i.test(
      q,
    )
  ) {
    return {
      intent: 'fishery_info',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
    };
  }

  return {
    intent: 'general_operational',
    isConceptual: false,
    wants3dSea,
    wantsWater3d,
    wantsRoute,
    wantsMap,
    wantsChartsOrForecast,
    wantsVisualOrSim,
    requestedParam,
  };
}

/**
 * Planner & Language Agent:
 * Selects harbor, intent, primary OSF parameter, and decides whether a response genuinely needs charts/maps/simulations.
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
  const {
    intent,
    isConceptual,
    wants3dSea,
    wantsWater3d,
    wantsRoute,
    wantsMap,
    wantsChartsOrForecast,
    wantsVisualOrSim,
    requestedParam,
  } = classifyIntent(query, harborSource === 'query', harborSource);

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
        defaultOsfParam: 'waves',
        needsArtifact: false,
        autoOpenArtifact: false,
        availableTabs: [],
        preferredTab: 'map',
        artifactTitle: '',
        artifactSubtitle: '',
      },
      reasoningNote:
        harborSource === 'default'
          ? 'No harbor specified or general inquiry — answering directly in text without defaulting to Kochi telemetry.'
          : 'Classified as general or conceptual marine inquiry — text-only mode, keeping charts and simulations closed.',
    };
  }

  let needsInlineChart = false;
  let chartType: VisualDirectives['chartType'] = 'none';
  let defaultOsfParam: OsfParameterId = requestedParam;
  let availableTabs: ArtifactTabId[] = ['osf_graphs', 'map'];
  let preferredTab: ArtifactTabId = 'osf_graphs';
  let defaultWmsOverlay: WmsOverlayId = 'incois_pfz';
  let artifactTitle = `${harbor.name} Ocean Forecast`;
  let artifactSubtitle = '5-Day Forecast · Coastal Map';
  let needsArtifact = true;
  let autoOpenArtifact = wantsVisualOrSim;

  if (intent === 'causal_decline') {
    needsInlineChart = true;
    chartType = 'causal_sst';
    defaultOsfParam = 'sst';
    availableTabs = wantsWater3d ? ['sst_anomaly', 'water3d', 'map'] : ['sst_anomaly', 'map'];
    preferredTab = wantsWater3d ? 'water3d' : 'sst_anomaly';
    defaultWmsOverlay = 'incois_sst';
    artifactTitle = `${harbor.name} 30-Day Water Temp Trend`;
    artifactSubtitle = '30-Day Temperature History · Coastal Map';
    autoOpenArtifact = true;
  } else if (intent === 'safety_tomorrow') {
    needsInlineChart = true;
    chartType = 'samudra_osf';
    defaultOsfParam = requestedParam === 'sst' ? 'waves' : requestedParam;
    availableTabs = wants3dSea ? ['sea3d', 'osf_graphs', 'map'] : ['osf_graphs', 'map'];
    preferredTab = wants3dSea ? 'sea3d' : 'osf_graphs';
    defaultWmsOverlay = 'off';
    artifactTitle = `${harbor.name} Departure Safety & Forecast`;
    artifactSubtitle = '5-Day Wave, Wind & Tide Forecast · Map';
  } else if (intent === 'tides_weather') {
    needsInlineChart = true;
    chartType = 'samudra_osf';
    availableTabs = wants3dSea ? ['sea3d', 'osf_graphs', 'map'] : ['osf_graphs', 'map'];
    preferredTab = wants3dSea ? 'sea3d' : 'osf_graphs';
    defaultWmsOverlay = 'off';
    artifactTitle = `${harbor.name} 5-Day Ocean Forecast`;
    artifactSubtitle = 'Waves, Wind, Currents, Water Temp & Tides';
  } else if (intent === 'cyclone_alerts') {
    needsInlineChart = true;
    chartType = 'samudra_osf';
    defaultOsfParam = 'wind';
    availableTabs = ['map', 'osf_graphs'];
    preferredTab = 'map';
    defaultWmsOverlay = 'incois_sst';
    artifactTitle = `${harbor.name} Storm & Wind Watch`;
    artifactSubtitle = 'Active Alerts Map · 5-Day Wind & Wave Forecast';
  } else if (intent === 'safe_route') {
    needsInlineChart = true;
    chartType = 'route_exposure';
    availableTabs = ['map', 'route_profile', 'osf_graphs'];
    preferredTab = 'map';
    defaultWmsOverlay = 'incois_pfz';
    artifactTitle = `${harbor.name} Safe Offshore Route`;
    artifactSubtitle = 'Avoids Hazards & Sea Borders · Leg Exposure';
    autoOpenArtifact = true;
  } else if (intent === 'hazards_geofence') {
    needsInlineChart = scenario === 'cyclone_bob';
    chartType = scenario === 'cyclone_bob' ? 'samudra_osf' : 'none';
    availableTabs = ['map', 'route_profile'];
    preferredTab = 'map';
    defaultWmsOverlay = 'off';
    artifactTitle = `${harbor.name} Sea Border & Protected Zones`;
    artifactSubtitle = 'Border Clearance · Protected Marine Areas';
  } else if (intent === 'chl_sst_high') {
    needsInlineChart = true;
    chartType = 'causal_sst';
    defaultOsfParam = 'sst';
    availableTabs = wantsWater3d
      ? ['sst_anomaly', 'osf_graphs', 'water3d', 'map']
      : ['sst_anomaly', 'osf_graphs', 'map'];
    preferredTab = wantsWater3d ? 'water3d' : wantsChartsOrForecast ? 'sst_anomaly' : 'map';
    defaultWmsOverlay = /\b(chl|chlorophyll|bloom|plankton)\b/i.test(query) ? 'incois_chl' : 'incois_sst';
    artifactTitle = `${harbor.name} Oceanographic Intelligence (SST & Chl-a)`;
    artifactSubtitle = '30-Day NASA Chl-a & SST · 5-Day Forecast · Map';
  } else if (intent === 'pfz_advisory') {
    needsInlineChart = false;
    chartType = 'none';
    defaultOsfParam = 'sst';
    availableTabs = wantsWater3d ? ['map', 'water3d', 'osf_graphs'] : ['map', 'osf_graphs'];
    preferredTab = wantsWater3d ? 'water3d' : wants3dSea ? 'sea3d' : 'map';
    defaultWmsOverlay = 'incois_pfz';
    artifactTitle = `${harbor.name} Fishing Zones & Map`;
    artifactSubtitle = 'Live Map Overlays · Water Conditions';
  } else if (intent === 'fishery_info') {
    needsInlineChart = false;
    chartType = 'none';
    defaultOsfParam = 'sst';
    needsArtifact = wantsVisualOrSim;
    availableTabs = wantsWater3d ? ['water3d', 'map', 'sst_anomaly'] : ['map', 'sst_anomaly'];
    preferredTab = wantsWater3d ? 'water3d' : wants3dSea ? 'sea3d' : wantsChartsOrForecast ? 'sst_anomaly' : 'map';
    defaultWmsOverlay = 'incois_pfz';
    artifactTitle = `${harbor.name} Coastal Fishery & Habitat`;
    artifactSubtitle = 'Fishing Zone Map · 30-Day Water Temp';
  } else {
    needsInlineChart = wantsChartsOrForecast;
    chartType = wantsChartsOrForecast ? 'samudra_osf' : 'none';
    needsArtifact = wantsVisualOrSim;
    availableTabs = ['osf_graphs', 'map'];
    preferredTab = wantsMap ? 'map' : 'osf_graphs';
    defaultWmsOverlay = 'incois_pfz';
  }

  if (wants3dSea && !availableTabs.includes('sea3d')) {
    availableTabs = [...availableTabs, 'sea3d'];
    preferredTab = 'sea3d';
    needsArtifact = true;
    autoOpenArtifact = true;
  } else if (wants3dSea) {
    preferredTab = 'sea3d';
    needsArtifact = true;
    autoOpenArtifact = true;
  }

  if (wantsWater3d && !availableTabs.includes('water3d')) {
    availableTabs = [...availableTabs, 'water3d'];
    preferredTab = 'water3d';
    needsArtifact = true;
    autoOpenArtifact = true;
  } else if (wantsWater3d) {
    preferredTab = 'water3d';
    needsArtifact = true;
    autoOpenArtifact = true;
  }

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
      needsInlineChart: false,
      chartType,
      defaultOsfParam,
      needsArtifact,
      autoOpenArtifact,
      availableTabs,
      preferredTab,
      defaultWmsOverlay,
      showRoute: intent === 'safe_route' || wantsRoute,
      artifactTitle,
      artifactSubtitle,
    },
    reasoningNote: `Resolved ${harbor.name} (${harbor.basin}) via ${harborSource}; intent=${intent}; artifact=${needsArtifact ? 'attached' : 'none'}; autoOpen=${autoOpenArtifact}.`,
  };
}
