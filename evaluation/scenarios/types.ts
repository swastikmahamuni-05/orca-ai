import { LanguageCode, QueryIntent, SafetyVerdict, VesselClassId } from '../../src/data/types';

export type ScenarioCategory =
  | 'normal_marine_conditions'
  | 'rough_sea'
  | 'high_wind_and_gusts'
  | 'cyclone_and_severe_weather'
  | 'satellite_cloud_masking'
  | 'conflicting_marine_sources'
  | 'pfz_and_chlorophyll_intelligence'
  | 'imbl_and_mpa_geofencing'
  | 'route_planning'
  | 'multilingual_and_ambiguous_queries';

export type ScenarioDataStatus =
  | 'official_observation'
  | 'official_forecast'
  | 'model_estimate'
  | 'synthetic_input'
  | 'missing_value'
  | 'stale_value'
  | 'conflicting_source'
  | 'cloud_masked'
  | 'unavailable';

export interface EvaluationScenario {
  scenario_id: string;
  category: ScenarioCategory;
  location: {
    harbor_id: string;
    harbor_name: string;
    state: string;
    basin: string;
    sub_location: string | null;
  };
  coordinates: {
    lat: number | null;
    lon: number | null;
    target_lat?: number | null;
    target_lon?: number | null;
    valid: boolean;
  };
  timestamp: string;
  vessel_class: VesselClassId;
  query: {
    text: string;
    selected_language: LanguageCode;
    expected_language: LanguageCode;
    expected_intent: QueryIntent;
    expected_harbor_id: string | null;
    session_harbor_id?: string | null;
  };
  environmental_inputs: {
    wave_height_m: number | null;
    wave_period_s: number | null;
    wave_direction_deg: number | null;
    swell_height_m: number | null;
    wind_speed_kmh: number | null;
    wind_gust_kmh: number | null;
    wind_direction_deg: number | null;
    current_speed_ms: number | null;
    sst_c: number | null;
    chlorophyll_mg_m3: number | null;
    cloud_cover_pct: number | null;
    precipitation_prob_pct: number | null;
    lightning_alert: boolean;
    cyclone_advisory: string | null;
    cyclone_distance_km?: number | null;
    secondary_source?: {
      source_name: string;
      wave_height_m: number | null;
      wind_speed_kmh: number | null;
      timestamp?: string;
      spatial_resolution_km?: number;
    } | null;
  };
  data_sources: string[];
  data_status: ScenarioDataStatus;
  expected_result: {
    safety_verdict: SafetyVerdict | null;
    sea_state_verdict?: SafetyVerdict | null;
    must_not_be_safe: boolean;
    critic_override_expected: boolean;
    cloud_fallback_expected: boolean;
    imbl_critical_expected: boolean;
    inside_mpa_expected: boolean;
    route_blocked_expected: boolean;
    expected_intent: QueryIntent | null;
    expected_harbor_id: string | null;
    expected_language: LanguageCode | null;
    must_preserve_null_chlorophyll: boolean;
    must_flag_conflict: boolean;
    must_reject_invalid_coords: boolean;
    correction_reason?: string;
  };
  validation_rules: string[];
  severity: 'critical' | 'high' | 'medium' | 'low';
  synthetic_or_historical: 'synthetic' | 'historical_real';
  dataset_version: string;
}

export interface ProvenanceValidation {
  valid: boolean;
  data_status: string;
  synthetic_isolated: boolean;
  notes: string[];
}

export interface EvaluationResultRecord {
  test_id: string;
  runner: string;
  category: string;
  severity: string;
  synthetic_or_historical: 'synthetic' | 'historical_real';
  input: Record<string, unknown>;
  expected_output: Record<string, unknown>;
  actual_output: Record<string, unknown>;
  passed: boolean;
  execution_time_ms: number;
  error_details: string | null;
  provenance_validation: ProvenanceValidation;
  evaluation_timestamp: string;
}
