/**
 * Slug uniqueness across languages: `event(slug)` searches the German and the English
 * slug column, so a slug must not be used in either language by another record
 * (owner default: detect a collision between DE and EN).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { createPayload, eventCreateMutationGQL, eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";

describe("event slugs across languages", () => {
  it("a new event with another event's German slug is rejected", async () => {
    const api = await startTestApi();
    await getFactories().event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(eventCreateMutationGQL, { data: createPayload({ ownerId: getBaseline().users.editor.id, slugDe: "jazznacht" }) }, { as: editor });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await testDb().event.count()).toBe(1);
  });

  it("[BUG] KB-305 a new event whose German slug is another event's English slug is rejected", async () => {
    const api = await startTestApi();
    await getFactories().event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(eventCreateMutationGQL, { data: createPayload({ ownerId: getBaseline().users.editor.id, slugDe: "jazz-night" }) }, { as: editor });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await testDb().event.count()).toBe(1);
  });

  it("[BUG] KB-305 an update that sets the English slug to another event's German slug is rejected", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const other = await f.event({ slug: { de: "orgel", en: "organ" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      eventUpdateMutationGQL,
      { id: other.id, data: updatePayload({ ...(await formStateOf(other.id)), slug: { de: "orgel", en: "jazznacht" } }) },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect((await testDb().event.findUnique({ where: { id: other.id } }))?.slug_en).toBe("organ");
  });
});
