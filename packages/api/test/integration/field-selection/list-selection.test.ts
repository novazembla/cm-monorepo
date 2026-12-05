/**
 * List reads (`tours`, `events`, `locations`, `pages`, `taxonomies`): a relation of the items that
 * is the only thing a query selects is still loaded, one relation per query. `taxonomies` is asked
 * for `termCount` alone, `terms` alone and neither.
 *
 * Not pinned here: `events` and `images` of a location item and the relations that only the single
 * reads load (see the report of the step).
 */
import type { ListData } from "./types";
import { expectData, expectFound } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { eventHeroImageId, sortedIds, twoTerms } from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe("tours: one relation of the items per query", () => {
  async function twoTours() {
    const f = getFactories();
    const loc = await f.location();
    const tours = [await f.tour({ heroImage: true }), await f.tour()];
    const stops: Record<number, number[]> = {
      [tours[0].id]: [],
      [tours[1].id]: [],
    };
    for (const [k, tour] of tours.entries())
      for (let n = 1; n <= k + 1; n += 1)
        stops[tour.id].push(
          (
            await f.tourStop({
              tourId: tour.id,
              locationId: loc.id,
              ownerFromTour: true,
              number: n,
            })
          ).id
        );
    return { tours, stops, loc };
  }

  it("heroImage alone answers the hero image of each tour", async () => {
    const { api, as } = await asEditor();
    const { tours } = await twoTours();

    const res = await api.gql(
      "query { tours { tours { id heroImage { id } } } }",
      {},
      as
    );
    const resData =
      expectData<ListData<"tours", { id: number; heroImage: unknown }>>(res);

    expect(res.errors).toBeUndefined();
    const byId = Object.fromEntries(
      resData.tours.tours.map((t: { id: number; heroImage: unknown }) => [
        t.id,
        t.heroImage,
      ])
    );
    expect(byId[tours[0].id]).toEqual({ id: tours[0].heroImage?.id });
    expect(byId[tours[1].id]).toBeNull();
  });

  it("tourStops alone answers the stops of each tour with their location", async () => {
    const { api, as } = await asEditor();
    const { tours, stops, loc } = await twoTours();

    const res = await api.gql(
      "query { tours { tours { id tourStops { id location { id } } } } }",
      {},
      as
    );
    const resData =
      expectData<
        ListData<
          "tours",
          { id: number; tourStops: { id: number; location: unknown }[] }
        >
      >(res);

    expect(res.errors).toBeUndefined();
    for (const tour of tours) {
      const item = expectFound(
        resData.tours.tours.find((t: { id: number }) => t.id === tour.id),
        "item"
      );
      expect(sortedIds(item.tourStops)).toEqual(stops[tour.id]);
      for (const stop of item.tourStops)
        expect(stop.location).toEqual({ id: loc.id });
    }
  });

  it("tourStopCount alone answers the number of stops of each tour", async () => {
    const { api, as } = await asEditor();
    const { tours } = await twoTours();

    const res = await api.gql(
      "query { tours { tours { id tourStopCount } } }",
      {},
      as
    );
    const resData =
      expectData<ListData<"tours", { id: number; tourStopCount: number }>>(res);

    expect(res.errors).toBeUndefined();
    const counts = Object.fromEntries(
      resData.tours.tours.map((t: { id: number; tourStopCount: number }) => [
        t.id,
        t.tourStopCount,
      ])
    );
    expect(counts).toEqual({ [tours[0].id]: 1, [tours[1].id]: 2 });
  });
});

describe("events: one relation of the items per query", () => {
  it("terms alone answers the terms of each event", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const event = await getFactories().event({ termIds: ids });

    const res = await api.gql(
      "query { events { events { id terms { id } } } }",
      {},
      as
    );
    const resData =
      expectData<ListData<"events", { id: number; terms: { id: number }[] }>>(
        res
      );

    expect(res.errors).toBeUndefined();
    const item = expectFound(
      resData.events.events.find((e: { id: number }) => e.id === event.id),
      "item"
    );
    expect(sortedIds(item.terms)).toEqual(ids);
  });

  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ heroImage: true });

    const res = await api.gql(
      "query { events { events { id heroImage { id } } } }",
      {},
      as
    );
    const resData = expectData<ListData<"events">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.events.events).toEqual([
      { id: event.id, heroImage: { id: await eventHeroImageId(event.id) } },
    ]);
  });

  it("dates alone answers the dates", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ dates: 3 });

    const res = await api.gql(
      "query { events { events { id dates { id } } } }",
      {},
      as
    );
    const resData = expectData<ListData<"events", { dates: unknown[] }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.events.events).toHaveLength(1);
    expect(resData.events.events[0].id).toBe(event.id);
    expect(resData.events.events[0].dates).toHaveLength(3);
  });

  it("locations alone answers the locations", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    const locations = [await f.location(), await f.location()];
    await f.event({ locationIds: locations.map((l) => l.id) });

    const res = await api.gql(
      "query { events { events { id locations { id } } } }",
      {},
      as
    );
    const resData =
      expectData<ListData<"events", { locations: { id: number }[] }>>(res);

    expect(res.errors).toBeUndefined();
    expect(sortedIds(resData.events.events[0].locations)).toEqual(
      sortedIds(locations)
    );
  });
});

describe("locations: one relation of the items per query", () => {
  it("terms alone answers the terms of each location", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({ terms: ids });

    const res = await api.gql(
      "query { locations { locations { id terms { id } } } }",
      {},
      as
    );
    const resData =
      expectData<
        ListData<"locations", { id: number; terms: { id: number }[] }>
      >(res);

    expect(res.errors).toBeUndefined();
    const item = expectFound(
      resData.locations.locations.find(
        (l: { id: number }) => l.id === location.id
      ),
      "item"
    );
    expect(sortedIds(item.terms)).toEqual(ids);
  });

  it("primaryTerms alone answers the primary terms of each location", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({
      terms: ids,
      primaryTerms: [ids[0]],
    });

    const res = await api.gql(
      "query { locations { locations { id primaryTerms { id } } } }",
      {},
      as
    );
    const resData =
      expectData<
        ListData<"locations", { id: number; primaryTerms: { id: number }[] }>
      >(res);

    expect(res.errors).toBeUndefined();
    const item = expectFound(
      resData.locations.locations.find(
        (l: { id: number }) => l.id === location.id
      ),
      "item"
    );
    expect(sortedIds(item.primaryTerms)).toEqual([ids[0]]);
  });

  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const location = await getFactories().location({ heroImage: true });

    const res = await api.gql(
      "query { locations { locations { id heroImage { id } } } }",
      {},
      as
    );
    const resData = expectData<ListData<"locations", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    const item = expectFound(
      resData.locations.locations.find(
        (l: { id: number }) => l.id === location.id
      ),
      "item"
    );
    expect(item.heroImage).toEqual({ id: location.heroImage?.id });
  });
});

describe("pages: one relation of the items per query", () => {
  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const page = await getFactories().page({ heroImage: true });

    const res = await api.gql(
      "query ($where: JSON) { pages(where: $where) { pages { id heroImage { id } } } }",
      { where: { id: page.id } },
      as
    );
    const resData = expectData<ListData<"pages">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.pages.pages).toEqual([
      { id: page.id, heroImage: { id: page.heroImage?.id } },
    ]);
  });
});

describe("taxonomies: termCount and terms of the items", () => {
  async function taxonomyWithTerms() {
    return getFactories().taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      modules: ["event"],
      terms: ["Kinder", "Senioren", "Familien"],
    });
  }
  const QUERY = (selection: string) =>
    `query ($where: JSON) { taxonomies(where: $where) { taxonomies { id ${selection} } } }`;

  it("termCount alone answers the number of terms", async () => {
    const api = await startTestApi();
    const tax = await taxonomyWithTerms();

    const res = await api.gql(QUERY("termCount"), { where: { id: tax.id } });
    const resData = expectData<ListData<"taxonomies">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies.taxonomies).toEqual([
      { id: tax.id, termCount: 3 },
    ]);
  });

  it("terms alone answers the terms", async () => {
    const api = await startTestApi();
    const tax = await taxonomyWithTerms();

    const res = await api.gql(QUERY("terms { id }"), { where: { id: tax.id } });
    const resData =
      expectData<
        ListData<"taxonomies", { id: number; terms: { id: number }[] }>
      >(res);

    expect(res.errors).toBeUndefined();
    const [item] = resData.taxonomies.taxonomies;
    expect(item.id).toBe(tax.id);
    expect(sortedIds(item.terms)).toEqual(sortedIds(tax.terms));
  });

  it("neither selected answers neither: no terms, no count in the answer", async () => {
    const api = await startTestApi();
    const tax = await taxonomyWithTerms();

    const res = await api.gql(QUERY("name"), { where: { id: tax.id } });
    const resData = expectData<ListData<"taxonomies">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies.taxonomies).toEqual([
      { id: tax.id, name: { de: "Zielgruppe", en: "Audience" } },
    ]);
  });
});
