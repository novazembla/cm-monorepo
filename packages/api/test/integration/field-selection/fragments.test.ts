/**
 * Fragments: the fields a query names inside named fragments and inline fragments count as selected.
 * Lists: a fragment on the result type (`<X>QueryResult`), the count and the list split across two
 * fragments, a fragment on the item type. Single reads: inline fragments (`... on Tour`) and a named
 * fragment on the item type.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { LIST_KINDS } from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe.each(LIST_KINDS)(
  "$name: fragments on the result and on the item",
  (kind) => {
    const expected = (record: { id: number; heroImageId: number }) => ({
      [kind.root]: {
        totalCount: 1,
        [kind.list]: [{ id: record.id, heroImage: { id: record.heroImageId } }],
      },
    });

    it(`a named fragment on ${kind.result} holds the count and the list`, async () => {
      const { api, as } = await asEditor();
      const record = await kind.seed();

      const res = await api.gql(
        `query { ${kind.root} { ...R } }
       fragment R on ${kind.result} { totalCount ${kind.list} { id heroImage { id } } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual(expected(record));
    });

    it(`the count and the list in two fragments on ${kind.result}, the relation in a fragment on ${kind.item}`, async () => {
      const { api, as } = await asEditor();
      const record = await kind.seed();

      const res = await api.gql(
        `query { ${kind.root} { ...Count ...List } }
       fragment Count on ${kind.result} { totalCount }
       fragment List on ${kind.result} { ${kind.list} { id ...Item } }
       fragment Item on ${kind.item} { heroImage { id } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual(expected(record));
    });

    it(`an inline fragment on ${kind.result} holds the count and the list`, async () => {
      const { api, as } = await asEditor();
      const record = await kind.seed();

      const res = await api.gql(
        `query { ${kind.root} { ... on ${kind.result} { totalCount ${kind.list} { id heroImage { id } } } } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual(expected(record));
    });

    it(`the count alone in a fragment answers the count`, async () => {
      const { api, as } = await asEditor();
      await kind.seed();

      const res = await api.gql(
        `query { ${kind.root} { ...Count } } fragment Count on ${kind.result} { totalCount }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({ [kind.root]: { totalCount: 1 } });
    });
  }
);

describe("single reads: inline fragments", () => {
  it("tour: `... on Tour` holds the hero image", async () => {
    const { api, as } = await asEditor();
    const tour = await getFactories().tour({ heroImage: true });

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { ... on Tour { heroImage { id } } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: { heroImage: { id: tour.heroImage?.id } },
    });
  });

  it("tour: a named fragment on Tour holds the stops and their count", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    const location = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: location.id,
      ownerFromTour: true,
      number: 1,
    });

    const res = await api.gql(
      `query ($id: Int!) { tour(id: $id) { ...T } }
       fragment T on Tour { tourStopCount tourStops { id } }`,
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: { tourStopCount: 1, tourStops: [{ id: stop.id }] },
    });
  });

  it("tourStopRead: `... on TourStop` holds the location", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    const location = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: location.id,
      ownerFromTour: true,
      number: 1,
    });

    const res = await api.gql(
      "query ($id: Int!) { tourStopRead(id: $id) { ... on TourStop { location { id } } } }",
      { id: stop.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tourStopRead: { location: { id: location.id } },
    });
  });

  it("term: `... on Term` holds the taxonomy", async () => {
    const { api, as } = await asEditor();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["Kinder"],
    });

    const res = await api.gql(
      "query ($id: Int!) { term(id: $id) { ... on Term { taxonomy { id } } } }",
      { id: tax.terms[0].id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ term: { taxonomy: { id: tax.id } } });
  });

  it("taxonomy: `... on Taxonomy` holds the modules", async () => {
    const { api, as } = await asEditor();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["location"],
      terms: [],
    });

    const res = await api.gql(
      "query ($id: Int!) { taxonomy(id: $id) { ... on Taxonomy { modules { key } } } }",
      { id: tax.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ taxonomy: { modules: [{ key: "location" }] } });
  });
});
