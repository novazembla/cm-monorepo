/**
 * `primaryTerms` selected on its own on an event (single and list) and on a location (single).
 * The data layer loads the primary terms together with `terms` there, so a query that names
 * `primaryTerms` without `terms` gets an empty list.
 */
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
  it("[BUG] KB-21202 event(id) answers the primary terms when only they are selected", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const event = await getFactories().event({
      termIds: ids,
      primaryTermIds: [ids[0]],
    });

    const res = await api.gql(
      "query ($id: Int!) { event(id: $id) { primaryTerms { id } } }",
      { id: event.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.event?.primaryTerms)).toEqual([ids[0]]);
  });

  it("[BUG] KB-21202 events answers the primary terms of each event when only they are selected", async () => {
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

    expect(res.errors).toBeUndefined();
    const item = res.data.events.events.find(
      (e: { id: number }) => e.id === event.id
    );
    expect(sortedIds(item.primaryTerms)).toEqual([ids[0]]);
  });

  it("[BUG] KB-21202 location(id) answers the primary terms when only they are selected", async () => {
    const { api, as } = await asEditor();
    const { ids } = await twoTerms();
    const location = await getFactories().location({
      terms: ids,
      primaryTerms: [ids[0]],
    });

    const res = await api.gql(
      "query ($id: Int!) { location(id: $id) { primaryTerms { id } } }",
      { id: location.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(sortedIds(res.data?.location?.primaryTerms)).toEqual([ids[0]]);
  });
});
