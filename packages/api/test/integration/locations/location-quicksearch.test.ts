/**
 * `quickSearch` (the public site's search box) for locations: the map point of a hit.
 * A location without coordinates is left out, as from the `/geojson` map data.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";

const QUICK_SEARCH_LOCATIONS = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String]) {
    quickSearch(search: $search, lang: $lang, modules: $modules) {
      module
      items {
        id
        geopoint {
          lat
          lng
        }
      }
    }
  }
`;

type Item = {
  id: number;
  geopoint: { lat: number | null; lng: number | null } | null;
};

describe("quickSearch: locations and their map point", () => {
  it("[BUG] KB-9105 quickSearch leaves out a published location without coordinates and lists one with coordinates (L-A49)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const withPoint = await f.location({
      title: "Nullpunkthaus Eins",
      lat: 52.5,
      lng: 13.4,
    });
    await f.location({ title: "Nullpunkthaus Zwei", lat: null, lng: null });

    const res = await api.gql(QUICK_SEARCH_LOCATIONS, {
      search: "nullpunkthaus",
      lang: "de",
      modules: ["location"],
    });

    if (res.errors)
      throw new Error(
        `setup: quickSearch failed: ${JSON.stringify(res.errors)}`
      );
    const items: Item[] = (res.data?.quickSearch ?? []).flatMap(
      (r: { module: string; items: Item[] }) =>
        r.module === "location" ? r.items : []
    );
    expect(items).toEqual([
      { id: withPoint.id, geopoint: { lat: 52.5, lng: 13.4 } },
    ]);
  });
});
