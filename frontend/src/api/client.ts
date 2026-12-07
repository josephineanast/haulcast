import type { CorridorHeatmap, Place, TripPlan, TripRequest } from "./types";

const API_ROOT = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const FIELD_LABELS: Record<string, string> = {
  origin: "Origin",
  destination: "Destination",
  departure_at: "Departure",
  load_weight_lb: "Load weight",
  checkpoint_interval_miles: "Checkpoint spacing",
};

function firstMessage(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(firstMessage).find(Boolean);
  if (value && typeof value === "object")
    return Object.values(value).map(firstMessage).find(Boolean);
  return undefined;
}

export function describeValidation(body: unknown): {
  message: string;
  fields: Record<string, string>;
} {
  const fields: Record<string, string> = {};
  if (body && typeof body === "object" && !Array.isArray(body)) {
    for (const [field, value] of Object.entries(body)) {
      const message = firstMessage(value);
      if (message) fields[field] = message;
    }
  }
  const [field, message] = Object.entries(fields)[0] ?? [];
  const prefix = field && FIELD_LABELS[field] ? `${FIELD_LABELS[field]}: ` : "";
  return { message: message ? `${prefix}${message}` : "Something went wrong.", fields };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      ...init,
      headers: { Accept: "application/json", "Content-Type": "application/json", ...init.headers },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  if (response.status === 400) {
    const { message, fields } = describeValidation(body);
    throw new ApiError(message, 400, "invalid", fields);
  }
  if (response.status === 429) {
    throw new ApiError("Too many requests. Wait a moment and try again.", 429, "throttled");
  }
  const detail =
    body && typeof body === "object" ? (body as { detail?: string; code?: string }) : {};
  throw new ApiError(
    detail.detail ?? `The server responded with ${response.status}.`,
    response.status,
    detail.code,
  );
}

export function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: query });
  return request<{ results: Place[] }>(`/api/places?${params}`, { signal }).then(
    ({ results }) => results,
  );
}

export function planTrip(trip: TripRequest): Promise<TripPlan> {
  return request<TripPlan>("/api/trips", { method: "POST", body: JSON.stringify(trip) });
}

export function fetchCorridorHeatmap(
  tripId: string,
  signal?: AbortSignal,
): Promise<CorridorHeatmap> {
  return request<CorridorHeatmap>(`/api/trips/${encodeURIComponent(tripId)}/heatmap`, { signal });
}
