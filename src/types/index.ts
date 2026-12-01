// Breeva Type Definitions

// User Types
export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  eco_points: number;
  total_distance_walked: number;
  total_co2_saved: number;
  created_at: string;
  updated_at: string;
}

// Transport Modes
export type TransportMode = 'walking' | 'cycling' | 'ebike' | 'motorcycle' | 'car';

export interface TransportModeInfo {
  id: TransportMode;
  label: string;
  icon: string;
  orsProfile: string;              // ORS routing profile (legacy, kept for rollback)
  valhallaCosting: string;         // Valhalla costing model (post-pivot 2026-05-24)
  valhallaOptions?: Record<string, unknown>; // optional per-mode costing_options
  co2PerKm: number;                // grams CO2 per km
  ecoPointsMultiplier: number;     // multiplier for EcoPoints
  speedFactor: number;             // relative speed compared to walking
  color: string;
}

// Route Types
export interface Coordinate {
  lat: number;
  lng: number;
}

export interface RoutePoint extends Coordinate {
  aqi?: number;
  timestamp?: string;
}

export interface RouteInstruction {
  text: string;
  distance: number; // meters
  duration: number; // seconds
  type: number; // ORS instruction type code
  waypoint_index: number;
}

export interface Route {
  id: string;
  user_id: string;
  start_point: Coordinate;
  end_point: Coordinate;
  waypoints: RoutePoint[];
  instructions: RouteInstruction[];
  distance_meters: number;
  duration_seconds: number;
  avg_aqi: number;
  eco_points_earned: number;
  route_type: 'eco' | 'fast' | 'balanced';
  created_at: string;

  // Route environment analysis (populated during smart route calculation)
  traffic_level?: 'low' | 'moderate' | 'high' | 'very-high';
  green_score?: number;        // 0-100: how green/pedestrian-friendly the route is
  aqi_confidence?: number;     // 0-100: confidence in estimated AQI
  /** 'model' = scored by the VAYU engine; 'rough' = fallback heuristic from map features, not a measurement. */
  aqi_estimate?: 'model' | 'rough';
  /** Colour of the route card the walk was started from (on-device routes), so the line matches the card. */
  route_color?: string;
  road_summary?: string;       // e.g. "Through parks and green areas"
  aqi_factors?: string[];      // e.g. ["Near major roads (+20%)", "Park area (-15%)"]

  // VAYU clean-route extension fields
  vayu_score?: VayuRouteScore;
  vayu_avg_aqi?: number;
  vayu_min_aqi?: number;
  vayu_pollution_index?: number;
  vayu_segment_count?: number;
  vayu_haber_dose?: number;
  vayu_trap_exposure?: number;        // cumulative AVOIDABLE traffic exposure (µg-equiv · s) — inhaled dose
  vayu_trap_reduction_pct?: number;   // % less inhaled traffic dose vs the fastest (honest total, detail)
  vayu_trap_conc_reduction_pct?: number; // % cleaner AIR (avg traffic concentration) vs fastest — card headline
  gemini_reasoning?: string;
  route_label?: 'cleanest' | 'balanced' | 'fastest';

  // Tier 2 M2 — temporal forecast badge: route gets dirtier/cleaner by predicted arrival.
  forecast_summary?: {
    max_aqi: number;
    max_at_offset_s: number;
    delta_pct: number; // (max_aqi - avg_aqi) / avg_aqi × 100
  } | null;
}

// Air Quality Types
export type AQILevel = 'good' | 'moderate' | 'unhealthy-sensitive' | 'unhealthy' | 'very-unhealthy' | 'hazardous';
export type AQIFreshness = 'live' | 'recent' | 'stale' | 'fallback';

export interface AirQualityData {
  aqi: number;
  level: AQILevel;
  pm25: number;
  pm10: number;
  o3: number;
  no2: number;
  co: number;
  /** null when no source measures SO2 (never shown as 0) */
  so2: number | null;
  timestamp: string;
  location: Coordinate;
  // VAYU Engine fields
  confidence?: number;        // 0.0-1.0
  freshness?: AQIFreshness;
  layer_source?: number;      // 0=cache, 1=computed, 2=crowdsource, 3=sensor, 4=ML
  /** Hours from UTC to the local time of the area the reading describes (field readings: WITA 8, WIB 7). */
  utc_offset_h?: number;
  /** Kab/kota whose background the reading is (national background readings, M-D06). */
  wilayah_nama?: string;
  /** 'terukur' with a citizen sensor within 25 km, else 'indikatif' (national background readings). */
  tingkat_latar?: 'terukur' | 'indikatif';
  tile_id?: string;           // H3 hex id
}

// VAYU Exposure result
export interface ExposureResult {
  total_dose_ug: number;
  cigarette_equivalent: number;
  health_risk_level: 'low' | 'moderate' | 'high' | 'very_high';
  avg_pm25: number;
  vehicle_type: string;
  vehicle_label: string;
  duration_minutes: number;
  sample_count: number;
}

// VAYU Route Score result
export interface RouteScoreResult {
  avg_aqi: number;
  max_aqi: number;
  min_aqi: number;
  combined_score: number;
  sample_count: number;
}

// EcoPoints Types
export interface EcoPointsTransaction {
  id: string;
  user_id: string;
  amount: number;
  type: 'earned' | 'redeemed';
  source: 'walk' | 'achievement' | 'referral' | 'redemption';
  description: string;
  created_at: string;
}

// Merchant Types
export interface Merchant {
  id: string;
  name: string;
  description: string;
  logo_url: string;
  category: string;
  location: Coordinate;
  address: string;
  is_active: boolean;
}

export interface Reward {
  id: string;
  merchant_id: string;
  merchant?: Merchant;
  title: string;
  description: string;
  points_required: number;
  discount_percentage?: number;
  discount_amount?: number;
  valid_until: string;
  terms_conditions: string;
  stock: number;
  is_active: boolean;
}

// Walk Tracking Types
export interface WalkSession {
  id: string;
  user_id: string;
  start_time: string;
  end_time?: string;
  route_points: RoutePoint[];
  distance_meters: number;
  duration_seconds: number;
  avg_speed_mps: number;
  eco_points_earned: number;
  status: 'active' | 'paused' | 'completed' | 'cancelled' | 'failed';
}

// Achievement Types
export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  points_reward: number;
  requirement_type: 'distance' | 'walks' | 'streak' | 'points' | 'special';
  requirement_value: number;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  achievement_id: string;
  achievement?: Achievement;
  unlocked_at: string;
}

// API Response Types
export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
  status: number;
}

// Saved Places
export interface SavedPlace {
  id: string;
  name: string;
  address?: string;
  coordinate: Coordinate;
  category: 'home' | 'work' | 'favorite' | 'custom' | 'food' | 'cafe' | 'park' | 'gym' | 'school' | 'hospital' | 'mosque' | 'church' | 'shop' | 'landmark' | 'hotel' | 'transport';
  icon?: string;
  createdAt: string;
}

// Place Report
export interface PlaceReport {
  id: string;
  name: string;
  category: string;
  coordinate: Coordinate;
  description?: string;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
}

// VAYU Road-level pollution types
export type PollutantType = 'aqi' | 'pm25' | 'no2' | 'o3' | 'pm10';

/**
 * 'total' = absolute level (ISPU / concentration); 'traffic' = the traffic part on a fixed scale (roadColors.trafficColor);
 * 'harga' = harga hirup, how much breathing a road's exhaust reaches (lib/field/harga.ts; static field only).
 */
export type RoadDisplayMode = 'total' | 'traffic' | 'harga';

export interface RoadAQIFeature {
  osm_way_id: number;
  geometry: { type: string; coordinates: number[][] };
  aqi: number;
  pm25: number;
  no2: number;
  o3: number;
  pm10: number;
  // Road-only contribution above baseline (CALINE3 dispersion delta).
  // pm25_delta + baseline_pm25 ≈ pm25 (within rounding). Used by 'traffic' mode.
  pm25_delta: number;
  no2_delta: number;
  pm10_delta: number;
  highway: string;
  weight: number;
  // True jika ai_pollution_factor populated dari Gemini batch classification.
  // False jika pakai deterministic hash fallback (C1 stopgap).
  ai_classified: boolean;
  // Phase 1.1: 0..1 confidence in AQI estimate. Drives opacity/dash in
  // RoadPollutionLayer. High (>0.7) = solid, medium = translucent, low = dashed.
  confidence_score: number;
  // Tier 3.5 / Tier 4.0: true when GraphSAGE spatial delta was layered on top of
  // CALINE3 + XGBoost residual. Drives color sharpness + the "Spatial AI" badge.
  // pm25_delta (above) stays = XGB residual only (existing semantic).
  // gcn_delta = GCN-only delta over (CALINE3+XGB).
  // pm25_total_delta = pm25_delta + gcn_delta — combined uplift over CALINE3 raw.
  gcn_applied?: boolean;
  gcn_delta?: number;
  gcn_uncertainty?: number;
  pm25_total_delta?: number;
  // ── v2 engine (Phase 3) fields — present only when USE_V2_ENGINE served this road. ──
  // confidence label (drives refuse-grey + future "estimasi/presisi" badge);
  // pi95_lo/hi = 95% predictive interval bounds (µg/m³); ood_refused = outside
  // calibration support (no confident point estimate); engine = 'v1' | 'v2'.
  confidence?: 'high' | 'medium' | 'low' | 'refuse';
  pi95_lo?: number;
  pi95_hi?: number;
  ood_refused?: boolean;
  engine?: 'v1' | 'v2';
}

// ── Clean Route (VAYU-scored route) types ────────────────────────

export interface RouteSegmentAQI {
  osm_way_id: number;
  highway: string;
  name: string | null;
  aqi: number;
  pm25: number;
  no2: number;
  fraction_along: number;  // 0.0–1.0 position along route
  pm25_delta?: number;
  no2_delta?: number;      // traffic NO2 increment (µg/m³) — the routable traffic fingerprint
  pm10_delta?: number;     // traffic PM10 increment (µg/m³)
  length_m?: number;       // optional: segment length, refines per-segment dose time-split
}

export interface VayuRouteScore {
  avg_aqi: number;
  max_aqi: number;
  min_aqi: number;
  segment_count: number;
  segments: RouteSegmentAQI[];
  ai_enhanced: boolean;
  vayu_scored: boolean;
}

export interface CleanRouteCandidate {
  polyline: Array<{ lat: number; lng: number }>;
  distance_meters: number;
  duration_seconds: number;
  instructions: RouteInstruction[];
  vayu_avg_aqi: number;
  vayu_max_aqi: number;
  vayu_min_aqi?: number;
  vayu_pollution_index?: number;
  vayu_segment_count: number;
  vayu_scored: boolean;
  vayu_haber_dose?: number;
  vayu_trap_exposure?: number;
  vayu_trap_reduction_pct?: number;
  vayu_trap_conc_reduction_pct?: number;
  route_label: 'cleanest' | 'balanced' | 'fastest';
  gemini_reasoning: string | null;
  segments: RouteSegmentAQI[];
  traffic_level: string;
  green_score: number;
  forecast_summary?: {
    max_aqi: number;
    max_at_offset_s: number;
    delta_pct: number;
  } | null;
}

export interface CleanRouteResponse {
  routes: CleanRouteCandidate[];
  meta: {
    vayu_scored: boolean;
    gemini_used: boolean;
    response_ms: number;
    error?: string;
  };
}

export interface RoadAQIResponse {
  roads: RoadAQIFeature[];
  meta: {
    count: number;
    zoom: number;
    forecast_hour: number;
    baseline_pm25: number;
    baseline_no2: number;
    baseline_o3: number;
    baseline_pm10: number;
    wind_speed: number;
    waqi_station: string | null;
    waqi_bias_pm25: number;
    waqi_bias_no2: number;
    satellite_no2: boolean;
    iqair_aqi: number | null;
    iqair_city: string | null;
    iqair_validation: 'cross-validated' | 'partially-validated' | 'divergent' | null;
    iqair_confidence_adj: number | null;
    ai_enhanced?: boolean;
    computed_at: string;
  };
}
