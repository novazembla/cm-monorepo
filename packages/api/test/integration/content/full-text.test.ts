/**
 * The search text (`fullText`) of locations, tours and pages after an update that does
 * not send every searchable field: it must still reflect the stored columns, so the
 * admin search keeps finding the record by a word of an unchanged field.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { contentPage, contentTour } from "./helpers";

const ml = (s: string) => ({ de: s, en: s });
const WORD = "Zauberflötenabend";
const editorId = async () => getBaseline().users.editor.id;

describe("fullText after an update without metaDesc", () => {
  it("[BUG] KB-315 a location update without metaDesc keeps the stored metaDesc words in fullText", async () => {
    const api = await startTestApi();
    const { id } = await getFactories().location({ title: "Hof" });
    const row = await testDb().location.update({
      where: { id },
      data: { metaDesc_de: WORD, fullText: ` Hof Hof location-1 location-1-en ${WORD}` },
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }",
      { id, data: { title: ml("Hof neu"), slug: { de: row.slug_de, en: row.slug_en }, status: PublishStatus.PUBLISHED, owner: { connect: { id: await editorId() } } } },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const after = await testDb().location.findUnique({ where: { id } });
    expect(after?.metaDesc_de).toBe(WORD);
    expect(after?.fullText ?? "").toContain(WORD);
  });

  it("[BUG] KB-316 a tour update without metaDesc keeps the stored metaDesc words in fullText", async () => {
    const api = await startTestApi();
    const t = await contentTour({ title: "Rundgang" });
    await testDb().tour.update({ where: { id: t.id }, data: { metaDesc_de: WORD, fullText: ` Rundgang ${WORD}` } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      "mutation ($id: Int!, $data: TourUpsertInput!) { tourUpdate(id: $id, data: $data) { id } }",
      {
        id: t.id,
        data: {
          title: ml("Rundgang neu"),
          slug: t.slug,
          duration: ml(""),
          distance: ml(""),
          teaser: ml(""),
          description: ml(""),
          path: {},
          status: PublishStatus.PUBLISHED,
          orderNumber: 1,
          owner: { connect: { id: await editorId() } },
        },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const after = await testDb().tour.findUnique({ where: { id: t.id } });
    expect(after?.metaDesc_de).toBe(WORD);
    expect(after?.fullText ?? "").toContain(WORD);
  });

  it("[BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText", async () => {
    const api = await startTestApi();
    const p = await contentPage({ title: "Impressum" });
    await testDb().page.update({ where: { id: p.id }, data: { metaDesc_de: WORD, fullText: ` Impressum ${WORD}` } });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      "mutation ($id: Int!, $data: PageUpsertInput!) { pageUpdate(id: $id, data: $data) { id } }",
      {
        id: p.id,
        data: { title: ml("Impressum neu"), slug: p.slug, intro: ml(""), content: ml(""), status: PublishStatus.PUBLISHED, owner: { connect: { id: await editorId() } } },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const after = await testDb().page.findUnique({ where: { id: p.id } });
    expect(after?.metaDesc_de).toBe(WORD);
    expect(after?.fullText ?? "").toContain(WORD);
  });
});
