/**
 * The stored search text (`fullText`) never reaches anonymous output: `Page.fullText` is
 * declared but resolves to null; `Term` declares no such field and its output carries none
 * of the stored text.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { contentPage } from "../../content/helpers";

const MARKER = "zz-internal-fulltext-marker";

describe("fullText in anonymous output", () => {
  it("anonymous pages returns fullText: null", async () => {
    const api = await startTestApi();
    const page = await contentPage({ title: "Über uns" });
    await testDb().page.update({
      where: { id: page.id },
      data: { fullText: ` Über uns ${MARKER}` },
    });

    const res = await api.gql<{ pages: { pages: unknown[] } }>(
      "query { pages { totalCount pages { id title fullText } } }"
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.pages?.pages).toEqual([
      {
        id: page.id,
        title: { de: "Über uns", en: "Über uns" },
        fullText: null,
      },
    ]);
    expect(JSON.stringify(res.data)).not.toContain(MARKER);
  });

  it("anonymous terms return none of the stored fullText", async () => {
    const api = await startTestApi();
    const tax = await getFactories().taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik"],
    });
    await testDb().term.updateMany({
      where: { taxonomyId: tax.id },
      data: { fullText: ` Kunst Musik ${MARKER}` },
    });
    await testDb().taxonomy.update({
      where: { id: tax.id },
      data: { fullText: ` Sparte ${MARKER}` },
    });

    const res = await api.gql<{ terms: { terms: { id: number }[] } }>(
      `query ($taxonomyId: Int!) {
        terms(taxonomyId: $taxonomyId) {
          totalCount
          terms { id name slug color colorDark iconKey berlinDeKey hasReducedVisibility taxonomyId createdAt updatedAt taxonomy { id name slug } }
        }
      }`,
      { taxonomyId: tax.id }
    );
    expect(res.errors).toBeUndefined();
    expect(
      (res.data?.terms?.terms ?? []).map((t: { id: number }) => t.id).sort()
    ).toEqual(tax.terms.map((t) => t.id).sort());
    expect(JSON.stringify(res.data)).not.toContain(MARKER);
  });
});
