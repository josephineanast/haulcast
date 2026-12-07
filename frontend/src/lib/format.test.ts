import { describe, expect, it } from "vitest";
import { describeValidation } from "../api/client";
import {
  formatCompactDuration,
  formatDuration,
  formatMiles,
  fromDateTimeInputValue,
  nextWholeHour,
  toDateTimeInputValue,
} from "./format";
import { describeConditions } from "./itinerary";
import { explainRecommendation } from "./risk";

describe("durations", () => {
  it.each([
    [0, "0 min"],
    [59 * 60, "59 min"],
    [3600, "1 hr"],
    [3600 * 5 + 60 * 7, "5 hr 7 min"],
    [86400 + 3600 * 3 + 60 * 16, "27 hr 16 min"],
    [3600 * 120 + 60 * 5, "120 hr"],
  ])("formats %d seconds", (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it("keeps the compact form short", () => {
    expect(formatCompactDuration(3600 * 26 + 60 * 30)).toBe("26h 30m");
    expect(formatCompactDuration(-5)).toBe("0m");
  });
});

describe("formatMiles", () => {
  it("rounds and handles fractions", () => {
    expect(formatMiles(0.4)).toBe("<1 mi");
    expect(formatMiles(0)).toBe("0 mi");
    expect(formatMiles(1003.6)).toMatch(/^1.?004 mi$/);
  });
});

describe("datetime input", () => {
  it("round-trips local time", () => {
    const date = new Date(2026, 0, 3, 7, 5);
    const value = toDateTimeInputValue(date);
    expect(value).toBe("2026-01-03T07:05");
    expect(fromDateTimeInputValue(value)?.getTime()).toBe(date.getTime());
  });

  it("rejects malformed values", () => {
    expect(fromDateTimeInputValue("")).toBeNull();
    expect(fromDateTimeInputValue("2026-13-45T99:99")).toBeNull();
  });

  it("rounds up to the next hour", () => {
    expect(nextWholeHour(new Date(2026, 0, 3, 23, 40))).toEqual(new Date(2026, 0, 4, 0, 0));
  });
});

describe("describeValidation", () => {
  it("prefixes the first field message", () => {
    expect(describeValidation({ load_weight_lb: ["Too heavy."] }).message).toBe(
      "Load weight: Too heavy.",
    );
  });

  it("digs into nested place errors", () => {
    const result = describeValidation({ origin: { lat: ["Out of range."] } });
    expect(result.fields.origin).toBe("Out of range.");
  });

  it("falls back for unexpected bodies", () => {
    expect(describeValidation(null).message).toBe("Something went wrong.");
  });
});

describe("copy", () => {
  it("explains why a route won", () => {
    expect(explainRecommendation("fewer severe miles", 3)).toMatch(/severe/);
    expect(explainRecommendation(null, 1)).toMatch(/only route/);
    expect(explainRecommendation("shorter travel time", 2)).toMatch(/quickest/);
  });

  it("summarizes conditions", () => {
    expect(describeConditions(null)).toBe("Beyond the forecast window");
    expect(
      describeConditions({
        wind_mph: 30,
        gust_mph: 48,
        rain_in_per_hr: 0.3,
        snow_in_per_hr: 0,
        weather_code: 63,
      }),
    ).toBe("Wind 30 mph, gusts 48 · Rain 0.30 in/h");
    expect(
      describeConditions({
        wind_mph: 8,
        gust_mph: 10,
        rain_in_per_hr: 0,
        snow_in_per_hr: 0,
        weather_code: 0,
      }),
    ).toBe("Wind 8 mph · Dry");
  });
});
