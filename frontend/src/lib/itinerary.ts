import type { Checkpoint, Conditions, RestStop, TripRoute } from "../api/types";
import { formatNumber } from "./format";

export type ItineraryEntry =
  | { kind: "checkpoint"; at: string; mile: number; checkpoint: Checkpoint }
  | { kind: "rest"; at: string; mile: number; stop: RestStop };

export function buildItinerary(route: TripRoute): ItineraryEntry[] {
  const entries: ItineraryEntry[] = [
    ...route.checkpoints.map((checkpoint) => ({
      kind: "checkpoint" as const,
      at: checkpoint.eta,
      mile: checkpoint.mile,
      checkpoint,
    })),
    ...route.rest_stops.map((stop) => ({
      kind: "rest" as const,
      at: stop.arrive_at,
      mile: stop.mile,
      stop,
    })),
  ];
  return entries.sort(
    (a, b) =>
      Date.parse(a.at) - Date.parse(b.at) ||
      a.mile - b.mile ||
      (a.kind === "checkpoint" ? -1 : 1) - (b.kind === "checkpoint" ? -1 : 1),
  );
}

export function describeConditions(conditions: Conditions | null): string {
  if (!conditions) return "Beyond the forecast window";
  const parts: string[] = [];
  if (conditions.wind_mph !== null) {
    const gust =
      conditions.gust_mph !== null && conditions.gust_mph > conditions.wind_mph + 5
        ? `, gusts ${formatNumber(conditions.gust_mph)}`
        : "";
    parts.push(`Wind ${formatNumber(conditions.wind_mph)} mph${gust}`);
  }
  if (conditions.snow_in_per_hr !== null && conditions.snow_in_per_hr > 0) {
    parts.push(`Snow ${formatNumber(conditions.snow_in_per_hr, 2)} in/h`);
  }
  if (conditions.rain_in_per_hr !== null && conditions.rain_in_per_hr > 0) {
    parts.push(`Rain ${formatNumber(conditions.rain_in_per_hr, 2)} in/h`);
  }
  if (parts.length === 1 && conditions.wind_mph !== null) parts.push("Dry");
  return parts.join(" · ") || "No readings";
}

const WEATHER_DESCRIPTIONS: [number[], string][] = [
  [[0], "Clear"],
  [[1, 2], "Partly cloudy"],
  [[3], "Overcast"],
  [[45, 48], "Fog"],
  [[51, 53, 55, 56, 57], "Drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Rain"],
  [[71, 73, 75, 77, 85, 86], "Snow"],
  [[95, 96, 99], "Thunderstorm"],
];

export function describeWeatherCode(code: number | null | undefined): string | null {
  if (code === null || code === undefined) return null;
  return WEATHER_DESCRIPTIONS.find(([codes]) => codes.includes(code))?.[1] ?? null;
}
