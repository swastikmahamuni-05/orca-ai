import { getHarborById, INDIAN_HARBORS } from '../data/harbors';
import { detectScriptLanguage } from '../data/languages';
import {
  ArtifactTabId,
  BasinScopeId,
  DemoScenarioId,
  ForecastHorizonId,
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

  const isBasinMapPhrase =
    /\b(?:indian ocean|arabian sea|bay of bengal)\b.*\b(?:map|maps|chart|view|satellite|overlay|wms|temperature|chlorophyll|plankton|border|borders|depth|bathymetry)\b|\b(?:map|maps|chart|view|satellite)\b.*\b(?:indian ocean|arabian sea|bay of bengal)\b/i.test(
      lower,
    );

  const isBroadBasinQuestion =
    (/\b(indian ocean|how do|how does|how are|what is|what are|what causes|why do|why does|why is|why are|compare|comparison|difference between|vs|versus|explain|tell me about|talk about|can we talk|discuss|dipole|el nino|la nina|monsoon)\b/i.test(
      lower,
    ) ||
      isBasinMapPhrase) &&
    !/\b(tomorrow|today|forecast|5-day|72h|24h|safe to|safety|alert|warning|route|pfz|fishing zone|tides|waves)\b/i.test(
      lower,
    );

  if (!isBroadBasinQuestion && !isBasinMapPhrase && !lower.includes('indian ocean') && (lower.includes('kerala') || lower.includes('arabian sea') || lower.includes('arabian'))) {
    return { harbor: getHarborById('kochi'), source: 'query' };
  }
  if (!isBroadBasinQuestion && !isBasinMapPhrase && !lower.includes('indian ocean') && (lower.includes('bay of bengal') || lower.includes('andhra'))) {
    return { harbor: getHarborById('visakhapatnam'), source: 'query' };
  }
  if (lower.includes('kerala')) {
    return { harbor: getHarborById('kochi'), source: 'query' };
  }
  if (lower.includes('andhra')) {
    return { harbor: getHarborById('visakhapatnam'), source: 'query' };
  }
  if (lower.includes('gujarat') || lower.includes('saurashtra')) {
    return { harbor: getHarborById('porbandar'), source: 'query' };
  }
  if (lower.includes('odisha') || lower.includes('gahirmatha')) {
    return { harbor: getHarborById('paradip'), source: 'query' };
  }
  if (lower.includes('west bengal') || lower.includes('sundarban') || (!lower.includes('bay of bengal') && /\bbengal\b/.test(lower))) {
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

function detectRequestedOsfParam(q: string): {
  param: OsfParameterId;
  view: 'overview' | OsfParameterId;
  horizon: ForecastHorizonId;
} {
  const horizon: ForecastHorizonId = /\b(5-day|5 day|week|120h)\b/i.test(q)
    ? '120h'
    : /\b(3-day|3 day|72h)\b/i.test(q)
      ? '72h'
      : /\b(tomorrow|morning|today|now|tonight|24h|current)\b/i.test(q)
        ? '24h'
        : '120h';

  const broadWeather = /\b(weather|sea[- ]state|sea conditions?|ocean conditions?|safe|safety|departure|overview|summary)\b/i.test(q);
  const asksMultipleParams =
    (/\b(wave|waves|swell)\b/i.test(q) ? 1 : 0) +
    (/\b(wind|winds|gust|gusts)\b/i.test(q) ? 1 : 0) +
    (/\b(tide|tides)\b/i.test(q) ? 1 : 0) +
    (/\b(current|currents)\b/i.test(q) ? 1 : 0) >= 2;

  if (/\b(tide|tides|tidal|high tide|low tide)\b|(भरती|ओहोटी|ज्वार|भाटा|வேലിയേറ്റം|വേലിയേറ്റം|ఆటుపోట్లు)/i.test(q)) {
    return { param: 'tides', view: asksMultipleParams || broadWeather ? 'overview' : 'tides', horizon };
  }
  if (/\b(current|currents|drift|flow)\b/i.test(q)) {
    return { param: 'currents', view: asksMultipleParams || broadWeather ? 'overview' : 'currents', horizon };
  }
  if (/\b(wind|winds|gust|gusts|squall|breeze)\b|(वारा|हवा|காற்று|കാറ്റ്|గాలి|ಗಾಳಿ)/i.test(q)) {
    return { param: 'wind', view: asksMultipleParams || broadWeather ? 'overview' : 'wind', horizon };
  }
  if (/\b(sst|sea[- ]surface temp(?:erature)?|water temp(?:erature)?|sea temp|thermal|warm)\b/i.test(q)) {
    return { param: 'sst', view: 'sst', horizon };
  }
  if (/\b(wave|waves|swell|wave height)\b|(लाटा|लहरें|அலை|തിരമാല|అలలు|ঢেউ|ಅಲೆಗಳು)/i.test(q)) {
    return { param: 'waves', view: asksMultipleParams || broadWeather ? 'overview' : 'waves', horizon };
  }
  return { param: 'waves', view: 'overview', horizon };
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
  wantsExplicitForecast: boolean;
  wantsChartsOrForecast: boolean;
  wantsVisualOrSim: boolean;
  requestedParam: OsfParameterId;
  requestedView: 'overview' | OsfParameterId;
  requestedHorizon: ForecastHorizonId;
} {
  const q = query.toLowerCase().trim();
  const { param: requestedParam, view: requestedView, horizon: requestedHorizon } =
    detectRequestedOsfParam(q);

  const isGreetingOrMeta =
    /^(hi|hello|hey|namaste|vanakkam|help|menu|features|capabilities)\b/i.test(q) ||
    (!harborFromQuery &&
      /\b(which harbo[u]?rs?|list.*harbo[u]?rs?|supported harbo[u]?rs?|what ports|which ports|list.*ports|what features|what can you do|how can you help|capabilities|what do you support|what vessels are supported)\b/i.test(
        q,
      ));

  const operationalSignals =
    /\b(tomorrow|today|now|tonight|morning|forecast|safe to fish|go out|tide|tides|wave|waves|swell|current|currents|wind|cyclone|lightning|squall|alert|warning|route|a\*|astar|navigate|way|path|imbl|border|mpa|sanctuary|avoid|hazard|geofence|decline|declined|drop|dropped|30 day|30-day|5-year|5-day|anomaly|find|plot|simulate|3d|near|off|around|samudra|osf|pfzs?|fishing zones?|water temp|chlorophyll|plankton)\b|(सुरक्षित|मासेमारी|भरती|ओहोटी|लाटा|हवामान|लहरें|हवा|ज्वार|भाटा|चक्रीवादळ|चक्रवात|मार्ग|मासे|मछलियां|समुद्र|பாதுகாப்ப|மீன்பிடி|புயல்|அலை|എന്താ|സുരക്ഷിത|തിരമാല|വേലിയേറ്റം|తుఫాను|అలలు|మత్స్య|સલામત|માછીમારી|વાવાઝોડા|নিরাপদ|ঘূর্ণিঝড়|ঢেউ|ସୁରକ୍ଷିତ|ମାର୍ଗ|ସୀମା|ಸುರಕ್ಷಿತ|ಅಲೆಗಳು|ಗಾಳಿ)/i;

  const conceptualStarts =
    /^(how do|how does|how are|what is|what are|what does|explain|why do|define|tell me how|describe how|mechanism of|tell me about (ocean|waves|tides|upwelling|monsoon|currents|chlorophyll|plankton|pfz))/i;

  const politeConceptQuestion =
    /\b(can you explain|could you explain|what does .* mean|meaning of)\b/i.test(q) &&
    !harborFromQuery &&
    !/\b(tomorrow|today|now|tonight|forecast|safe|alert|warning|route|near|off|around)\b/i.test(q);

  const isBasinOrScienceTopic =
    /\b(indian ocean|arabian sea|bay of bengal|southern ocean|pacific|atlantic|indian ocean dipole|\biod\b|el nino|la nina|climate change|global warming|ocean warming|acidification|coral|mangrove|ecosystem|biodiversity|food web|phytoplankton|zooplankton|gyre|salinity|monsoon current|somali current|blue economy|sustainable|overfishing|bycatch|marine intelligence|oceanography|marine biology|deep sea|continental shelf|pelagic|demersal|upwelling|thermocline)\b/i.test(
      q,
    );

  const isConversationalQuestion =
    /\b(tell me about|let'?s talk|talk about|can we talk|discuss|what do you think|what do|compare|difference between|how does|how do|what is|what are|what causes|what else|why does|why do|why is|why are|explain|elaborate|tell me more|more details|overview of|history of|importance of|how can|what happens when)\b/i.test(
      q,
    );

  const explicitLocalFollowup =
    /\b(tomorrow|today|tonight|morning|forecast|5-day|5 day|72h|24h|30-day|30 day|last 30|route|a\*|astar|navigate|waypoints|imbl|sea border|border distance|mpa|sanctuary|pfzs?|fishing zones?|plot|3d|simulate|\bhere\b|\bthere\b|this harbor|this port|cyclone alert|cyclone warning|any cyclone|warnings?|safety|safe to (?:fish|depart|sail|go out)|go\/no-go|departure)\b|(भरती|ओहोटी|लाटा|सुरक्षित|चक्रीवादळ|चक्रवात|पादुकाप्प|சுരക്ഷിത|സുരക്ഷിത|തിരമാല|വേലിയേറ്റം|అలలు|ঢেউ|ସୁରକ୍ଷିତ|ମାର୍ଗ|ସୀମା|ಸುರಕ್ಷಿತ|ಅಲೆಗಳು)/i.test(
      q,
    );

  const isCausalDecline =
    /(decline|declined|dropping|dropped|\bdrop\b|less fish|fewer fish|low catch|productivity|why has fish|anomaly|5-year|30-day|warming|heatwave)/i.test(
      q,
    ) && !(/\b(indian ocean|global|world|pacific|el nino|climate change)\b/i.test(q) && !harborFromQuery);

  const hasMarineOrCoastalContext =
    harborFromQuery ||
    /[\u0900-\u0DFF]/.test(q) ||
    /\b(sea|ocean|coast|coastal|harbo[u]?r|port|boat|vessel|ship|trawler|canoe|dinghy|ferry|yacht|maritime|marine|sail|sailing|voyage|voyager|fish|fishing|fisher|catch|mackerel|sardine|pomfret|tuna|prawn|seer|bangda|surmai|paplet|tarli|bombil|hilsa|crab|squid|pfzs?|wave|waves|swell|wind|gust|squall|tide|tides|tidal|current|currents|cyclone|storm|lightning|thunder|depression|weather|forecast|monsoon|sst|chlorophyll|plankton|upwelling|thermocline|bathymetry|depth|salinity|imbl|border|mpa|sanctuary|geofence|route|a\*|astar|navigate|navigation|waypoint|patrol|coast guard|officer|authority|depart|departure|safe to|safety|alert|warning|hazard|anomaly|30-day|5-day|72h|24h|3d|samudra|osf|incois|nasa|gibs|satellite|arabian|bengal|palk|mannar|kerala|konkan|maharashtra|gujarat|odisha|sundarban|andhra|karnataka|tamil|goa|lakshadweep|andaman|nicobar|india)\b/i.test(
      q,
    );

  const explicitBasinMapRequest =
    !harborFromQuery &&
    /\b(indian ocean|arabian sea|bay of bengal)\b/i.test(q) &&
    /\b(map|maps|satellite|overlay|wms|plot|chart|view)\b/i.test(q) &&
    !/\b(tomorrow|today|tonight|this harbor|this port)\b/i.test(q);

  // Route general marine science, Indian Ocean discussions, basin map requests, out-of-scope prompts, and natural multi-turn questions
  // directly to Conversational Intelligence instead of forcing a harbor forecast.
  if (
    isGreetingOrMeta ||
    harborSource === 'default' ||
    !hasMarineOrCoastalContext ||
    explicitBasinMapRequest ||
    politeConceptQuestion ||
    (!isCausalDecline &&
      !harborFromQuery &&
      (isBasinOrScienceTopic || isConversationalQuestion) &&
      !explicitLocalFollowup) ||
    (!isCausalDecline && !harborFromQuery && conceptualStarts.test(q) && !operationalSignals.test(q)) ||
    (!isCausalDecline &&
      conceptualStarts.test(q) &&
      !/\b(alert|warning|forecast|tomorrow|today|now|safe|route|a\*|imbl|border|hazard|hazards|potential fishing|pfz|sea[- ]surface temp(?:erature)?|water temp(?:erature)?|oceanographic|conditions?|near|off|around)\b/i.test(q)) ||
    (!isCausalDecline &&
      !harborFromQuery &&
      /(how do satellites|how does satellite|what is a pfz|what is imbl|how does upwelling|how are pfz|what is chlorophyll|what is a marine protected area|what is swell period)/i.test(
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
      wantsExplicitForecast: false,
      wantsChartsOrForecast: false,
      wantsVisualOrSim: false,
      requestedParam,
      requestedView,
      requestedHorizon,
    };
  }

  const wantsRoute = /\b(route|a\*|astar|safest path|safe path|boat path|navigate|corridor|waypoints|replay)\b|(मार्ग|ମାର୍ଗ|रस्ता)/i.test(q);
  const wants3dSea = /\b(3d wave|3d sea|sea-state sim|vessel sim|pitch|roll|3d sim|3d boat|3d simulation)\b/i.test(q);
  const wantsWater3d = /\b(water column|water-column|3d ocean|3d depth|thermocline|bathymetry|cross-section|fish school)\b/i.test(q);
  const wantsMap = /\b(open map|show (?:me )?(?:the )?map|on (?:the )?map|map view|pfz map|plankton map|water temp(?:erature)? map|border map|coastal map|satellite map|overlay|wms|where are)\b/i.test(q);
  const wantsExplicitForecast =
    /\b(graph|graphs|chart|charts|plot|forecast|5-day|5 day|72h|24h|30-day|30 day|trend|anomaly|analyze|analyse|oceanographic|environmental patterns|osf|samudra|time series|hourly|history)\b/i.test(
      q,
    );
  const wantsWeatherParam =
    /\b(tomorrow|today|wave|waves|swell|wind|gusts|tide|tides|current|currents|weather|sea conditions?|ocean conditions?|safe to|depart)\b/i.test(q);
  const wantsChartsOrForecast = wantsExplicitForecast || wantsWeatherParam;
  const wantsVisualOrSim =
    wantsRoute || wants3dSea || wantsWater3d || wantsMap || wantsExplicitForecast || wantsWeatherParam;

  if (isCausalDecline) {
    return {
      intent: 'causal_decline',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
      requestedView,
      requestedHorizon,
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
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim: true,
      requestedParam,
      requestedView,
      requestedHorizon,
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
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
      requestedView,
      requestedHorizon,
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
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
      requestedView,
      requestedHorizon,
    };
  }
  if (/\b(tomorrow|safe to|go fishing|safe|go\/no-go|departure|depart)\b|(सुरक्षित|സുരക്ഷിത|பாதுகாப்ப|સલામત|নিরাপদ|ସୁରକ୍ଷିତ|ಸುರಕ್ಷಿತ)/i.test(q)) {
    return {
      intent: 'safety_tomorrow',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
      requestedView,
      requestedHorizon,
    };
  }
  if (/\b(tide|tides|weather|wave|waves|swell|wind|current|currents|sea state|sea-state|osf|samudra|5-day|forecast)\b|(भरती|ओहोटी|लाटा|ज्वार|भाटा|लहरें|हवा|തിരമാല|വേലിയേറ്റം|అలలు|ঢেউ|ಅಲೆಗಳು|ಗಾಳಿ)/i.test(q)) {
    return {
      intent: 'tides_weather',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam,
      requestedView,
      requestedHorizon,
    };
  }
  if (/\b(chlorophyll|plankton|sst|sea[- ]surface temp(?:erature)?|water temp|water temperature|sea temp|thermal front|upwelling|bloom|oceanographic|environmental patterns|ocean conditions)\b/i.test(q)) {
    return {
      intent: 'chl_sst_high',
      isConceptual: false,
      wants3dSea,
      wantsWater3d,
      wantsRoute,
      wantsMap,
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
      requestedView: 'sst',
      requestedHorizon,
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
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
      requestedView: 'sst',
      requestedHorizon,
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
      wantsExplicitForecast,
      wantsChartsOrForecast,
      wantsVisualOrSim,
      requestedParam: 'sst',
      requestedView: 'sst',
      requestedHorizon,
    };
  }

  return {
    intent: 'general_operational',
    isConceptual: false,
    wants3dSea,
    wantsWater3d,
    wantsRoute,
    wantsMap,
    wantsExplicitForecast,
    wantsChartsOrForecast,
    wantsVisualOrSim,
    requestedParam,
    requestedView,
    requestedHorizon,
  };
}

/**
 * Planner & Language Agent:
 * Evaluates question scope to pick the exact harbor, intent, parameter, horizon, map layer, and tabs needed.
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
    wantsExplicitForecast,
    wantsChartsOrForecast,
    wantsVisualOrSim,
    requestedParam,
    requestedView,
    requestedHorizon,
  } = classifyIntent(query, harborSource === 'query', harborSource);

  if (isConceptual) {
    const qLower = query.toLowerCase();
    const basinScope: BasinScopeId | undefined = /\bindian ocean\b/i.test(qLower)
      ? 'indian_ocean'
      : /\barabian sea\b/i.test(qLower)
        ? 'arabian_sea'
        : /\bbay of bengal\b/i.test(qLower)
          ? 'bay_of_bengal'
          : undefined;
    const wantsBasinMap =
      harborSource !== 'query' &&
      Boolean(basinScope) &&
      /\b(map|maps|satellite|overlay|wms|on map|plot|chart|view)\b/i.test(qLower);

    if (wantsBasinMap && basinScope) {
      const basinLabel =
        basinScope === 'indian_ocean'
          ? 'Indian Ocean'
          : basinScope === 'arabian_sea'
            ? 'Arabian Sea'
            : 'Bay of Bengal';
      const wantsNasa = /\b(nasa|gibs|viirs|mur)\b/i.test(qLower);
      const wantsChl = /\b(chl|chlorophyll|plankton|bloom|green|pfz|fishing)\b/i.test(qLower);
      const wantsDepthOrBorders = /\b(bathymetry|depth|border|borders|imbl|mpa|sanctuary)\b/i.test(qLower);
      const overlay: WmsOverlayId = wantsChl
        ? wantsNasa
          ? 'gibs_chl'
          : 'incois_chl'
        : wantsDepthOrBorders
          ? 'incois_bathymetry'
          : wantsNasa
            ? 'gibs_sst'
            : 'incois_sst';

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
          defaultOsfParam: 'sst',
          defaultOsfView: 'sst',
          defaultHorizon: '120h',
          needsArtifact: true,
          autoOpenArtifact: true,
          availableTabs: ['map'],
          preferredTab: 'map',
          defaultWmsOverlay: overlay,
          mapFocus: 'basin',
          basinScope,
          showRoute: false,
          artifactTitle: `${basinLabel} Map`,
          artifactSubtitle: wantsNasa
            ? 'NASA Satellite Layer · Harbors & Sea Borders'
            : wantsChl
              ? 'INCOIS SAMUDRA · Plankton, Fishing Zones & Ports'
              : wantsDepthOrBorders
                ? 'INCOIS SAMUDRA · Sea Depth, Borders & Harbors'
                : 'INCOIS SAMUDRA · Water Temp, Fishing Zones & Ports',
        },
        reasoningNote: `Requested ${basinLabel} map — opening INCOIS SAMUDRA regional map with harbors, fishing zones, and sea borders.`,
      };
    }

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
        defaultOsfView: 'overview',
        defaultHorizon: '120h',
        needsArtifact: false,
        autoOpenArtifact: false,
        availableTabs: [],
        preferredTab: 'map',
        mapFocus: 'general',
        artifactTitle: '',
        artifactSubtitle: '',
      },
      reasoningNote:
        harborSource === 'default'
          ? 'No harbor specified or general inquiry — answering directly in text without inventing harbor charts or maps.'
          : 'Classified as general marine question — text-only answer, keeping charts and maps closed.',
    };
  }

  const isChlQuery = /\b(chl|chlorophyll|bloom|plankton|green)\b/i.test(query);
  const isTrendOrAnalyze = /\b(30-day|30 day|trend|anomaly|patterns?|analyze|analyse|history|compare)\b/i.test(query);

  let chartType: VisualDirectives['chartType'] = 'none';
  let defaultOsfParam: OsfParameterId = requestedParam;
  let defaultOsfView: 'overview' | OsfParameterId = requestedView;
  let defaultHorizon = requestedHorizon;
  let availableTabs: ArtifactTabId[] = ['osf_graphs'];
  let preferredTab: ArtifactTabId = 'osf_graphs';
  let defaultWmsOverlay: WmsOverlayId = 'incois_sst';
  let mapFocus: VisualDirectives['mapFocus'] = 'general';
  let artifactTitle = `${harbor.name} Sea Forecast`;
  let artifactSubtitle = 'Waves, Wind & Tides';
  let needsArtifact = true;
  let autoOpenArtifact = wantsMap || wantsRoute || wants3dSea || wantsWater3d || wantsExplicitForecast;

  if (intent === 'causal_decline') {
    chartType = 'causal_sst';
    defaultOsfParam = 'sst';
    defaultOsfView = 'sst';
    availableTabs = wantsWater3d
      ? ['sst_anomaly', 'water3d', 'map']
      : wantsMap
        ? ['sst_anomaly', 'map']
        : ['sst_anomaly'];
    preferredTab = wantsWater3d ? 'water3d' : wantsMap ? 'map' : 'sst_anomaly';
    defaultWmsOverlay = isChlQuery ? 'incois_chl' : 'incois_sst';
    mapFocus = isChlQuery ? 'chl' : 'sst';
    artifactTitle = `${harbor.name} 30-Day Sea Trend`;
    artifactSubtitle = 'Water Temp & Satellite Plankton History';
    autoOpenArtifact = true;
  } else if (intent === 'safety_tomorrow') {
    chartType = 'samudra_osf';
    defaultOsfParam = requestedParam === 'sst' ? 'waves' : requestedParam;
    defaultOsfView = requestedView === 'sst' ? 'overview' : requestedView;
    defaultHorizon = /\b(5-day|5 day|week)\b/i.test(query) ? '120h' : '24h';
    availableTabs = wants3dSea ? ['sea3d', 'osf_graphs', 'map'] : ['osf_graphs', 'map'];
    preferredTab = wants3dSea ? 'sea3d' : wantsMap ? 'map' : 'osf_graphs';
    defaultWmsOverlay = 'incois_bathymetry';
    mapFocus = 'general';
    artifactTitle = `${harbor.name} Boat Departure Safety`;
    artifactSubtitle = 'Waves, Wind, Tides & Coastal Conditions';
  } else if (intent === 'tides_weather') {
    chartType = 'samudra_osf';
    availableTabs = wants3dSea
      ? ['sea3d', 'osf_graphs']
      : wantsMap
        ? ['osf_graphs', 'map']
        : ['osf_graphs'];
    preferredTab = wants3dSea ? 'sea3d' : wantsMap ? 'map' : 'osf_graphs';
    defaultWmsOverlay = requestedParam === 'sst' ? 'incois_sst' : 'incois_bathymetry';
    mapFocus = requestedParam === 'sst' ? 'sst' : 'general';
    artifactTitle =
      defaultOsfView === 'tides'
        ? `${harbor.name} Tide Schedule`
        : defaultOsfView === 'wind'
          ? `${harbor.name} Wind & Gust Forecast`
          : defaultOsfView === 'waves'
            ? `${harbor.name} Wave & Swell Forecast`
            : defaultOsfView === 'currents'
              ? `${harbor.name} Sea Currents Forecast`
              : `${harbor.name} Ocean Forecast`;
    artifactSubtitle = 'Interactive Time-Series Forecast';
  } else if (intent === 'cyclone_alerts') {
    chartType = 'samudra_osf';
    defaultOsfParam = 'wind';
    defaultOsfView = 'wind';
    defaultHorizon = '72h';
    availableTabs = ['map', 'osf_graphs'];
    preferredTab = wantsExplicitForecast && !wantsMap ? 'osf_graphs' : 'map';
    defaultWmsOverlay = 'incois_bathymetry';
    mapFocus = 'cyclone';
    artifactTitle = `${harbor.name} Storm & Wind Watch`;
    artifactSubtitle = 'Storm Map · Wind & Gust Forecast';
  } else if (intent === 'safe_route') {
    chartType = 'route_exposure';
    availableTabs = wantsExplicitForecast ? ['map', 'route_profile', 'osf_graphs'] : ['map', 'route_profile'];
    preferredTab = 'map';
    defaultWmsOverlay = 'incois_bathymetry';
    mapFocus = 'route';
    artifactTitle = `${harbor.name} Safe Boat Route`;
    artifactSubtitle = 'Offshore Path · Border & Sanctuary Clearance';
    autoOpenArtifact = true;
  } else if (intent === 'hazards_geofence') {
    chartType = scenario === 'cyclone_bob' ? 'samudra_osf' : 'none';
    availableTabs = wantsExplicitForecast ? ['map', 'route_profile', 'osf_graphs'] : ['map', 'route_profile'];
    preferredTab = 'map';
    defaultWmsOverlay = 'incois_bathymetry';
    mapFocus = 'borders';
    artifactTitle = `${harbor.name} Sea Border & Protected Zones`;
    artifactSubtitle = 'Border Clearance · Protected Marine Sanctuaries';
  } else if (intent === 'chl_sst_high') {
    defaultOsfParam = 'sst';
    defaultOsfView = 'sst';
    defaultWmsOverlay = isChlQuery ? 'incois_chl' : 'incois_sst';
    mapFocus = isChlQuery ? 'chl' : 'sst';

    if (wantsMap && !isTrendOrAnalyze && !wantsExplicitForecast) {
      chartType = 'none';
      availableTabs = wantsWater3d ? ['map', 'water3d'] : ['map'];
      preferredTab = wantsWater3d ? 'water3d' : 'map';
    } else if (isTrendOrAnalyze || isChlQuery) {
      chartType = 'causal_sst';
      availableTabs = wantsWater3d
        ? ['sst_anomaly', 'water3d', 'map']
        : ['sst_anomaly', 'map'];
      preferredTab = wantsWater3d ? 'water3d' : wantsMap ? 'map' : 'sst_anomaly';
    } else {
      // Broad ocean conditions or current water temp query
      chartType = 'samudra_osf';
      defaultOsfView = /\b(ocean conditions|sea conditions)\b/i.test(query) ? 'overview' : 'sst';
      availableTabs = wantsWater3d ? ['osf_graphs', 'water3d', 'map'] : ['osf_graphs', 'map'];
      preferredTab = wantsWater3d ? 'water3d' : wantsMap ? 'map' : 'osf_graphs';
    }
    artifactTitle = isChlQuery ? `${harbor.name} Satellite Plankton View` : `${harbor.name} Water Temperature`;
    artifactSubtitle = 'Satellite Layers · 30-Day History';
  } else if (intent === 'pfz_advisory') {
    chartType = 'none';
    defaultOsfParam = 'sst';
    defaultOsfView = 'sst';
    availableTabs = wantsWater3d
      ? ['map', 'water3d']
      : wantsExplicitForecast
        ? ['map', 'sst_anomaly']
        : ['map'];
    preferredTab = wantsWater3d ? 'water3d' : 'map';
    defaultWmsOverlay = 'incois_pfz';
    mapFocus = 'pfz';
    artifactTitle = `${harbor.name} Fishing Zones Map`;
    artifactSubtitle = 'Fishing Zone Lines · Satellite Plankton';
  } else if (intent === 'fishery_info') {
    chartType = 'none';
    defaultOsfParam = 'sst';
    defaultOsfView = 'sst';
    needsArtifact = wantsVisualOrSim || wantsWater3d || wants3dSea;
    availableTabs = wantsWater3d ? ['water3d', 'map'] : wantsExplicitForecast ? ['sst_anomaly', 'map'] : ['map'];
    preferredTab = wantsWater3d ? 'water3d' : wants3dSea ? 'sea3d' : wantsExplicitForecast ? 'sst_anomaly' : 'map';
    defaultWmsOverlay = 'incois_pfz';
    mapFocus = 'pfz';
    artifactTitle = `${harbor.name} Coastal Fish Habitat`;
    artifactSubtitle = 'Coastal Map · Water Conditions';
  } else {
    chartType = wantsExplicitForecast ? 'samudra_osf' : 'none';
    needsArtifact = wantsVisualOrSim;
    availableTabs = wantsMap && !wantsExplicitForecast ? ['map'] : wantsExplicitForecast && !wantsMap ? ['osf_graphs'] : ['osf_graphs', 'map'];
    preferredTab = wantsMap ? 'map' : 'osf_graphs';
    defaultWmsOverlay = isChlQuery ? 'incois_chl' : 'incois_sst';
    mapFocus = isChlQuery ? 'chl' : 'general';
  }

  if (wants3dSea) {
    if (!availableTabs.includes('sea3d')) {
      availableTabs = ['sea3d', ...availableTabs.filter((t) => t === 'osf_graphs')];
    }
    preferredTab = 'sea3d';
    needsArtifact = true;
    autoOpenArtifact = true;
  }

  if (wantsWater3d) {
    if (!availableTabs.includes('water3d')) {
      availableTabs = ['water3d', ...availableTabs.filter((t) => t === 'map' || t === 'sst_anomaly')];
    }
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
      defaultOsfView,
      defaultHorizon,
      needsArtifact,
      autoOpenArtifact,
      availableTabs,
      preferredTab,
      defaultWmsOverlay,
      mapFocus,
      showRoute: intent === 'safe_route' || wantsRoute,
      artifactTitle,
      artifactSubtitle,
    },
    reasoningNote: `Resolved ${harbor.name} (${harbor.basin}) via ${harborSource}; intent=${intent}; tabs=[${availableTabs.join(',')}]; overlay=${defaultWmsOverlay}; param=${defaultOsfView}/${defaultHorizon}.`,
  };
}
