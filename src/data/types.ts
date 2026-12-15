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
  | 'cyclone_bob'
  | 'imbl_palk_bay'
  | 'monsoon_cloud';

export type SafetyVerdict = 'SAFE' | 'CAUTION' | 'UNSAFE';

export type ArtifactTabId = 'map' | 'sea3d' | 'water3d';

export type QueryIntent =
  | 'conceptual'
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
  waveHeightM: number;
  wavePeriodS: number;
  waveDirectionDeg: number;
  swellHeightM: number;
  windSpeedKmh: number;
  windGustKmh: number;
  windDirectionDeg: number;
  tideHeightM: number;
  weatherCode: number;
  precipitationProb: number;
  thunderstormRisk: boolean;
}

export interface MarineForecastResult {
  harborId: string;
  harborName: string;
  source: 'open-meteo-live' | 'climatology-fallback' | 'scenario-override';
  fetchedAtIso: string;
  timezone: string;
  current: HourlyMarinePoint;
  hourly24h: HourlyMarinePoint[];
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
  lat: number;
  lon: number;
  distanceKm: number;
  distanceNm: number;
  bearingDeg: number;
  bearingCompass: string;
  sstC: number;
  sstGradientCPer10Km: number;
  chlorophyllMgM3: number;
  depthM: number;
  confidencePct: number;
  targetSpecies: string[];
  sensorSource: string;
  cloudCoverPct: number;
  hazardOverlap: boolean;
  hazardNote: string | null;
}

export interface CausalAnomalyPoint {
  dayLabel: string;
  dayOffset: number;
  currentSstC: number;
  baselineSstC: number;
  sstAnomalyC: number;
  currentChl: number;
  baselineChl: number;
  chlAnomalyPct: number;
}

export interface EoOceanResult {
  harborId: string;
  satellitePassIso: string;
  cloudCoverPct: number;
  opticalDegraded: boolean;
  sensorFallbackNote: string | null;
  pfzZones: PFZZone[];
  causalSeries30d: CausalAnomalyPoint[];
  causalSummary: {
    meanSstAnomalyC: number;
    meanChlChangePct: number;
    upwellingIndex: 'Suppressed' | 'Normal' | 'Enhanced';
    primaryDriver: string;
    ecologicalMechanism: string;
  };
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
    properties: Record<string, string | number>;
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
}

export interface VisualDirectives {
  needsInlineChart: boolean;
  chartType: 'none' | 'sea_state' | 'causal_anomaly';
  needsArtifact: boolean;
  autoOpenArtifact: boolean;
  preferredTab: ArtifactTabId;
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

export interface AgentTraceStep {
  id: string;
  agent: string;
  status: 'pending' | 'running' | 'done' | 'warning';
  detail: string;
  durationMs?: number;
}

export interface ArtifactBundle {
  id: string;
  title: string;
  subtitle: string;
  preferredTab: ArtifactTabId;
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
  visualDirectives?: VisualDirectives;
  artifact?: ArtifactBundle;
  trace?: AgentTraceStep[];
}
