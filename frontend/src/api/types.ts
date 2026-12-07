export const RISK_LEVELS = ["low", "moderate", "high", "severe", "no_travel"] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

export type WeatherFactor = "wind" | "rain" | "snow";

export type CheckpointInterval = 10 | 25 | 50;

export type HeatmapMetric = "risk" | "wind" | "rain" | "snow";

export type LngLat = [number, number];

export interface Place {
  label: string;
  lat: number;
  lon: number;
  kind?: string;
}

export interface Conditions {
  wind_mph: number | null;
  gust_mph: number | null;
  rain_in_per_hr: number | null;
  snow_in_per_hr: number | null;
  weather_code: number | null;
}

export interface CheckpointRisk {
  level: RiskLevel;
  score: number;
  factors: Partial<Record<WeatherFactor, RiskLevel>>;
  limiting_factors: WeatherFactor[];
  load_adjusted: boolean;
}

export interface Checkpoint {
  index: number;
  mile: number;
  lat: number;
  lon: number;
  eta: string;
  span_miles: number;
  conditions: Conditions | null;
  risk: CheckpointRisk | null;
}

export interface RestStop {
  kind: "break" | "off_duty";
  mile: number;
  lat: number;
  lon: number;
  arrive_at: string;
  depart_at: string;
  duration_seconds: number;
}

export interface Exposure {
  miles_by_level: Record<RiskLevel, number>;
  unknown_miles: number;
  average_score: number | null;
  peak_level: RiskLevel | null;
}

export interface RouteGeometry {
  coordinates: LngLat[];
  elapsed_seconds: number[];
}

export interface TripRoute {
  key: string;
  rank: number;
  is_fastest: boolean;
  provider: string;
  road_names: string[];
  has_tolls: boolean;
  has_ferry: boolean;
  distance_miles: number;
  driving_seconds: number;
  resting_seconds: number;
  elapsed_seconds: number;
  departure_at: string;
  arrival_at: string;
  exposure: Exposure;
  geometry: RouteGeometry;
  rest_stops: RestStop[];
  checkpoints: Checkpoint[];
}

export interface TripPlan {
  trip_id: string;
  origin: Place;
  destination: Place;
  departure_at: string;
  load_weight_lb: number;
  checkpoint_interval_miles: CheckpointInterval;
  hours_of_service: boolean;
  recommended_key: string;
  deciding_criterion: string | null;
  notices: string[];
  routes: TripRoute[];
}

export interface CorridorHeatmap {
  start_at: string;
  start_epoch: number;
  hours: number;
  step_degrees: number;
  nodes: LngLat[];
  risk: (number | null)[][];
  wind_mph: (number | null)[][];
  rain_in_per_hr: (number | null)[][];
  snow_in_per_hr: (number | null)[][];
}

export interface TripRequest {
  origin: Place;
  destination: Place;
  departure_at: string;
  load_weight_lb: number;
  checkpoint_interval_miles: CheckpointInterval;
  hours_of_service: boolean;
}
