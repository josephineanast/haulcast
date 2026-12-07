import { describe, expect, it } from "vitest";
import type { LngLat, RouteGeometry } from "../api/types";
import { boundsOf, calloutAnchor, positionAtElapsed } from "./timeline";

const geometry: RouteGeometry = {
  coordinates: [
    [0, 0],
    [1, 0],
    [1, 0],
    [2, 0],
  ],
  elapsed_seconds: [0, 3600, 5400, 9000],
};

describe("positionAtElapsed", () => {
  it("waits at the origin before departure", () => {
    expect(positionAtElapsed(geometry, -10)).toEqual({ position: [0, 0], phase: "waiting" });
  });

  it("interpolates while driving", () => {
    expect(positionAtElapsed(geometry, 1800).position).toEqual([0.5, 0]);
    expect(positionAtElapsed(geometry, 7200).position).toEqual([1.5, 0]);
  });

  it("holds still during a rest stop", () => {
    expect(positionAtElapsed(geometry, 4500)).toEqual({ position: [1, 0], phase: "driving" });
  });

  it("parks at the destination after arrival", () => {
    expect(positionAtElapsed(geometry, 99999)).toEqual({ position: [2, 0], phase: "arrived" });
  });

  it("rejects empty geometry", () => {
    expect(() => positionAtElapsed({ coordinates: [], elapsed_seconds: [] }, 0)).toThrow();
  });
});

describe("calloutAnchor", () => {
  it("picks the point farthest from the other routes", () => {
    const straight: LngLat[] = Array.from({ length: 11 }, (_, i) => [i, 0]);
    const bowed: LngLat[] = Array.from({ length: 11 }, (_, i) => [i, i <= 5 ? i : 10 - i]);
    const anchor = calloutAnchor(bowed, [straight]);
    expect(anchor).toEqual([5, 5]);
  });

  it("falls back to the midpoint when alone", () => {
    expect(
      calloutAnchor(
        [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
        [],
      ),
    ).toEqual([1, 1]);
  });
});

describe("boundsOf", () => {
  it("wraps every line", () => {
    expect(
      boundsOf([
        [
          [-90, 30],
          [-80, 35],
        ],
        [[-100, 40]],
      ]),
    ).toEqual([
      [-100, 30],
      [-80, 40],
    ]);
  });

  it("returns null without points", () => {
    expect(boundsOf([[]])).toBeNull();
  });
});
