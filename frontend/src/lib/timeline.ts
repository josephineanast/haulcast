import type { LngLat, RouteGeometry } from "../api/types";

export type TripPhase = "waiting" | "driving" | "arrived";

export interface TruckPosition {
  position: LngLat;
  phase: TripPhase;
}

export function positionAtElapsed(geometry: RouteGeometry, elapsedSeconds: number): TruckPosition {
  const { coordinates, elapsed_seconds: times } = geometry;
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  if (!first || !last || times.length === 0) {
    throw new Error("Route geometry is empty");
  }
  if (elapsedSeconds <= 0) return { position: first, phase: "waiting" };
  if (elapsedSeconds >= (times[times.length - 1] ?? 0)) return { position: last, phase: "arrived" };
  let low = 0;
  let high = times.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((times[middle] ?? 0) <= elapsedSeconds) low = middle;
    else high = middle;
  }
  const start = coordinates[low] ?? first;
  const end = coordinates[high] ?? last;
  const span = (times[high] ?? 0) - (times[low] ?? 0);
  const fraction = span > 0 ? (elapsedSeconds - (times[low] ?? 0)) / span : 0;
  return {
    position: [
      start[0] + (end[0] - start[0]) * fraction,
      start[1] + (end[1] - start[1]) * fraction,
    ],
    phase: "driving",
  };
}

function squaredDistance(a: LngLat, b: LngLat): number {
  const cosLat = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  const dx = (a[0] - b[0]) * cosLat;
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function sample(coordinates: LngLat[], count: number, from = 0, to = 1): LngLat[] {
  if (coordinates.length === 0) return [];
  const start = Math.floor(from * (coordinates.length - 1));
  const end = Math.ceil(to * (coordinates.length - 1));
  const step = Math.max(1, Math.floor((end - start) / count));
  const result: LngLat[] = [];
  for (let index = start; index <= end; index += step) {
    const point = coordinates[index];
    if (point) result.push(point);
  }
  return result;
}

export function calloutAnchor(route: LngLat[], others: LngLat[][]): LngLat {
  const fallback = route[Math.floor(route.length / 2)] ?? route[0] ?? [0, 0];
  const otherPoints = others.flatMap((coordinates) => sample(coordinates, 200));
  if (otherPoints.length === 0) return fallback;
  let best = fallback;
  let bestDistance = -1;
  for (const candidate of sample(route, 80, 0.2, 0.8)) {
    let nearest = Infinity;
    for (const point of otherPoints) {
      nearest = Math.min(nearest, squaredDistance(candidate, point));
    }
    if (nearest > bestDistance) {
      bestDistance = nearest;
      best = candidate;
    }
  }
  return best;
}

export function boundsOf(lines: LngLat[][]): [LngLat, LngLat] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const line of lines) {
    for (const [lon, lat] of line) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  if (!Number.isFinite(west)) return null;
  return [
    [west, south],
    [east, north],
  ];
}
