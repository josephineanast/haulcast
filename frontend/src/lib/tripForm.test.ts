import { describe, expect, it } from "vitest";
import { toDateTimeInputValue } from "./format";
import { mapServerErrors, newDraft, parseLoad, type TripDraft, validateDraft } from "./tripForm";

const now = new Date(2026, 11, 7, 9, 0);

function draft(overrides: Partial<TripDraft> = {}): TripDraft {
  return {
    origin: { label: "Chicago, IL", lat: 41.88, lon: -87.63 },
    destination: { label: "Denver, CO", lat: 39.74, lon: -104.99 },
    departure: toDateTimeInputValue(new Date(2026, 11, 7, 10, 0)),
    load: "30,000",
    interval: 25,
    hoursOfService: true,
    ...overrides,
  };
}

describe("newDraft", () => {
  it("departs at the next whole hour and needs both places", () => {
    const fresh = newDraft(new Date(2026, 11, 7, 9, 20));
    expect(fresh.departure).toBe(toDateTimeInputValue(new Date(2026, 11, 7, 10, 0)));
    expect(validateDraft(fresh, now).errors).toMatchObject({
      origin: expect.any(String),
      destination: expect.any(String),
    });
  });
});

describe("parseLoad", () => {
  it.each([
    ["30,000", 30000],
    ["42 500", 42500],
    ["0", 0],
    ["12000.6", 12001],
  ])("reads %s", (text, expected) => {
    expect(parseLoad(text)).toBe(expected);
  });

  it.each(["", "-5", "abc", "1e5", "12,000 lb"])("rejects %s", (text) => {
    expect(parseLoad(text)).toBeNull();
  });
});

describe("validateDraft", () => {
  it("builds a request from a complete draft", () => {
    const { errors, request } = validateDraft(draft(), now);
    expect(errors).toEqual({});
    expect(request).toMatchObject({
      load_weight_lb: 30000,
      checkpoint_interval_miles: 25,
      hours_of_service: true,
      departure_at: new Date(2026, 11, 7, 10, 0).toISOString(),
    });
  });

  it("requires both places", () => {
    const { errors, request } = validateDraft(draft({ origin: null, destination: null }), now);
    expect(request).toBeUndefined();
    expect(errors.origin).toBeTruthy();
    expect(errors.destination).toBeTruthy();
  });

  it("rejects the same place twice", () => {
    const origin = draft().origin;
    const { errors } = validateDraft(draft({ destination: origin }), now);
    expect(errors.destination).toMatch(/half a mile/);
  });

  it("allows a few minutes of slack on departure but not the past", () => {
    const recent = toDateTimeInputValue(new Date(2026, 11, 7, 8, 50));
    const stale = toDateTimeInputValue(new Date(2026, 11, 7, 8, 30));
    expect(validateDraft(draft({ departure: recent }), now).errors.departure).toBeUndefined();
    expect(validateDraft(draft({ departure: stale }), now).errors.departure).toMatch(/past/);
  });

  it("limits departure to the forecast horizon", () => {
    const late = toDateTimeInputValue(new Date(2026, 11, 22, 10, 0));
    expect(validateDraft(draft({ departure: late }), now).errors.departure).toMatch(/14 days/);
    expect(validateDraft(draft({ departure: "" }), now).errors.departure).toBeTruthy();
  });

  it("caps the load", () => {
    expect(validateDraft(draft({ load: "120,001" }), now).errors.load).toMatch(/exceed/);
    expect(validateDraft(draft({ load: "120,000" }), now).errors.load).toBeUndefined();
    expect(validateDraft(draft({ load: "" }), now).errors.load).toBeTruthy();
  });
});

describe("mapServerErrors", () => {
  it("maps API field names onto form fields", () => {
    expect(
      mapServerErrors({ departure_at: "past", load_weight_lb: "big", destination: "same" }),
    ).toEqual({ departure: "past", load: "big", destination: "same" });
  });
});
