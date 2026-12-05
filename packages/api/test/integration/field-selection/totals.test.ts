/**
 * `totalCount` alone, the list alone, both, and the answer when nothing matches, for the lists
 * that no other test pins this way.
 *
 * Already pinned elsewhere, not repeated here:
 * - `tours`, `events`, `locations`: tours-api/tours-list.test.ts (T-A5), events/events-list.test.ts (E10),
 *   locations/locations-list.test.ts (L-A10)
 * - `images`: images/image-file-api.test.ts › answers only what is selected: the total alone, the images alone
 *   and › uses the configured page size, pages, answers an empty page for no match and accepts taxonomyId
 * - `dataImports`: data-import-export/import-export-api.test.ts › dataImports answers the total alone, an empty page for no match
 * - `dataExports` total alone and list alone: data-import-export/import-export-api.test.ts › dataExports answers the total alone
 * - `pages` and `taxonomies` with no match: content/page-api.test.ts and content/taxonomy-term-api.test.ts
 *   › taxonomies of an empty page answers totalCount 0 and an empty list
 */
import type { ListData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { sortedIds } from "./helpers";

describe("pages: the total and the list are answered independently", () => {
  async function threePages() {
    const f = getFactories();
    return [await f.page(), await f.page(), await f.page()];
  }

  it("totalCount alone answers the count and nothing else", async () => {
    const api = await startTestApi();
    await threePages();

    const res = await api.gql("query { pages { totalCount } }");

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ pages: { totalCount: 3 } });
  });

  it("the list alone answers the pages and nothing else", async () => {
    const api = await startTestApi();
    const pages = await threePages();

    const res = await api.gql("query { pages { pages { id } } }");
    const resData = expectData<ListData<"pages", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(Object.keys(resData.pages)).toEqual(["pages"]);
    expect(sortedIds(resData.pages.pages)).toEqual(sortedIds(pages));
  });

  it("both answer the count and the pages", async () => {
    const api = await startTestApi();
    const pages = await threePages();

    const res = await api.gql("query { pages { totalCount pages { id } } }");
    const resData = expectData<ListData<"pages", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.pages.totalCount).toBe(3);
    expect(sortedIds(resData.pages.pages)).toEqual(sortedIds(pages));
  });
});

describe("terms: the total and the list are answered independently", () => {
  async function taxonomyWithTerms() {
    return getFactories().taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      modules: ["event"],
      terms: ["Kinder", "Senioren", "Familien"],
    });
  }

  it("totalCount alone answers the count and nothing else", async () => {
    const api = await startTestApi();
    const tax = await taxonomyWithTerms();

    const res = await api.gql(
      "query ($taxonomyId: Int!) { terms(taxonomyId: $taxonomyId) { totalCount } }",
      { taxonomyId: tax.id }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ terms: { totalCount: 3 } });
  });

  it("the list alone answers the terms and nothing else", async () => {
    const api = await startTestApi();
    const tax = await taxonomyWithTerms();

    const res = await api.gql(
      "query ($taxonomyId: Int!) { terms(taxonomyId: $taxonomyId) { terms { id } } }",
      { taxonomyId: tax.id }
    );
    const resData = expectData<ListData<"terms", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(Object.keys(resData.terms)).toEqual(["terms"]);
    expect(sortedIds(resData.terms.terms)).toEqual(sortedIds(tax.terms));
  });

  it("a taxonomy without terms answers totalCount 0 and an empty list", async () => {
    const api = await startTestApi();
    const tax = await getFactories().taxonomy({
      name: "Leer",
      modules: ["event"],
      terms: [],
    });

    const res = await api.gql(
      "query ($taxonomyId: Int!) { terms(taxonomyId: $taxonomyId) { totalCount terms { id } } }",
      { taxonomyId: tax.id }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ terms: { totalCount: 0, terms: [] } });
  });
});

describe("taxonomies: the total and the list are answered independently", () => {
  it("totalCount alone answers the count of the matching taxonomies and nothing else", async () => {
    const api = await startTestApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["Kinder"],
    });

    const res = await api.gql(
      "query ($where: JSON) { taxonomies(where: $where) { totalCount } }",
      { where: { id: tax.id } }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ taxonomies: { totalCount: 1 } });
  });

  it("the list alone answers the taxonomies and nothing else", async () => {
    const api = await startTestApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["Kinder"],
    });

    const res = await api.gql(
      "query ($where: JSON) { taxonomies(where: $where) { taxonomies { id } } }",
      { where: { id: tax.id } }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ taxonomies: { taxonomies: [{ id: tax.id }] } });
  });
});

describe("dataExports: nothing matches", () => {
  it("answers totalCount 0 and an empty list", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      `query { dataExports(where: { type: "event", id: 999999 }) { totalCount dataExports { id } } }`,
      {},
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataExports: { totalCount: 0, dataExports: [] },
    });
  });
});

describe("dataImports: the list alone", () => {
  it("answers the imports and nothing else", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });

    const res = await api.gql(
      `query { dataImports(where: { type: "event" }) { dataImports { id } } }`,
      {},
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataImports: { dataImports: [{ id: imp.id }] },
    });
  });
});
