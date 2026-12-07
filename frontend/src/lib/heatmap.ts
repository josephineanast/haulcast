import type { ExpressionSpecification } from "maplibre-gl";
import type { CorridorHeatmap, HeatmapMetric } from "../api/types";
import { RISK_COLORS } from "./risk";

type Series = (number | null)[][];

interface MetricScale {
  label: string;
  unit: string;
  series: (heatmap: CorridorHeatmap) => Series;
  normalize: (value: number) => number;
  stops: [number, string][];
  ticks: [number, string][];
}

const transparent = "rgba(0,0,0,0)";
const MISSING = -0.05;

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export const METRIC_SCALES: Record<HeatmapMetric, MetricScale> = {
  risk: {
    label: "Risk",
    unit: "",
    series: (heatmap) => heatmap.risk,
    normalize: (value) => clamp(value / 4),
    stops: [
      [MISSING, transparent],
      [0, "rgba(52,199,89,0.07)"],
      [0.12, "rgba(52,199,89,0.16)"],
      [0.25, RISK_COLORS.moderate],
      [0.5, RISK_COLORS.high],
      [0.75, RISK_COLORS.severe],
      [1, RISK_COLORS.no_travel],
    ],
    ticks: [
      [0.25, "Moderate"],
      [0.5, "High"],
      [0.75, "Severe"],
      [1, "No Travel"],
    ],
  },
  wind: {
    label: "Wind",
    unit: "mph",
    series: (heatmap) => heatmap.wind_mph,
    normalize: (value) => clamp((value - 10) / 50),
    stops: [
      [MISSING, transparent],
      [0, transparent],
      [0.1, "rgba(90,200,250,0.35)"],
      [0.3, "#5AC8FA"],
      [0.5, "#FFCC00"],
      [0.7, "#FF9500"],
      [0.9, "#FF3B30"],
      [1, "#AF52DE"],
    ],
    ticks: [
      [0.3, "25"],
      [0.5, "35"],
      [0.7, "45"],
      [0.9, "55"],
    ],
  },
  rain: {
    label: "Rain",
    unit: "in/h",
    series: (heatmap) => heatmap.rain_in_per_hr,
    normalize: (value) => clamp(value / 1),
    stops: [
      [MISSING, transparent],
      [0.02, transparent],
      [0.1, "rgba(52,170,220,0.6)"],
      [0.25, "#007AFF"],
      [0.5, "#5856D6"],
      [1, "#AF52DE"],
    ],
    ticks: [
      [0.1, "0.1"],
      [0.25, "0.25"],
      [0.5, "0.5"],
      [1, "1.0"],
    ],
  },
  snow: {
    label: "Snow",
    unit: "in/h",
    series: (heatmap) => heatmap.snow_in_per_hr,
    normalize: (value) => clamp(value / 3),
    stops: [
      [MISSING, transparent],
      [0.03, transparent],
      [0.17, "rgba(175,210,255,0.7)"],
      [0.33, "#64D2FF"],
      [0.67, "#5E5CE6"],
      [1, "#BF5AF2"],
    ],
    ticks: [
      [0.17, "0.5"],
      [0.33, "1"],
      [0.67, "2"],
      [1, "3"],
    ],
  },
};

export interface HeatmapFeatureCollection {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: Record<string, number>;
  }[];
}

export function buildHeatmapFeatures(
  heatmap: CorridorHeatmap,
  metric: HeatmapMetric,
): HeatmapFeatureCollection {
  const scale = METRIC_SCALES[metric];
  const series = scale.series(heatmap);
  return {
    type: "FeatureCollection",
    features: heatmap.nodes.map((coordinates, node) => {
      const properties: Record<string, number> = {};
      (series[node] ?? []).forEach((value, hour) => {
        properties[`h${hour}`] = value === null ? MISSING : scale.normalize(value);
      });
      return { type: "Feature", geometry: { type: "Point", coordinates }, properties };
    }),
  };
}

export function intensityAt(hour: number, lastHour: number): ExpressionSpecification {
  const clamped = Math.min(Math.max(hour, 0), lastHour);
  const lower = Math.floor(clamped);
  const upper = Math.min(lower + 1, lastHour);
  const blend = clamped - lower;
  return [
    "+",
    ["*", ["coalesce", ["get", `h${lower}`], MISSING], 1 - blend],
    ["*", ["coalesce", ["get", `h${upper}`], MISSING], blend],
  ];
}

export function colorAt(
  hour: number,
  lastHour: number,
  metric: HeatmapMetric,
): ExpressionSpecification {
  const stops = METRIC_SCALES[metric].stops.flatMap(([stop, color]) => [stop, color]);
  return [
    "interpolate",
    ["linear"],
    intensityAt(hour, lastHour),
    ...stops,
  ] as ExpressionSpecification;
}

export function cellRadius(stepDegrees: number, latitude: number): ExpressionSpecification {
  const stretch = 1 / Math.max(Math.cos((latitude * Math.PI) / 180), 0.2);
  const baseRadius = ((stepDegrees * 512) / 360) * 1.15 * stretch;
  return ["interpolate", ["exponential", 2], ["zoom"], 0, baseRadius, 16, baseRadius * 2 ** 16];
}
