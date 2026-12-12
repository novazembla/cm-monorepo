/**
 * Single reads (`tour`, `tourStopRead`, `event`, `location`, `page`): a relation that is the only
 * thing a query selects is still loaded. The resolvers decide what to load from the fields the
 * query names, so each relation is asked for on its own, one per query.
 *
 * Already pinned elsewhere, not repeated here:
 * - `term(id)` with `taxonomy`: content/taxonomy-term-api.test.ts › reading taxonomies and terms › term(id) answers the term with its taxonomy
 * - `taxonomy(id)` with `modules`: content/taxonomy-term-api.test.ts › reading taxonomies and terms › taxonomy(id) answers the taxonomy with its modules
 * - `primaryTerms` on its own: primary-terms.test.ts (own file, see there)
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import {
  eventHeroImageId,
  sortedIds,
  tourWithStops,
  twoTerms,
} from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe("tour(id): one relation per query", () => {
  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const { tour, heroImageId } = await tourWithStops();

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { heroImage { id } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tour: { heroImage: { id: heroImageId } } });
  });

  it("tourStops alone answers the stops in the order of their numbers, each with its location", async () => {
    const { api, as } = await asEditor();
    const { tour, stops, location } = await tourWithStops(3);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { tourStops { id number location { id } } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: {
        tourStops: stops.map((id, k) => ({
          id,
          number: k + 1,
          location: { id: location.id },
        })),
      },
    });
  });

  it("tourStopCount alone answers the number of stops", async () => {
    const { api, as } = await asEditor();
    const { tour } = await tourWithStops(3);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { tourStopCount } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tour: { tourStopCount: 3 } });
  });
});

describe("tourStopRead(id): one relation per query", () => {
  async function stopWithEverything() {
    const f = getFactories();
    const location = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: location.id,
      ownerFromTour: true,
      number: 1,
      heroImage: true,
      images: 2,
    });
    return { tour, location, stop };
  }

  it("tour alone answers the tour", async () => {
    const { api, as } = await asEditor();
    const { tour, stop } = await stopWithEverything();

    const res = await api.gql(
      "query ($id: Int!) { tourStopRead(id: $id) { tour { id } } }",
      { id: stop.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tourStopRead: { tour: { id: tour.id } } });
  });

  it("location alone answers the location", async () => {
    const { api, as } = await asEditor();
    const { location, stop } = await stopWithEverything();

    const res = await api.gql(
      "query ($id: Int!) { tourStopRead(id: $id) { location { id } } }",
      { id: stop.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tourStopRead: { location: { id: location.id } },
    });
  });

  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const { stop } = await stopWithEverything();

    const res = await api.gql(
      "query ($id: Int!) { tourStopRead(id: $id) { heroImage { id } } }",
      { id: stop.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tourStopRead: { heroImage: { id: stop.heroImage?.id } },
    });
  });

  it("images alone answers the gallery images", async () => {
    const { api, as } = await asEditor();
    const { stop } = await stopWithEverything();

    const res = await api.gql<{
      tourStopRead?: { images?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { tourStopRead(id: $id) { images { id } } }",
      { id: stop.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.tourStopRead?.images)).toEqual(
      sortedIds(stop.images)
    );
    expect(res.data?.tourStopRead?.images).toHaveLength(2);
  });
});

describe("event(id): one relation per query", () => {
  it("terms alone answers the terms", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const event = await getFactories().event({ termIds: ids });

    const res = await api.gql<{ event?: { terms?: { id: number }[] } | null }>(
      "query ($id: Int!) { event(id: $id) { terms { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.event?.terms)).toEqual(ids);
  });

  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ heroImage: true });

    const res = await api.gql(
      "query ($id: Int!) { event(id: $id) { heroImage { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      event: { heroImage: { id: await eventHeroImageId(event.id) } },
    });
  });

  it("dates alone answers the dates", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ dates: 2 });

    const res = await api.gql<{ event?: { dates?: unknown[] } | null }>(
      "query ($id: Int!) { event(id: $id) { dates { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.event?.dates).toHaveLength(2);
  });

  it("locations alone answers the locations", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    const locations = [await f.location(), await f.location()];
    const event = await f.event({ locationIds: locations.map((l) => l.id) });

    const res = await api.gql<{
      event?: { locations?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { event(id: $id) { locations { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.event?.locations)).toEqual(sortedIds(locations));
  });

  it("images alone answers the gallery images", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ images: 2 });

    const res = await api.gql<{
      event?: { images?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { event(id: $id) { images { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.event?.images)).toEqual(sortedIds(event.images));
    expect(res.data?.event?.images).toHaveLength(2);
  });
});

describe("location(id): one relation per query", () => {
  it("terms alone answers the terms", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({ terms: ids });

    const res = await api.gql<{
      location?: { terms?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { location(id: $id) { terms { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.location?.terms)).toEqual(ids);
  });

  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const location = await getFactories().location({ heroImage: true });

    const res = await api.gql(
      "query ($id: Int!) { location(id: $id) { heroImage { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      location: { heroImage: { id: location.heroImage?.id } },
    });
  });

  it("events alone answers the upcoming events at the location", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    const location = await f.location();
    const events = [
      await f.event({ locationIds: [location.id] }),
      await f.event({ locationIds: [location.id] }),
    ];

    const res = await api.gql<{
      location?: { events?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { location(id: $id) { events { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.location?.events)).toEqual(sortedIds(events));
  });

  it("images alone answers the gallery images", async () => {
    const { api, as } = await asEditor();
    const location = await getFactories().location({ images: 2 });

    const res = await api.gql<{
      location?: { images?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { location(id: $id) { images { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.location?.images)).toEqual(
      sortedIds(location.images)
    );
    expect(res.data?.location?.images).toHaveLength(2);
  });
});

describe("page(id): one relation per query", () => {
  it("heroImage alone answers the hero image", async () => {
    const { api, as } = await asEditor();
    const page = await getFactories().page({ heroImage: true });

    const res = await api.gql(
      "query ($id: Int!) { page(id: $id) { heroImage { id } } }",
      { id: page.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      page: { heroImage: { id: page.heroImage?.id } },
    });
  });
});
