/**
 * The rules of an event's own place and the id kept in a setting.
 *
 * Targets:
 * - packages/api/src/dao/eventPlace.ts › eventPlaceProblem
 * - packages/api/src/utils/settings.ts › settingId
 */
import { describe, expect, it } from "vitest";
import { eventPlaceProblem } from "../../../src/dao/eventPlace";
import type { EventPlace } from "../../../src/dao/eventPlace";
import { settingId } from "../../../src/utils/settings";

const FULL = {
  street1: "Parkweg",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
};

const place = (over: Partial<EventPlace> = {}): EventPlace => ({
  hasOwnPlace: true,
  lat: 52.52,
  lng: 13.405,
  fullAddress: { ...FULL },
  ...over,
});

describe("eventPlaceProblem", () => {
  it("a complete own place has no problem", () => {
    expect(eventPlaceProblem(place())).toBeNull();
  });

  it.each(["street1", "houseNumber", "postCode", "city"])(
    "an own place without %s, with it empty or blank, is a fullAddress problem",
    (key) => {
      const { [key]: _left, ...missing } = FULL as Record<string, string>;
      for (const fullAddress of [
        missing,
        { ...FULL, [key]: "" },
        { ...FULL, [key]: "   " },
        { ...FULL, [key]: null },
        { ...FULL, [key]: 7 },
      ])
        expect(eventPlaceProblem(place({ fullAddress }))).toBe("fullAddress");
    }
  );

  it.each([null, undefined, {}, [], "text", 5])(
    "%j as the address counts as all four keys missing",
    (fullAddress) => {
      expect(eventPlaceProblem(place({ fullAddress }))).toBe("fullAddress");
    }
  );

  it("co and street2 are not needed", () => {
    expect(
      eventPlaceProblem(
        place({ fullAddress: { ...FULL, co: "", street2: "" } })
      )
    ).toBeNull();
  });

  it("a point is needed while the place is on", () => {
    expect(eventPlaceProblem(place({ lat: null }))).toBe("lat");
    expect(eventPlaceProblem(place({ lng: null }))).toBe("lng");
  });

  it("an own place that is off needs nothing", () => {
    expect(
      eventPlaceProblem({
        hasOwnPlace: false,
        lat: null,
        lng: null,
        fullAddress: {},
      })
    ).toBeNull();
  });

  it.each([
    [90, 0, null],
    [-90, 0, null],
    [0, 180, null],
    [0, -180, null],
    [90.0001, 0, "lat"],
    [-90.0001, 0, "lat"],
    [0, 180.0001, "lng"],
    [0, -180.0001, "lng"],
    [Number.NaN, 0, "lat"],
    [0, Number.POSITIVE_INFINITY, "lng"],
  ])("lat %s, lng %s: %s, whether the place is on or off", (lat, lng, out) => {
    for (const hasOwnPlace of [true, false])
      expect(eventPlaceProblem(place({ hasOwnPlace, lat, lng }))).toBe(out);
  });

  it("names the address first, then lat, then lng", () => {
    expect(
      eventPlaceProblem(place({ fullAddress: {}, lat: 100, lng: 200 }))
    ).toBe("fullAddress");
    expect(eventPlaceProblem(place({ lat: 100, lng: 200 }))).toBe("lat");
  });
});

describe("settingId", () => {
  it.each([
    [12, 12],
    ["12", 12],
    [" 12 ", 12],
    [1, 1],
    [2147483647, 2147483647],
    ["2147483647", 2147483647],
  ])("%j is the id %s", (value, id) => {
    expect(settingId(value)).toBe(id);
  });

  it.each([
    [undefined],
    [null],
    [0],
    ["0"],
    [-1],
    ["-1"],
    [1.5],
    ["1.5"],
    ["abc"],
    ["12abc"],
    [""],
    ["  "],
    [2147483648],
    ["2147483648"],
    [Number.NaN],
    [true],
    [{}],
    [[12]],
  ])("%j is no id", (value) => {
    expect(settingId(value)).toBeNull();
  });
});
