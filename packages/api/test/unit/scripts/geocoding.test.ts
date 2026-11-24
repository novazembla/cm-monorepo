/**
 * Geocoding helpers without a database: the config merge of the geocoder base URLs and
 * the distance sort of `geocodingGetAddressCandidates` (fake Prisma: no centre of gravity
 * setting, so the centre of `mapOuterBounds` is used). The provider is a loopback stub.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getApiConfig, updateApiConfig } from "../../../src/config";
import { geocodingGetAddressCandidates } from "../../../src/utils/geocoding";
import {
  featureCollection,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";

const DEFAULT_URLS = {
  here: "https://geocode.search.hereapi.com/v1/",
  nominatim: "https://nominatim.openstreetmap.org/",
  komoot: "https://photon.komoot.io/api/",
};

const saved = {
  urls: { ...getApiConfig().geoCodingBaseUrls },
  provider: { ...getApiConfig().geoCodingProvider },
};
const stubs: GeocoderStub[] = [];

afterEach(async () => {
  updateApiConfig({
    geoCodingBaseUrls: saved.urls,
    geoCodingProvider: saved.provider,
  } as any);
  while (stubs.length) await stubs.pop()!.close();
});

describe("geocoder config", () => {
  it("overriding only the nominatim base URL keeps the here and komoot defaults", () => {
    expect(getApiConfig().geoCodingBaseUrls).toEqual(DEFAULT_URLS);
    updateApiConfig({
      geoCodingBaseUrls: { nominatim: "http://127.0.0.1:1/" },
    } as any);
    expect(getApiConfig().geoCodingBaseUrls).toEqual({
      ...DEFAULT_URLS,
      nominatim: "http://127.0.0.1:1/",
    });
  });
});

describe("geocodingGetAddressCandidates distance sort", () => {
  it("returns the candidates ordered by distance to the centre, nearest first", async () => {
    const b = getApiConfig().mapOuterBounds;
    const center = {
      lat: (b[0].lat! + b[1].lat!) / 2,
      lng: (b[0].lng! + b[1].lng!) / 2,
    };
    // ten points inside the bounds, at increasing distance north of the centre, shuffled
    const offsets = [0.07, 0.01, 0.09, 0.03, 0.1, 0.05, 0.02, 0.08, 0.04, 0.06];
    const points = offsets.map((d) => ({
      lat: center.lat + d,
      lng: center.lng,
      title: `d${d}`,
    }));
    const stub = await startGeocoderStub("nominatim", {
      body: featureCollection(points),
    });
    stubs.push(stub);
    updateApiConfig({
      geoCodingBaseUrls: { nominatim: stub.url },
      geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" },
    } as any);
    const prisma: any = { setting: { findFirst: async () => null } };

    const res: any = await geocodingGetAddressCandidates(
      { street1: "Alexanderplatz", city: "Berlin" } as any,
      prisma
    );

    const distances = res.geojson.features.map(
      (f: any) => f.properties.distance
    );
    expect(distances).toHaveLength(10);
    expect(distances).toEqual(
      [...distances].sort((x: number, y: number) => x - y)
    );
    expect(res.geojson.features[0].properties.title).toBe("d0.01");
  });

  it("[BUG] F21 the distance comparator orders a farther candidate after a nearer one", async () => {
    const b = getApiConfig().mapOuterBounds;
    const center = {
      lat: (b[0].lat! + b[1].lat!) / 2,
      lng: (b[0].lng! + b[1].lng!) / 2,
    };
    const points = [0.05, 0.01, 0.03].map((d) => ({
      lat: center.lat + d,
      lng: center.lng,
      title: `d${d}`,
    }));
    const stub = await startGeocoderStub("nominatim", {
      body: featureCollection(points),
    });
    stubs.push(stub);
    updateApiConfig({
      geoCodingBaseUrls: { nominatim: stub.url },
      geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" },
    } as any);
    const prisma: any = { setting: { findFirst: async () => null } };

    // capture the comparator the geocoding code hands to Array.prototype.sort for the candidates
    let cmp: ((a: any, b: any) => number) | undefined;
    const originalSort = Array.prototype.sort;
    const sortSpy = vi
      .spyOn(Array.prototype, "sort")
      .mockImplementation(function (this: any[], fn?: any) {
        if (
          !cmp &&
          typeof fn === "function" &&
          this.length > 1 &&
          this.every((x) => typeof x?.properties?.distance === "number")
        )
          cmp = fn;
        return originalSort.call(this, fn);
      });
    try {
      await geocodingGetAddressCandidates(
        { street1: "Alexanderplatz", city: "Berlin" } as any,
        prisma
      );
    } finally {
      sortSpy.mockRestore();
    }
    if (!cmp)
      throw new Error("setup: the candidate comparator was not captured");

    const near = { properties: { distance: 1 } };
    const far = { properties: { distance: 5 } };
    const same = { properties: { distance: 1 } };
    expect({
      farVsNear: Math.sign(cmp(far, near)),
      nearVsFar: Math.sign(cmp(near, far)),
      equal: Math.sign(cmp(near, same)),
    }).toEqual({
      farVsNear: 1,
      nearVsFar: -1,
      equal: 0,
    });
  });
});
