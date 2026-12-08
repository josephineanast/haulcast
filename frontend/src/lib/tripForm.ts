import type { CheckpointInterval, Place, TripRequest } from "../api/types";
import { fromDateTimeInputValue, nextWholeHour, toDateTimeInputValue } from "./format";

export const MAX_LOAD_LB = 120_000;
export const MAX_DAYS_AHEAD = 14;
export const PAST_GRACE_MINUTES = 15;
export const MIN_SEPARATION_MILES = 0.5;

export interface TripDraft {
  origin: Place | null;
  destination: Place | null;
  departure: string;
  load: string;
  interval: CheckpointInterval;
  hoursOfService: boolean;
}

export type DraftErrors = Partial<Record<"origin" | "destination" | "departure" | "load", string>>;

export function newDraft(now = new Date()): TripDraft {
  return {
    origin: null,
    destination: null,
    departure: toDateTimeInputValue(nextWholeHour(now)),
    load: "30,000",
    interval: 25,
    hoursOfService: true,
  };
}

function milesBetween(a: Place, b: Place): number {
  const toRadians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRadians;
  const dLon = (b.lon - a.lon) * toRadians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRadians) * Math.cos(b.lat * toRadians) * Math.sin(dLon / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function parseLoad(text: string): number | null {
  const cleaned = text.replace(/[,\s_]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned));
}

export function validateDraft(
  draft: TripDraft,
  now = new Date(),
): { errors: DraftErrors; request?: TripRequest } {
  const errors: DraftErrors = {};
  if (!draft.origin) errors.origin = "Choose a starting point from the list.";
  if (!draft.destination) errors.destination = "Choose a destination from the list.";
  if (
    draft.origin &&
    draft.destination &&
    milesBetween(draft.origin, draft.destination) < MIN_SEPARATION_MILES
  ) {
    errors.destination = "Destination needs to be at least half a mile from the start.";
  }

  const departure = fromDateTimeInputValue(draft.departure);
  if (!departure) {
    errors.departure = "Pick a departure date and time.";
  } else if (departure.getTime() < now.getTime() - PAST_GRACE_MINUTES * 60_000) {
    errors.departure = "Departure can't be in the past.";
  } else if (departure.getTime() > now.getTime() + MAX_DAYS_AHEAD * 86_400_000) {
    errors.departure = `Forecasts only reach ${MAX_DAYS_AHEAD} days ahead.`;
  }

  const load = parseLoad(draft.load);
  if (load === null) {
    errors.load = "Enter the load in pounds.";
  } else if (load > MAX_LOAD_LB) {
    errors.load = `Load can't exceed ${MAX_LOAD_LB.toLocaleString()} lb.`;
  }

  if (Object.keys(errors).length > 0 || !draft.origin || !draft.destination || !departure) {
    return { errors };
  }
  return {
    errors,
    request: {
      origin: draft.origin,
      destination: draft.destination,
      departure_at: departure.toISOString(),
      load_weight_lb: load ?? 0,
      checkpoint_interval_miles: draft.interval,
      hours_of_service: draft.hoursOfService,
    },
  };
}

export function mapServerErrors(fields: Record<string, string>): DraftErrors {
  const errors: DraftErrors = {};
  if (fields.origin) errors.origin = fields.origin;
  if (fields.destination) errors.destination = fields.destination;
  if (fields.departure_at) errors.departure = fields.departure_at;
  if (fields.load_weight_lb) errors.load = fields.load_weight_lb;
  if (fields.non_field_errors) errors.destination = fields.non_field_errors;
  return errors;
}
