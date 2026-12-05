/**
 * Geocoder clients (`src/utils/geocoding/`) against loopback stubs: the provider base URLs
 * come from `apiConfig.geoCodingBaseUrls`. The config instance is the one the API modules
 * use (`apiModule("config")`); every change is undone after each test.
 *
 * Provider parameters (docs linked in the clients): Nominatim structured search uses
 * `street`, `city`, `postalcode`; Photon's location bias is `lat` + `lon`; HERE `qq` is
 * `street=…;houseNumber=…;postalCode=…;city=…`.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  geocoderConfig,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";
import { apiModule, apiPrisma } from "../../support/interleave";

type Config = typeof import("../../../src/config");
type Geo = typeof import("../../../src/utils/geocoding");
type Logging = typeof import("../../../src/services/serviceLogging");
type ApiConfig = ReturnType<Config["getApiConfig"]>;
type ConfigUpdate = Parameters<Config["updateApiConfig"]>[0];
type Address = Parameters<Geo["geocodingGetAddressCandidates"]>[0];

let config: Config;
let geo: Geo;
let logging: Logging;
let stubs: Record<"here" | "nominatim" | "komoot", GeocoderStub>;
let saved: {
  urls: ApiConfig["geoCodingBaseUrls"];
  provider: ApiConfig["geoCodingProvider"];
};

/** A logger.error call about the provider's 403 answer (not e.g. the missing HERE_API_KEY notice). */
const logged403 = (args: unknown[]) =>
  args.some((arg) => {
    const a = arg as
      | { response?: { status?: number }; message?: unknown }
      | undefined;
    return (
      a?.response?.status === 403 || /\b403\b/.test(String(a?.message ?? arg))
    );
  });

const ADDRESS = {
  street1: "Unter den Linden",
  houseNumber: "1",
  postCode: "10117",
  city: "Berlin",
} as Address;

beforeAll(async () => {
  config = await apiModule<Config>("config");
  geo = await apiModule<Geo>("utils/geocoding");
  logging = await apiModule<Logging>("services/serviceLogging");
  saved = {
    urls: { ...config.getApiConfig().geoCodingBaseUrls },
    provider: { ...config.getApiConfig().geoCodingProvider },
  };
  stubs = {
    here: await startGeocoderStub("here"),
    nominatim: await startGeocoderStub("nominatim"),
    komoot: await startGeocoderStub("komoot"),
  };
});

const useStubs = (provider?: { autocomplete: string; import: string }) => {
  for (const s of Object.values(stubs)) {
    s.requests.length = 0;
    s.respondWith({});
  }
  config.updateApiConfig({
    ...geocoderConfig(stubs.here, stubs.nominatim, stubs.komoot),
    ...(provider ? { geoCodingProvider: provider } : {}),
  } as unknown as ConfigUpdate);
};

afterEach(() => {
  config.updateApiConfig({
    geoCodingBaseUrls: saved.urls,
    geoCodingProvider: saved.provider,
  } as unknown as ConfigUpdate);
  vi.restoreAllMocks();
});

describe("import geocoding provider", () => {
  it("import geocoding uses the provider configured for imports", async () => {
    useStubs({ autocomplete: "here", import: "nominatim" });
    await geo.geocodingGetAddressCandidates(ADDRESS, await apiPrisma());
    expect({
      nominatim: stubs.nominatim.requests.length,
      here: stubs.here.requests.length,
    }).toEqual({ nominatim: 1, here: 0 });
  });

  it("with the same provider for both scopes, import geocoding uses it", async () => {
    useStubs({ autocomplete: "nominatim", import: "nominatim" });
    const res = await geo.geocodingGetAddressCandidates(
      ADDRESS,
      await apiPrisma()
    );
    expect(stubs.nominatim.requests).toHaveLength(1);
    expect(stubs.here.requests).toHaveLength(0);
    expect(res.count).toBe(1);
  });
});

describe("geocoder requests", () => {
  it("Nominatim receives the street URL-encoded once", async () => {
    useStubs();
    await new geo.GeoCoderNominatim().query(ADDRESS, "import");
    expect(stubs.nominatim.requests[0].query.get("street")).toBe(
      "1 Unter den Linden"
    );
  });

  it("Nominatim receives the post code as postalcode", async () => {
    useStubs();
    await new geo.GeoCoderNominatim().query(ADDRESS, "import");
    expect(stubs.nominatim.requests[0].query.get("postalcode")).toBe("10117");
  });

  it("HERE receives the street URL-encoded once", async () => {
    useStubs();
    await new geo.GeoCoderHere().query(ADDRESS, "import");
    const qq = stubs.here.requests[0].query.get("qq") ?? "";
    expect(qq.split(";")).toContain("street=Unter den Linden");
  });

  it("Photon receives the location bias as lat and lon", async () => {
    useStubs();
    await new geo.GeoCoderKomoot().query(ADDRESS, await apiPrisma(), {
      lat: 52.5,
      lng: 13.4,
    });
    const q = stubs.komoot.requests[0].query;
    expect({ lat: q.get("lat"), lon: q.get("lon") }).toEqual({
      lat: "52.5",
      lon: "13.4",
    });
  });

  it("Photon receives the query text URL-encoded once", async () => {
    useStubs();
    await new geo.GeoCoderKomoot().query(ADDRESS, await apiPrisma(), {
      lat: 52.5,
      lng: 13.4,
    });
    expect(stubs.komoot.requests[0].query.get("q")).toBe(
      "Berlin, Unter den Linden, 10117"
    );
  });

  it("HERE receives house number, post code and city once encoded", async () => {
    useStubs();
    await new geo.GeoCoderHere().query(ADDRESS, "import");
    const qq = (stubs.here.requests[0].query.get("qq") ?? "").split(";");
    expect(qq).toEqual(
      expect.arrayContaining([
        "houseNumber=1",
        "postalCode=10117",
        "city=Berlin",
      ])
    );
  });
});

describe("geocoder error handling", () => {
  it("HERE answers a failed request with an empty FeatureCollection like the other providers", async () => {
    useStubs();
    stubs.here.respondWith({ status: 400, body: { error: "bad request" } });
    stubs.nominatim.respondWith({
      status: 400,
      body: { error: "bad request" },
    });
    const here = await new geo.GeoCoderHere().query(ADDRESS, "import");
    const nominatim = await new geo.GeoCoderNominatim().query(
      ADDRESS,
      "import"
    );
    expect(nominatim).toEqual({ type: "FeatureCollection", features: [] });
    expect(here).toEqual({ type: "FeatureCollection", features: [] });
  });

  it("a 4xx answer from HERE is logged as an error", async () => {
    useStubs();
    stubs.here.respondWith({ status: 403, body: { error: "forbidden" } });
    const error = vi
      .spyOn(logging.logger, "error")
      .mockImplementation(
        (() => logging.logger) as unknown as typeof logging.logger.error
      );
    vi.spyOn(logging.logger, "debug").mockImplementation(
      (() => logging.logger) as unknown as typeof logging.logger.error
    );
    await new geo.GeoCoderHere().query(ADDRESS, "import");
    expect(stubs.here.requests).toHaveLength(1);
    expect(error.mock.calls.some(logged403)).toBe(true);
  });

  it("a 4xx answer from Photon is logged as an error", async () => {
    useStubs();
    stubs.komoot.respondWith({ status: 403, body: { error: "forbidden" } });
    const error = vi
      .spyOn(logging.logger, "error")
      .mockImplementation(
        (() => logging.logger) as unknown as typeof logging.logger.error
      );
    vi.spyOn(logging.logger, "debug").mockImplementation(
      (() => logging.logger) as unknown as typeof logging.logger.error
    );
    await new geo.GeoCoderKomoot().query(ADDRESS, await apiPrisma(), {
      lat: 52.5,
      lng: 13.4,
    });
    expect(stubs.komoot.requests).toHaveLength(1);
    expect(error.mock.calls.some(logged403)).toBe(true);
  });

  it("a 4xx answer from Nominatim is logged as an error", async () => {
    useStubs();
    stubs.nominatim.respondWith({ status: 403, body: { error: "forbidden" } });
    const error = vi
      .spyOn(logging.logger, "error")
      .mockImplementation(
        (() => logging.logger) as unknown as typeof logging.logger.error
      );
    vi.spyOn(logging.logger, "warn").mockImplementation(
      (() => logging.logger) as unknown as typeof logging.logger.error
    );
    vi.spyOn(logging.logger, "debug").mockImplementation(
      (() => logging.logger) as unknown as typeof logging.logger.error
    );
    await new geo.GeoCoderNominatim().query(ADDRESS, "import");
    expect(error.mock.calls.some(logged403)).toBe(true);
  });
});
