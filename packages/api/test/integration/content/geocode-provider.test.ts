/**
 * The address search of the admin app (GraphQL `geocode`) and the provider of the site config:
 * `geoCodingProvider.autocomplete` names the geocoder the search must use (`here`, `nominatim`
 * or `komoot`), as `geoCodingProvider.import` does for the location import
 * (`integration/jobs/geocoding.test.ts`).
 *
 * Own file: the first `startTestApi()` call of a file decides the site config, and this file
 * needs a provider other than the one the other `geocode` tests use. Photon (`komoot`) is the
 * configured provider here because it needs no API key. Both providers are loopback stubs.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";

const GEOCODE = "query ($q: String!) { geocode(q: $q) { geojson count } }";

describe("geocode and the configured provider", () => {
  it("[BUG] KB-21721 the address search asks the provider named in geoCodingProvider.autocomplete", async () => {
    const nominatim = await startGeocoderStub("nominatim");
    const komoot = await startGeocoderStub("komoot");
    const api = await startTestApi({
      config: {
        ...geocoderConfig(nominatim, komoot),
        geoCodingProvider: { autocomplete: "komoot", import: "komoot" },
      } as any,
    });

    const res = await api.gql(GEOCODE, { q: "Unter den Linden 1" });

    expect(res.errors).toBeUndefined();
    expect({
      komoot: komoot.requests.length,
      nominatim: nominatim.requests.length,
    }).toEqual({ komoot: 1, nominatim: 0 });
  });
});
