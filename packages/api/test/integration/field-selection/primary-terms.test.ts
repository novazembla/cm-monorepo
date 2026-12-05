/**
 * `primaryTerms` selected on its own on an event (single and list) and on a location (single).
 * A query that names `primaryTerms` without `terms` still answers them, with the taxonomy id.
 */
import type { ListData } from "./types";
import { expectData, expectFound } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { sortedIds, twoTerms } from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe("primaryTerms alone", () => {
  it("event(id) answers the primary terms when only they are selected", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const event = await getFactories().event({
      termIds: ids,
      primaryTermIds: [ids[0]],
    });

    const res = await api.gql<{
      event?: { primaryTerms?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { event(id: $id) { primaryTerms { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.event?.primaryTerms)).toEqual([ids[0]]);
  });

  it("events answers the primary terms of each event when only they are selected", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const event = await getFactories().event({
      termIds: ids,
      primaryTermIds: [ids[0]],
    });

    const res = await api.gql(
      "query { events { events { id primaryTerms { id } } } }",
      {},
      as
    );
    const resData =
      expectData<
        ListData<"events", { id: number; primaryTerms: { id: number }[] }>
      >(res);

    expect(res.errors).toBeUndefined();
    const item = expectFound(
      resData.events.events.find((e: { id: number }) => e.id === event.id),
      "item"
    );
    expect(sortedIds(item.primaryTerms)).toEqual([ids[0]]);
  });

  it("location(id) answers the primary terms when only they are selected", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({
      terms: ids,
      primaryTerms: [ids[0]],
    });

    const res = await api.gql<{
      location?: { primaryTerms?: { id: number }[] } | null;
    }>(
      "query ($id: Int!) { location(id: $id) { primaryTerms { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.location?.primaryTerms)).toEqual([ids[0]]);
  });
});

describe("primaryTerms of the location of a tour stop", () => {
  it("tour(id) answers the taxonomy id of the primary terms of a stop's location", async () => {
    const { api, as } = await asEditor();
    const { taxonomy, ids } = await twoTerms();
    const f = getFactories();
    const location = await f.location({
      terms: ids,
      primaryTerms: [ids[0]],
    });
    const tour = await f.tour();
    await f.tourStop({
      tourId: tour.id,
      locationId: location.id,
      ownerFromTour: true,
      number: 1,
    });

    const res = await api.gql<{
      tour?: {
        tourStops?: { location?: { primaryTerms?: unknown } | null }[];
      } | null;
    }>(
      `query ($id: Int!) {
        tour(id: $id) {
          tourStops { location { primaryTerms { id taxonomyId } } }
        }
      }`,
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.tour?.tourStops?.[0]?.location?.primaryTerms).toEqual([
      { id: ids[0], taxonomyId: taxonomy.id },
    ]);
  });
});
