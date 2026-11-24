/**
 * Tours path length (modules/Tours/utils/geo-json-length.ts › geoJSONLineLength), shown below the
 * path editor's map. The expected lengths are computed here with the haversine formula; the
 * module's equirectangular approximation must stay within 0.5 % of them on city-scale paths.
 *
 * The module is imported directly: the utils barrel also exports the Leaflet/Geoman helper,
 * which needs `window`.
 */
import { describe, expect, it } from "vitest";
import { geoJSONLineLength } from "~/modules/Tours/utils/geo-json-length";

const R = 6371000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres between two [lng, lat] points (haversine). */
const haversine = ([lng1, lat1]: number[], [lng2, lat2]: number[]) => {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) *
      Math.cos(rad(lat2)) *
      Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};
const pathLength = (coords: number[][]) =>
  coords.slice(1).reduce((sum, p, i) => sum + haversine(coords[i], p), 0);

const expectWithin = (
  actual: number | null,
  expected: number,
  tolerance = 0.005
) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual as number) - expected) / expected).toBeLessThan(
    tolerance
  );
};

// Berlin Mitte, the shape of the stored tour paths (about 1.75 km)
const MITTE = [
  [13.4, 52.52],
  [13.41, 52.515],
  [13.42, 52.51],
];
const KREUZBERG = [
  [13.39, 52.5],
  [13.4, 52.495],
  [13.41, 52.49],
  [13.42, 52.495],
];

describe("geoJSONLineLength (T-U1)", () => {
  it("measures a LineString of known length within 0.5 % (T-U1)", () => {
    // one degree of latitude along a meridian: R·π/180 ≈ 111 195 m
    expectWithin(
      geoJSONLineLength({
        type: "LineString",
        coordinates: [
          [13.4, 52],
          [13.4, 53],
        ],
      }),
      (R * Math.PI) / 180
    );
    const expected = pathLength(MITTE);
    expect(expected).toBeGreaterThan(1700);
    expect(expected).toBeLessThan(1800);
    expectWithin(
      geoJSONLineLength({ type: "LineString", coordinates: MITTE }),
      expected
    );
  });

  it("adds up the parts of a MultiLineString (T-U1)", () => {
    const length = geoJSONLineLength({
      type: "MultiLineString",
      coordinates: [MITTE, KREUZBERG],
    });
    expectWithin(length, pathLength(MITTE) + pathLength(KREUZBERG));
    expect(length).toBeCloseTo(
      (geoJSONLineLength({
        type: "LineString",
        coordinates: MITTE,
      }) as number) +
        (geoJSONLineLength({
          type: "LineString",
          coordinates: KREUZBERG,
        }) as number),
      6
    );
  });

  it("returns null for a Point and a Polygon (T-U1)", () => {
    expect(
      geoJSONLineLength({ type: "Point", coordinates: [13.4, 52.52] })
    ).toBeNull();
    expect(
      geoJSONLineLength({
        type: "Polygon",
        coordinates: [
          [
            [13.4, 52.52],
            [13.41, 52.52],
            [13.41, 52.53],
            [13.4, 52.52],
          ],
        ],
      })
    ).toBeNull();
  });

  it("returns 0 for empty coordinates and for a single point (T-U1)", () => {
    expect(geoJSONLineLength({ type: "LineString", coordinates: [] })).toBe(0);
    expect(
      geoJSONLineLength({ type: "LineString", coordinates: [[13.4, 52.52]] })
    ).toBe(0);
    expect(
      geoJSONLineLength({ type: "MultiLineString", coordinates: [] })
    ).toBe(0);
    expect(
      geoJSONLineLength({
        type: "MultiLineString",
        coordinates: [[], [[13.4, 52.52]]],
      })
    ).toBe(0);
  });
});
