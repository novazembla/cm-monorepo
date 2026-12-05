/**
 * Aliases: a field that the query renames answers like the same field without the alias. The
 * resolvers decide what to load from the names of the fields, so an alias on a relation, on
 * `totalCount` or on the list field must not change what is loaded.
 * The plain cases (an alias on a field that decides nothing) pin that aliases keep working.
 */
import type { ListData } from "./types";
import { expectData, expectFound } from "../../support/graphql-result";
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

describe("an alias on a field that decides what is loaded", () => {
  it("an aliased relation on a single read answers like the unaliased one", async () => {
    const { api, as } = await asEditor();
    const { tour, heroImageId } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { h: heroImage { id } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tour: { h: { id: heroImageId } } });
  });

  it("an aliased relation in a list answers like the unaliased one", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({ terms: ids });

    const res = await api.gql(
      "query { locations { locations { id t: terms { id } } } }",
      {},
      as
    );
    const resData =
      expectData<ListData<"locations", { id: number; t: { id: number }[] }>>(
        res
      );

    expect(res.errors).toBeUndefined();
    const item = resData.locations.locations.find(
      (l: { id: number }) => l.id === location.id
    );
    expect(sortedIds(expectFound(item, "location").t)).toEqual(ids);
  });

  it("an aliased totalCount answers the count", async () => {
    const { api, as } = await asEditor();
    const f = getFactories();
    await f.tour();
    await f.tour();

    const res = await api.gql("query { tours { n: totalCount } }", {}, as);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tours: { n: 2 } });
  });

  it("an aliased list field answers the rows", async () => {
    const { api, as } = await asEditor();
    const event = await getFactories().event({ heroImage: true });

    const res = await api.gql(
      "query { events { e: events { id heroImage { id } } } }",
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      events: {
        e: [
          { id: event.id, heroImage: { id: await eventHeroImageId(event.id) } },
        ],
      },
    });
  });
});

describe("an alias on a field that decides nothing", () => {
  it("tour(id) { x: title } answers the title under the alias", async () => {
    const { api, as } = await asEditor();
    const { tour } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { x: title } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: { x: { de: expect.any(String), en: expect.any(String) } },
    });
  });

  it("an alias on a scalar next to the unaliased relation keeps the relation loaded", async () => {
    const { api, as } = await asEditor();
    const { tour, heroImageId } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!) { tour(id: $id) { x: id heroImage { id } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: { x: tour.id, heroImage: { id: heroImageId } },
    });
  });

  it("tours { tours { x: id } } answers the ids under the alias", async () => {
    const { api, as } = await asEditor();
    const { tour } = await tourWithStops(1);

    const res = await api.gql("query { tours { tours { x: id } } }", {}, as);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tours: { tours: [{ x: tour.id }] } });
  });

  it("an alias on the root field answers under the alias and loads the relations", async () => {
    const { api, as } = await asEditor();
    const { tour, heroImageId } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!) { mine: tour(id: $id) { heroImage { id } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ mine: { heroImage: { id: heroImageId } } });
  });
});
