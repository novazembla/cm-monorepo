/**
 * The map point of a location in the two public lists that carry one: `GET /geojson` and the
 * `quickSearch` location items (the public site's search box). A location without coordinates is
 * left out of both; one with coordinates keeps its point.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { expectFound } from "../../support/graphql-result";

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

type Api = Awaited<ReturnType<typeof startTestApi>>;

/** The ids and points the list answers for locations whose title contains the word. */
const listings: Array<
  [string, (api: Api, word: string) => Promise<Array<[number, number, number]>>]
> = [
  [
    "/geojson",
    async (api, word) => {
      const res = await fetch(
        `${api.url}/geojson?s=${encodeURIComponent(word)}`
      );
      expect(res.status).toBe(200);
      const features = (await res.json()).features as {
        geometry: { coordinates: number[] };
        properties: { id: string };
      }[];
      return features.map((f) => [
        Number(f.properties.id.replace("loc-", "")),
        f.geometry.coordinates[1],
        f.geometry.coordinates[0],
      ]);
    },
  ],
  [
    "quickSearch",
    async (api, word) => {
      const res = await api.gql<{
        quickSearch: { module: string; items: Item[] }[];
      }>(QUICK_SEARCH_LOCATIONS, {
        search: word,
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
      return items.map((i) => {
        const point = expectFound(i.geopoint, "location geopoint");
        return [
          i.id,
          expectFound(point.lat, "geopoint lat"),
          expectFound(point.lng, "geopoint lng"),
        ];
      });
    },
  ],
];

describe("locations without coordinates in the public map lists", () => {
  it.each(listings)(
    "%s leaves out a published location without coordinates and lists one with coordinates (L-A48, L-A49)",
    async (_name, list) => {
      const api = await startTestApi();
      const f = getFactories();
      const withPoint = await f.location({
        title: "Nullpunkthaus Eins",
        lat: 52.5,
        lng: 13.4,
      });
      await f.location({ title: "Nullpunkthaus Zwei", lat: null, lng: null });

      expect(await list(api, "nullpunkthaus")).toEqual([
        [withPoint.id, 52.5, 13.4],
      ]);
    }
  );
});
