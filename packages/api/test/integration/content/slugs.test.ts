/**
 * Slug uniqueness across languages: `event(slug)` searches the German and the English
 * slug column, so a slug must not be used in either language by another record
 * (owner default: detect a collision between DE and EN).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  createPayload,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "../events/documents";
import { formStateOf } from "../events/helpers";

describe("event slugs across languages", () => {
  it("a new event with another event's German slug is rejected", async () => {
    const api = await startTestApi();
    await getFactories().event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      eventCreateMutationGQL,
      {
        data: createPayload({
          ownerId: getBaseline().users.editor.id,
          slugDe: "jazznacht",
        }),
      },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await testDb().event.count()).toBe(1);
  });

  it("a new event whose German slug is another event's English slug is rejected", async () => {
    const api = await startTestApi();
    await getFactories().event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      eventCreateMutationGQL,
      {
        data: createPayload({
          ownerId: getBaseline().users.editor.id,
          slugDe: "jazz-night",
        }),
      },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await testDb().event.count()).toBe(1);
  });

  it("an update that sets the English slug to another event's German slug is rejected", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const other = await f.event({ slug: { de: "orgel", en: "organ" } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      eventUpdateMutationGQL,
      {
        id: other.id,
        data: updatePayload({
          ...(await formStateOf(other.id)),
          slug: { de: "orgel", en: "jazznacht" },
        }),
      },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      (await testDb().event.findUnique({ where: { id: other.id } }))?.slug_en
    ).toBe("organ");
  });
});

describe("slug error messages", () => {
  it("equal German and English slugs in one record say that the slugs must differ", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const data = {
      ...createPayload({ ownerId: getBaseline().users.editor.id }),
      slug: { de: "gleich", en: "gleich" },
    };

    const res = await api.gql(eventCreateMutationGQL, { data }, { as: editor });
    const msg = res.errors?.[0]?.message ?? "";
    expect(msg).toContain("Slug is not unique in [de,en]");
    expect(msg).toContain("must differ between languages");
  });

  it("a slug that another record uses gives the message without that hint", async () => {
    const api = await startTestApi();
    await getFactories().event({ slug: { de: "jazznacht", en: "jazz-night" } });
    const editor = await api.loginAs("editor");
    const data = {
      ...createPayload({ ownerId: getBaseline().users.editor.id }),
      slug: { de: "jazznacht", en: "anderes" },
    };

    const res = await api.gql(eventCreateMutationGQL, { data }, { as: editor });
    const msg = res.errors?.[0]?.message ?? "";
    expect(msg).toContain("Slug is not unique in [de]");
    expect(msg).not.toContain("must differ");
  });
});

describe("taxonomy slugs across languages", () => {
  it("a taxonomy update whose English slug is another taxonomy's German slug is rejected", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.taxonomy({ name: "Gattung", nameEn: "Genre", terms: [] });
    const own = await f.taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      terms: [],
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      "mutation ($id: Int!, $data: TaxonomyUpsertInput!) { taxonomyUpdate(id: $id, data: $data) { id } }",
      {
        id: own.id,
        data: {
          name: { de: "Zielgruppe", en: "Audience" },
          slug: { de: "zielgruppe", en: "gattung" },
          hasIcons: false,
          hasReducedVisibility: false,
          hasColor: false,
          isRequired: false,
          collectPrimaryTerm: false,
          modules: { set: [] },
        },
      },
      { as: editor }
    );
    expect(res.errors?.[0]?.message ?? "").toContain(
      "Slug is not unique in [en]"
    );
    expect(
      (await testDb().taxonomy.findUnique({ where: { id: own.id } }))?.slug_en
    ).toBe("audience");
  });
});
