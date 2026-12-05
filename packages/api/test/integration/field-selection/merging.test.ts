/**
 * The same field selected twice in one selection set is merged into one answer with the relations
 * of both loaded, and `__typename` alone at every level answers without an error and without
 * loading anything.
 */
import type { ListData, OneData, Row } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { sortedIds, tourWithStops } from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe("the same field twice in one selection set", () => {
  it("tours { tours { id } tours { title tourStops { id } } } merges both and loads the stops", async () => {
    const { api, as } = await asEditor();
    const { tour, stops } = await tourWithStops(2);

    const res = await api.gql(
      "query { tours { tours { id } tours { title tourStops { id } } } }",
      {},
      as
    );
    const resData =
      expectData<
        ListData<"tours", { id: number; tourStops: { id: number }[] }>
      >(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tours.tours).toHaveLength(1);
    const [item] = resData.tours.tours;
    expect(item.id).toBe(tour.id);
    expect(item.title).toEqual({
      de: expect.any(String),
      en: expect.any(String),
    });
    expect(sortedIds(item.tourStops)).toEqual(stops);
  });

  it("totalCount twice answers the count once", async () => {
    const { api, as } = await asEditor();
    await tourWithStops(1);

    const res = await api.gql(
      "query { tours { totalCount totalCount } }",
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tours: { totalCount: 1 } });
  });

  it("tour(id) with tourStops selected twice with different fields merges the fields and loads the stops", async () => {
    const { api, as } = await asEditor();
    const { tour, stops } = await tourWithStops(2);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { tourStops { id } tourStops { number } heroImage { id } } }",
      { id: tour.id },
      as
    );
    const resData = expectData<OneData<"tour", { tourStops: Row[] }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tour.tourStops).toEqual(
      stops.map((id, k) => ({ id, number: k + 1 }))
    );
    expect(resData.tour.heroImage).toEqual({ id: expect.any(Number) });
  });

  it("the relation in two different fragments on the item is merged and loaded", async () => {
    const { api, as } = await asEditor();
    const { stops, heroImageId } = await tourWithStops(2);

    const res = await api.gql(
      `query { tours { tours { ...A ...B } } }
       fragment A on Tour { tourStops { id } }
       fragment B on Tour { heroImage { id } tourStopCount }`,
      {},
      as
    );
    const resData =
      expectData<
        ListData<
          "tours",
          { tourStops: { id: number }[]; tourStopCount: number }
        >
      >(res);

    expect(res.errors).toBeUndefined();
    const [item] = resData.tours.tours;
    expect(sortedIds(item.tourStops)).toEqual(stops);
    expect(item.heroImage).toEqual({ id: heroImageId });
    expect(item.tourStopCount).toBe(2);
  });
});

describe("__typename alone", () => {
  it("tours { __typename } answers the result type", async () => {
    const { api, as } = await asEditor();
    await tourWithStops(1);

    const res = await api.gql("query { tours { __typename } }", {}, as);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tours: { __typename: "TourQueryResult" } });
  });

  it("tours { tours { __typename } } answers the type of each tour", async () => {
    const { api, as } = await asEditor();
    await tourWithStops(1);

    const res = await api.gql(
      "query { tours { tours { __typename } } }",
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tours: { tours: [{ __typename: "Tour" }] } });
  });

  it("tour(id) { __typename } answers the type", async () => {
    const { api, as } = await asEditor();
    const { tour } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { __typename } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tour: { __typename: "Tour" } });
  });

  it("events { __typename } and events { events { __typename } } answer without an error", async () => {
    const { api, as } = await asEditor();

    const res = await api.gql("query { events { __typename } }", {}, as);
    const items = await api.gql(
      "query { events { events { __typename } } }",
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ events: { __typename: "EventQueryResult" } });
    expect(items.errors).toBeUndefined();
    expect(items.data).toEqual({ events: { events: [] } });
  });
});
