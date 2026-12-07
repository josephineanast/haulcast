import type { RiskLevel, WeatherFactor } from "../api/types";

export const RISK_COLORS: Record<RiskLevel | "unknown", string> = {
  low: "#34C759",
  moderate: "#FFCC00",
  high: "#FF9500",
  severe: "#FF3B30",
  no_travel: "#AF52DE",
  unknown: "#8E8E93",
};

export const RISK_LABELS: Record<RiskLevel | "unknown", string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No Travel",
  unknown: "No forecast",
};

export const FACTOR_LABELS: Record<WeatherFactor, string> = {
  wind: "Wind",
  rain: "Rain",
  snow: "Snow",
};

export function riskColor(level: RiskLevel | null | undefined): string {
  return RISK_COLORS[level ?? "unknown"];
}

export function riskLabel(level: RiskLevel | null | undefined): string {
  return RISK_LABELS[level ?? "unknown"];
}

const CRITERION_SENTENCES: Record<string, string> = {
  "fewer no-travel miles": "It avoids more of the miles where conditions say not to drive.",
  "fewer severe miles": "It has the fewest miles in severe weather.",
  "fewer high-risk miles": "Severe exposure ties, and it has the fewest high-risk miles.",
  "lower average risk": "Severe and high exposure tie, and its overall weather is calmer.",
  "more of the trip inside the forecast window":
    "Weather risk ties, and more of the trip has a forecast to check against.",
  "shorter travel time": "Weather risk is the same on every route, so the quickest one wins.",
};

export function explainRecommendation(criterion: string | null, routeCount: number): string {
  if (routeCount < 2) return "It's the only route available between these places.";
  if (!criterion) return "The routes are equal on every measure.";
  return CRITERION_SENTENCES[criterion] ?? `It wins on ${criterion}.`;
}
