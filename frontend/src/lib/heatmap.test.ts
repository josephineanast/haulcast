import { describe, expect, it } from "vitest";
import type { CorridorHeatmap } from "../api/types";
import { buildHeatmapFeatures, intensityAt, METRIC_SCALES } from "./heatmap";

const heatmap: CorridorHeatmap = {
  start_at: "2026-12-07T15:00:00Z",
  start_epoch: 1796655600,
  hours: 3,
  step_degrees: 0.25,
  nodes: [
    [-90, 40],
    [-89.75, 40],
  ],
  risk: [
    [0, 2, 4],
    [null, 1, 1],
  ],
  wind_mph: [
    [10, 35, 60],
    [null, 20, 20],
  ],
  rain_in_per_hr: [
    [0, 0.25, 2],
    [null, 0, 0],
  ],
  snow_in_per_hr: [
    [0, 1, 3],
    [null, 0, 0],
  ],
};

describe("buildHeatmapFeatures", () => {
  it("normalizes each hour onto the color ramp", () => {
    const { features } = buildHeatmapFeatures(heatmap, "risk");
    expect(features[0]?.properties).toEqual({ h0: 0, h1: 0.5, h2: 1 });
    expect(features[0]?.geometry.coordinates).toEqual([-90, 40]);
  });

  it("marks missing forecasts below the visible range", () => {
    const { features } = buildHeatmapFeatures(heatmap, "wind");
    expect(features[1]?.properties.h0).toBeLessThan(0);
  });

  it("lines wind thresholds up with the legend ticks", () => {
    const wind = METRIC_SCALES.wind;
    expect(wind.normalize(25)).toBeCloseTo(0.3);
    expect(wind.normalize(55)).toBeCloseTo(0.9);
    expect(wind.normalize(90)).toBe(1);
    expect(METRIC_SCALES.snow.normalize(1)).toBeCloseTo(1 / 3);
  });

  it("keeps color stops ascending", () => {
    for (const scale of Object.values(METRIC_SCALES)) {
      const stops = scale.stops.map(([stop]) => stop);
      expect([...stops].sort((a, b) => a - b)).toEqual(stops);
    }
  });
});

describe("intensityAt", () => {
  it("blends neighbouring hours", () => {
    expect(intensityAt(1.25, 2)).toEqual([
      "+",
      ["*", ["coalesce", ["get", "h1"], -0.05], 0.75],
      ["*", ["coalesce", ["get", "h2"], -0.05], 0.25],
    ]);
  });

  it("clamps to the available hours", () => {
    const expression = JSON.stringify(intensityAt(9, 2));
    expect(expression).toContain('"h2"');
    expect(expression).not.toContain('"h3"');
  });
});
