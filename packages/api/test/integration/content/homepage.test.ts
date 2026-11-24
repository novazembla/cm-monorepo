/**
 * `homepage` query: highlights and the mission statement page from the homepage settings.
 * Settings rows are stored as the admin settings form stores them (`value: { json }`).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { connectLocationTerms, contentPage, contentSetting } from "./helpers";

const HOMEPAGE =
  "query { homepage { highlights missionStatementPage missionStatement } }";

/** A published location with one term of the "type of institution" taxonomy, mapped in the settings. */
async function locationHighlight() {
  const f = getFactories();
  const tax = await f.taxonomy({
    name: "Art der Einrichtung",
    modules: ["location"],
    terms: [{ name: "Museum", nameEn: "Museum" }],
  });
  const base = getBaseline();
  await testDb().setting.update({
    where: { key: "taxMapping" },
    data: {
      value: {
        json: {
          eventType: String(base.eventType.taxonomyId),
          typeOfInstitution: String(tax.id),
        },
      },
    },
  });
  const loc = await f.location({ title: "Stadtmuseum" });
  await connectLocationTerms(loc.id, [tax.terms[0].id]);
  await contentSetting("homepage", "highlights", [
    { type: "location", id: loc.id, item: { id: loc.id } },
  ]);
  return { loc, term: tax.terms[0] };
}

describe("homepage", () => {
  it("returns a published mission statement page and the location highlight", async () => {
    const api = await startTestApi();
    const { loc } = await locationHighlight();
    const page = await contentPage({ title: "Leitbild" });
    await contentSetting("homepage", "missionStatementPage", { id: page.id });

    const res = await api.gql(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    expect(res.data?.homepage?.missionStatementPage).toMatchObject({
      id: page.id,
      title: { de: "Leitbild", en: "Leitbild" },
    });
    expect(res.data?.homepage?.highlights).toEqual([
      expect.objectContaining({ id: loc.id, type: "location" }),
    ]);
  });

  it("[BUG] F8 a missing mission statement page leaves it out and still returns the homepage", async () => {
    const api = await startTestApi();
    const { loc } = await locationHighlight();
    await contentSetting("homepage", "missionStatementPage", { id: 999999 });

    const res = await api.gql(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    expect(res.data?.homepage?.missionStatementPage ?? null).toBeNull();
    expect(res.data?.homepage?.highlights).toEqual([
      expect.objectContaining({ id: loc.id, type: "location" }),
    ]);
  });

  it("[BUG] F8 a location highlight lists the location's term of the type-of-institution taxonomy", async () => {
    const api = await startTestApi();
    const { loc, term } = await locationHighlight();

    const res = await api.gql(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    const highlight = res.data?.homepage?.highlights?.find(
      (h: { id: number }) => h.id === loc.id
    );
    expect(highlight?.terms).toEqual([
      {
        id: term.id,
        name: { de: "Museum", en: "Museum" },
        slug: expect.any(Object),
      },
    ]);
  });
});
