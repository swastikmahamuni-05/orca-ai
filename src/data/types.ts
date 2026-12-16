export type ThemeMode = 'light' | 'dark';

export type LanguageCode =
  | 'auto'
  | 'en'
  | 'hi'
  | 'ta'
  | 'ml'
  | 'te'
  | 'mr'
  | 'gu'
  | 'bn'
  | 'or'
  | 'kn';

export type VesselClassId = 'country_craft_8m' | 'motorized_14m' | 'trawler_20m';

export type DemoScenarioId =
  | 'live'
  | 'historical_replay'
  | 'cyclone_bob'
  | 'imbl_palk_bay'
  | 'monsoon_cloud';

export type SafetyVerdict = 'SAFE' | 'CAUTION' | 'UNSAFE';

export type ArtifactTabId =
  | 'osf_graphs'
  | 'map'
  | 'sea3d'
  | 'water3d'
  | 'route_profile'
  | 'sst_anomaly';

export type OsfParameterId = 'waves' | 'wind' | 'currents' | 'sst' | 'tides';

export type WmsOverlayId =
  | 'off'
  | 'incois_pfz'
  | 'incois_chl'
  | 'incois_sst'
  | 'incois_bathymetry'
  | 'incois_landing'
  | 'gibs_sst'
  | 'gibs_chl';

export type QueryIntent =
  | 'conceptual'
  | 'fishery_info'
  | 'safety_tomorrow'
  | 'pfz_advisory'
  | 'tides_weather'
  | 'cyclone_alerts'
  | 'chl_sst_high'
  | 'safe_route'
  | 'causal_decline'
  | 'hazards_geofence'
  | 'general_operational';

export interface Harbor {
  id: string;
  name: string;
  state: string;
  basin: 'Arabian Sea' | 'Bay of Bengal' | 'Palk Bay' | 'Gulf of Mannar';
  lat: number;
  lon: number;
  /** Unit offshore bearing (degrees clockwise from North) pointing toward open shelf */
  offshoreBearingDeg: number;
  /** Baseline seasonal Sea Surface Temperature (°C) */
  baselineSstC: number;
  /** Baseline Chlorophyll-a (mg/m³) */
  baselineChlMgM3: number;
  /** Mean continental shelf depth at 30 km offshore (meters) */
  shelfDepthM: number;
  /** Typical pelagic & demersal species */
  targetSpecies: string[];
  /** Search aliases including local spellings */
  aliases: string[];
  /** Tidal amplitude factor (meters) */
  tidalAmplitudeM: number;
}

export interface VesselClass {
  id: VesselClassId;
  name: string;
  shortName: string;
  lengthM: number;
  beamM: number;
  cruiseSpeedKnots: number;
  fuelLitersPerNm: number;
  maxSafeWaveM: number;
  cautionWaveM: number;
  maxSafeWindKmh: number;
  cautionWindKmh: number;
  maxSafeGustKmh: number;
  maxOffshoreNm: number;
  hullColorHex: number;
  trimColorHex: number;
}

export interface LanguageConfig {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLocale: string;
  welcomeGreeting: string;
  welcomeSubhead: string;
  composerPlaceholder: string;
  glossary: {
    pfz: string;
    imbl: string;
    swell: string;
    squall: string;
    chlorophyll: string;
    safeHarbor: string;
  };
}

export interface HourlyMarinePoint {
  timeIso: string;
  hourLabel: string;
  dayHourLabel: string;
  waveHeightM: number;
  wavePeriodS: number;
  waveDirectionDeg: number;
  swellHeightM: number;
  windSpeedKmh: number;
  windGustKmh: number;
  windDirectionDeg: number;
  currentSpeedMs: number | null;
  currentDirectionDeg: number | null;
  sstC: number | null;
  cloudCoverPct: number | null;
  tideHeightM: number;
  weatherCode: number;
  precipitationProb: number;
  thunderstormRisk: boolean;
  waveSource?: 'incois-ww3' | 'open-meteo' | 'demo-override' | 'historical-archive' | 'unavailable';
}

export interface IncoisOsfTimelinePoint {
  timeUtcIso: string;
  waveHeightM: number | null;
  swellHeightM: number | null;
  swellPeriodS: number | null;
  wavePeriodS: number | null;
  waveDirectionDeg: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  currentSpeedMs: number | null;
  currentDirectionDeg: number | null;
  sstC: number | null;
}

export interface IncoisOsfBundle {
  harborId: string;
  fetchedAtIso: string;
  datasets: {
    ww3Dataset: string | null;
    currentsDataset: string | null;
    sstDataset: string | null;
    windsDataset: string | null;
  };
  gridCoordinates: {
    ww3: [number, number] | null;
    currents: [number, number] | null;
    sst: [number, number] | null;
  };
  coverage: {
    hasWaveForecast: boolean;
    hasCurrentForecast: boolean;
    hasSstForecast: boolean;
  };
  timeline: IncoisOsfTimelinePoint[];
}

export interface CycloneFeature {
  id: string;
  name: string;
  alertLevel: string;
  lat: number;
  lon: number;
  distanceKm: number;
  description: string;
}

export interface MarineForecastResult {
  harborId: string;
  harborName: string;
  source:
    | 'incois-thredds+open-meteo'
    | 'open-meteo-live'
    | 'historical-replay'
    | 'unavailable'
    | 'scenario-override';
  fetchedAtIso: string;
  historicalReplayDate?: string;
  timezone: string;
  current: HourlyMarinePoint;
  hourly24h: HourlyMarinePoint[];
  hourly120h: HourlyMarinePoint[];
  incoisOsf: IncoisOsfBundle | null;
  tideSourceNote: string;
  tomorrowMorningWindow: {
    label: string;
    maxWaveM: number;
    maxWindKmh: number;
    maxGustKmh: number;
    avgPeriodS: number;
    thunderstormHours: number;
  };
  nextHighTide: { time: string; heightM: number };
  nextLowTide: { time: string; heightM: number };
  lightningAlert: boolean;
  cycloneAdvisory: string | null;
  activeCyclones?: CycloneFeature[];
  imdBulletinTitle?: string;
}

export interface SafetyAssessment {
  verdict: SafetyVerdict;
  vesselId: VesselClassId;
  vesselName: string;
  vesselWaveLimitM: number;
  vesselWindLimitKmh: number;
  peakWave24hM: number;
  peakWind24hKmh: number;
  peakGust24hKmh: number;
  limitingFactor: string;
  recommendedWindow: string;
  deterministicRulesTriggered: string[];
  overriddenByHazard: boolean;
}

export interface PFZZone {
  id: string;
  rank: 1 | 2 | 3;
  name: string;
  isOfficialPfzAdvisory?: boolean;
  advisoryStatusNote?: string;
  lat: number;
  lon: number;
  distanceKm: number;
  distanceNm: number;
  bearingDeg: number;
  bearingCompass: string;
  sstC: number | null;
  sstGradientCPer10Km: number | null;
  chlorophyllMgM3: number | null;
  currentSpeedMs?: number | null;
  currentDirDeg?: number | null;
  depthM: number;
  confidencePct: number;
  targetSpecies: string[];
  sensorSource: string;
  cloudCoverPct: number | null;
  hazardOverlap: boolean;
  hazardNote: string | null;
}

export interface CausalAnomalyPoint {
  dayLabel: string;
  dayOffset: number;
  currentSstC: number;
  baselineSstC: number;
  sstAnomalyC: number;
  currentChl: number | null;
  baselineChl: number | null;
  chlAnomalyPct: number | null;
}

export interface EoLiveProvenance {
  mode: 'live-verified' | 'unavailable';
  upstreamSources: string[];
  incoisSstSampleC: number | null;
  incoisChlSampleMgM3: number | null;
  incoisThreddsSstC: number | null;
  incoisThreddsCurrentMs: number | null;
  openMeteoSstC: number | null;
  openMeteoCurrentMs: number | null;
  mosdacOnline: boolean;
  missingOfficialFeeds?: string[];
}

export interface EoOceanResult {
  harborId: string;
  satellitePassIso: string;
  cloudCoverPct: number | null;
  opticalDegraded: boolean;
  officialPfzStatus?: {
    wfsAvailable: boolean;
    wmsOverlayAvailable: boolean;
    reason: string;
  };
  sensorFallbackNote: string | null;
  pfzZones: PFZZone[];
  causalSeries30d: CausalAnomalyPoint[];
  causalSummary: {
    meanSstAnomalyC: number | null;
    meanChlChangePct: number | null;
    chlSeriesAvailable?: boolean;
    chlAvailabilityNote?: string;
    upwellingIndex: 'Suppressed' | 'Normal' | 'Enhanced' | 'Unknown';
    primaryDriver: string;
    ecologicalMechanism: string;
  };
  liveProvenance?: EoLiveProvenance;
}

export interface ImblSegment {
  id: string;
  name: string;
  countryPair: string;
  coordinates: [number, number][]; // [lon, lat]
}

export interface MarineProtectedArea {
  id: string;
  name: string;
  restriction: string;
  seasonNote: string;
  center: [number, number]; // [lon, lat]
  polygon: [number, number][]; // [lon, lat] closed ring
}

export interface GeofenceAlert {
  zoneName: string;
  zoneType: 'IMBL' | 'MPA';
  distanceKm: number;
  severity: 'CLEAR' | 'ADVISORY' | 'CRITICAL';
  message: string;
}

export interface GeofenceResult {
  nearestImblName: string;
  nearestImblDistanceKm: number;
  nearestImblPoint: [number, number];
  nearestMpaName: string;
  nearestMpaDistanceKm: number;
  insideMpa: boolean;
  alerts: GeofenceAlert[];
  driftPoint?: {
    lat: number;
    lon: number;
    label: string;
  };
}

export interface AStarRouteResult {
  originHarborId: string;
  destinationPfzId: string;
  destinationName: string;
  waypoints: [number, number][]; // [lon, lat]
  geojson: {
    type: 'Feature';
    properties: Record<string, string | number | boolean>;
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    };
  };
  distanceKm: number;
  distanceNm: number;
  etaHours: number;
  estimatedFuelLiters: number;
  avoidedZones: string[];
  nodesExplored: number;
  safetyScorePct: number;
  routeBlockedByHazard: boolean;
  isFallbackRoute?: boolean;
  reachedDestination?: boolean;
  fallbackReason?: string | null;
}

export type ForecastHorizonId = '24h' | '72h' | '120h';
export type MapFocusMode = 'general' | 'pfz' | 'chl' | 'sst' | 'borders' | 'route' | 'cyclone' | 'basin';
export type BasinScopeId = 'indian_ocean' | 'arabian_sea' | 'bay_of_bengal';

export interface VisualDirectives {
  needsInlineChart: boolean;
  chartType: 'none' | 'samudra_osf' | 'causal_sst' | 'route_exposure';
  defaultOsfParam: OsfParameterId;
  defaultOsfView?: 'overview' | OsfParameterId;
  defaultHorizon?: ForecastHorizonId;
  needsArtifact: boolean;
  autoOpenArtifact: boolean;
  availableTabs: ArtifactTabId[];
  preferredTab: ArtifactTabId;
  defaultWmsOverlay?: WmsOverlayId;
  mapFocus?: MapFocusMode;
  basinScope?: BasinScopeId;
  showRoute?: boolean;
  artifactTitle: string;
  artifactSubtitle: string;
}

export interface PlannerOutput {
  intent: QueryIntent;
  isConceptual: boolean;
  harbor: Harbor;
  harborSource: 'query' | 'session-memory' | 'scenario-default' | 'default';
  detectedLanguage: LanguageCode;
  effectiveLanguage: LanguageCode;
  domainsToRun: {
    marineSafety: boolean;
    eoOcean: boolean;
    geofenceAndRouting: boolean;
  };
  visualDirectives: VisualDirectives;
  reasoningNote: string;
}

export interface CriticAudit {
  approved: boolean;
  finalVerdict: SafetyVerdict;
  safetyOverrideApplied: boolean;
  overrideReason: string | null;
  cloudFallbackFlagged: boolean;
  imblCriticalFlagged: boolean;
  auditChecks: string[];
}

export interface AgentTraceSubItem {
  label: string;
  status: 'pending' | 'running' | 'done' | 'warning' | 'unavailable';
  detail: string;
}

export interface AgentTraceStep {
  id: string;
  stageIndex?: 1 | 2 | 3 | 4;
  agent: string;
  status: 'pending' | 'running' | 'done' | 'warning';
  detail: string;
  durationMs?: number;
  subItems?: AgentTraceSubItem[];
}

export interface SynthesizerRunMeta {
  language: string;
  languageCode: LanguageCode;
  guardTriggered: boolean;
  fallbackUsed: boolean;
  credentialMissing: boolean;
  guardReasons: string[];
  lockedVerdict: SafetyVerdict | null;
}

export interface ArtifactBundle {
  id: string;
  title: string;
  subtitle: string;
  availableTabs: ArtifactTabId[];
  preferredTab: ArtifactTabId;
  defaultOsfParam: OsfParameterId;
  defaultOsfView?: 'overview' | OsfParameterId;
  defaultHorizon?: ForecastHorizonId;
  defaultWmsOverlay?: WmsOverlayId;
  mapFocus?: MapFocusMode;
  basinScope?: BasinScopeId;
  showRoute?: boolean;
  harbor: Harbor;
  vessel: VesselClass;
  scenario: DemoScenarioId;
  marine: MarineForecastResult;
  safety: SafetyAssessment;
  eo: EoOceanResult;
  geofence: GeofenceResult;
  route: AStarRouteResult;
  critic: CriticAudit;
  createdAtIso: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestampIso: string;
  language: LanguageCode;
  isConceptual?: boolean;
  isStreaming?: boolean;
  error?: string;
  planner?: PlannerOutput;
  safety?: SafetyAssessment;
  marine?: MarineForecastResult;
  eo?: EoOceanResult;
  geofence?: GeofenceResult;
  route?: AStarRouteResult;
  critic?: CriticAudit;
  synthesizerMeta?: SynthesizerRunMeta;
  visualDirectives?: VisualDirectives;
  artifact?: ArtifactBundle;
  trace?: AgentTraceStep[];
}
