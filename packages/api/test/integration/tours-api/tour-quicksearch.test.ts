/**
 * quickSearch tour hits beyond what `regression/content/search-geojson.test.ts` pins (title word,
 * published only): a word only in the teaser, the order of the hits, and the stop count per hit.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { expectData } from "../../support/graphql-result";
import { PublishStatus } from "../../support/factories";

const QUICK_SEARCH_TOURS = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String]) {
    quickSearch(search: $search, lang: $lang, modules: $modules) {
      module
      totalCount
      items { id type title countTourStops }
    }
  }
`;

type Item = { id: number; type: string; countTourStops: number | null };
type Result = { module: string; totalCount: number; items: Item[] };

const tourItems = (data: { quickSearch?: Result[] } | null | undefined) =>
  (data?.quickSearch ?? []).find((r) => r.module === "tour")?.items ?? [];

describe("quickSearch: tours", () => {
  it("a word only in the teaser finds a published tour, not a DRAFT one; tour hits come in orderNumber order (T-A25)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const third = await f.tour({
      title: "Dritter",
      orderNumber: 3,
      teaser: { de: "Wasserturm am Abend" },
    });
    const first = await f.tour({
      title: "Erster",
      orderNumber: 1,
      teaser: { de: "Zum Wasserturm" },
    });
    const second = await f.tour({
      title: "Zweiter",
      orderNumber: 2,
      teaser: { en: "Water tower (Wasserturm)" },
    });
    await f.tour({
      title: "Entwurf",
      orderNumber: 0,
      status: PublishStatus.DRAFT,
      teaser: { de: "Wasserturm" },
    });

    const res = await api.gql<{ quickSearch: Result[] }>(QUICK_SEARCH_TOURS, {
      search: "wasserturm",
      lang: "de",
      modules: ["tour"],
    });
    expect(res.errors).toBeUndefined();
    expect(tourItems(res.data).map((i) => i.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
    expect(
      expectData<{ quickSearch: Result[] }>(res).quickSearch.find(
        (r) => r.module === "tour"
      )?.totalCount
    ).toBe(3);
  });

  it("quickSearch tour items carry countTourStops, the number of the tour's stops (T-A26)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const two = await f.tour({ title: "Kranich Runde", orderNumber: 1 });
    for (let k = 0; k < 2; k++)
      await f.tourStop({
        tourId: two.id,
        locationId: loc.id,
        ownerFromTour: true,
        numberByCount: true,
      });
    const none = await f.tour({ title: "Kranich Leer", orderNumber: 2 });

    const res = await api.gql<{ quickSearch: Result[] }>(QUICK_SEARCH_TOURS, {
      search: "kranich",
      lang: "de",
      modules: ["tour"],
    });
    expect(res.errors).toBeUndefined();
    expect(tourItems(res.data).map((i) => [i.id, i.countTourStops])).toEqual([
      [two.id, 2],
      [none.id, 0],
    ]);
  });
});
