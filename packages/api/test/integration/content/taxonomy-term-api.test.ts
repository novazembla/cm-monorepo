/**
 * Characterisation of the taxonomy and term API (`taxonomies`, `taxonomy`, `terms`, `term`,
 * `taxonomyCreate/Update/Delete`, `termCreate/Update/Delete`) through GraphQL: what each field
 * answers, who is refused and with what, and that a refused caller changes nothing and never
 * reaches the input validation. Written against the Nexus schema and kept unchanged across the
 * move to Pothos: the answers must not change.
 */
import type { ListData, OneData } from "./types";
import { expectData, expectFound } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";

const TAXONOMIES = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  taxonomies(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) {
    totalCount
    taxonomies { id name slug hasIcons hasReducedVisibility hasColor isRequired collectPrimaryTerm createdAt updatedAt termCount terms { id name } }
  }
}`;
const TAXONOMY = `query ($id: Int!) {
  taxonomy(id: $id) { id name slug termCount modules { id key } terms { id } }
}`;
const TERMS = `query ($taxonomyId: Int!, $pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  terms(taxonomyId: $taxonomyId, pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) {
    totalCount
    terms { id taxonomyId name slug iconKey berlinDeKey hasReducedVisibility color colorDark createdAt updatedAt }
  }
}`;
const TERMS_DEFAULT_PAGE = `query ($taxonomyId: Int!) { terms(taxonomyId: $taxonomyId) { totalCount terms { id } } }`;
const TERM = `query ($id: Int!) {
  term(id: $id) { id taxonomyId name slug iconKey berlinDeKey hasReducedVisibility color colorDark taxonomy { id name } }
}`;
const TAXONOMY_CREATE = `mutation ($data: TaxonomyUpsertInput!) {
  taxonomyCreate(data: $data) { id name slug hasIcons hasReducedVisibility hasColor isRequired collectPrimaryTerm }
}`;
const TAXONOMY_UPDATE = `mutation ($id: Int!, $data: TaxonomyUpsertInput!) {
  taxonomyUpdate(id: $id, data: $data) { id name slug hasColor }
}`;
const TAXONOMY_DELETE =
  "mutation ($id: Int!) { taxonomyDelete(id: $id) { result } }";
const TERM_CREATE = `mutation ($data: TermCreateInput!) {
  termCreate(data: $data) { id taxonomyId name slug iconKey berlinDeKey hasReducedVisibility color colorDark }
}`;
const TERM_UPDATE = `mutation ($id: Int!, $data: TermUpdateInput!) {
  termUpdate(id: $id, data: $data) { id name slug color hasReducedVisibility }
}`;
const TERM_DELETE = "mutation ($id: Int!) { termDelete(id: $id) { result } }";

const taxData = (modules: unknown, over: Record<string, unknown> = {}) => ({
  name: { de: "Zielgruppe", en: "Audience" },
  slug: { de: "zielgruppe", en: "audience" },
  hasIcons: true,
  hasReducedVisibility: false,
  hasColor: true,
  isRequired: false,
  collectPrimaryTerm: true,
  modules,
  ...over,
});

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];

describe("reading taxonomies and terms", () => {
  it("taxonomies answers the page with translated name and slug, the term count and the terms", async () => {
    const api = await startApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      modules: ["event"],
      hasIcons: true,
      terms: ["Kinder", "Senioren"],
    });

    const res = await api.gql(TAXONOMIES, { where: { id: tax.id } });
    const resData =
      expectData<
        ListData<
          "taxonomies",
          { id: number; terms: { id: number; name: unknown }[] }
        >
      >(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies.totalCount).toBe(1);
    const [row] = resData.taxonomies.taxonomies;
    expect(row).toMatchObject({
      id: tax.id,
      name: { de: "Zielgruppe", en: "Audience" },
      slug: { de: "zielgruppe", en: "audience" },
      hasIcons: true,
      hasReducedVisibility: false,
      hasColor: false,
      isRequired: false,
      collectPrimaryTerm: false,
      termCount: 2,
    });
    expect(typeof row.createdAt).toBe("string");
    expect(typeof row.updatedAt).toBe("string");
    expect(row.terms.map((t: { id: number }) => t.id).sort()).toEqual(
      tax.terms.map((t) => t.id).sort()
    );
    expect(row.terms[0].name).toEqual({
      de: expect.any(String),
      en: expect.any(String),
    });
  });

  it("taxonomies pages and orders", async () => {
    const api = await startApi();
    const f = getFactories();
    await f.taxonomy({ name: "Aaa", terms: [] });
    await f.taxonomy({ name: "Bbb", terms: [] });
    await f.taxonomy({ name: "Ccc", terms: [] });

    const res = await api.gql(TAXONOMIES, {
      pageIndex: 1,
      pageSize: 2,
      orderBy: { id: "asc" },
    });
    const resData = expectData<ListData<"taxonomies", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies.totalCount).toBe(4);
    expect(resData.taxonomies.taxonomies).toHaveLength(2);
    const ids = resData.taxonomies.taxonomies.map((t: { id: number }) => t.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it("taxonomies without pageSize returns as many as the configured page size", async () => {
    const api = await startApi();
    const f = getFactories();
    await f.taxonomy({ name: "Aaa", terms: [] });
    await f.taxonomy({ name: "Bbb", terms: [] });

    const res = await api.gql(
      "query { taxonomies { totalCount taxonomies { id } } }"
    );
    const resData = expectData<ListData<"taxonomies">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies.totalCount).toBe(3);
    expect(resData.taxonomies.taxonomies).toHaveLength(2);
  });

  it("taxonomies of an empty page answers totalCount 0 and an empty list", async () => {
    const api = await startApi();
    const res = await api.gql(TAXONOMIES, { where: { id: 999999 } });
    const resData = expectData<ListData<"taxonomies">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.taxonomies).toEqual({ totalCount: 0, taxonomies: [] });
  });

  it("taxonomy(id) answers the taxonomy with its modules", async () => {
    const api = await startApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      modules: ["location"],
      terms: ["Kinder"],
    });

    const res = await api.gql(TAXONOMY, { id: tax.id });
    const resData = expectData<OneData<"taxonomy">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomy).toMatchObject({
      id: tax.id,
      name: { de: "Zielgruppe", en: "Audience" },
      slug: { de: "zielgruppe", en: "audience" },
      termCount: 0,
      modules: [{ id: getBaseline().modules.location.id, key: "location" }],
      terms: null,
    });
  });

  it("terms(taxonomyId) answers the terms of that taxonomy with translated name and slug", async () => {
    const api = await startApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: [
        { name: "Kinder", nameEn: "Children", berlinDeKey: "kids" },
        "Senioren",
      ],
    });
    await f.taxonomy({ name: "Anderes", modules: ["event"], terms: ["Fremd"] });

    const res = await api.gql(TERMS, { taxonomyId: tax.id });
    const resData =
      expectData<
        ListData<"terms", { berlinDeKey: string; createdAt: unknown }>
      >(res);

    expect(res.errors).toBeUndefined();
    expect(resData.terms.totalCount).toBe(2);
    const kids = resData.terms.terms.find(
      (t: { berlinDeKey: string }) => t.berlinDeKey === "kids"
    );
    expect(kids).toMatchObject({
      taxonomyId: tax.id,
      name: { de: "Kinder", en: "Children" },
      slug: { de: "kinder", en: "children" },
      hasReducedVisibility: false,
    });
    expect(typeof expectFound(kids, "term").createdAt).toBe("string");
    expect(resData.terms.terms).toHaveLength(2);
  });

  it("terms honours where, orderBy, pageIndex and pageSize", async () => {
    const api = await startApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["A", "B", "C"],
    });

    const filtered = await api.gql(TERMS, {
      taxonomyId: tax.id,
      where: { name_de: "B" },
    });
    const filteredData =
      expectData<ListData<"terms", { name: { de: string } }>>(filtered);
    expect(filtered.errors).toBeUndefined();
    expect(filteredData.terms.totalCount).toBe(1);
    expect(filteredData.terms.terms[0].name.de).toBe("B");

    const paged = await api.gql(TERMS, {
      taxonomyId: tax.id,
      orderBy: { name_de: "desc" },
      pageIndex: 1,
      pageSize: 2,
    });
    const pagedData =
      expectData<ListData<"terms", { name: { de: string } }>>(paged);
    expect(paged.errors).toBeUndefined();
    expect(pagedData.terms.totalCount).toBe(3);
    expect(
      pagedData.terms.terms.map((t: { name: { de: string } }) => t.name.de)
    ).toEqual(["A"]);
  });

  it("terms without pageSize returns as many as the configured page size", async () => {
    const api = await startApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["A", "B", "C"],
    });

    const res = await api.gql(TERMS_DEFAULT_PAGE, { taxonomyId: tax.id });
    const resData = expectData<ListData<"terms">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.terms.totalCount).toBe(3);
    expect(resData.terms.terms).toHaveLength(2);
  });

  it("term(id) answers the term with its taxonomy", async () => {
    const api = await startApi();
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      modules: ["event"],
      terms: [{ name: "Kinder", nameEn: "Children", berlinDeKey: "kids" }],
    });

    const res = await api.gql(TERM, { id: tax.terms[0].id });
    const resData = expectData<OneData<"term">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.term).toMatchObject({
      id: tax.terms[0].id,
      taxonomyId: tax.id,
      name: { de: "Kinder", en: "Children" },
      slug: { de: "kinder", en: "children" },
      berlinDeKey: "kids",
      taxonomy: { id: tax.id, name: { de: "Zielgruppe", en: "Audience" } },
    });
  });

  it("term of an unknown id answers Not found", async () => {
    const api = await startApi();
    const res = await api.gql(TERM, { id: 999999 });
    expect(res.data ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });
});

describe("writing taxonomies (editor)", () => {
  it("taxonomyCreate stores the taxonomy and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const base = getBaseline();

    const res = await api.gql(
      TAXONOMY_CREATE,
      { data: taxData({ connect: [{ id: base.modules.event.id }] }) },
      { as: editor }
    );
    const resData = expectData<OneData<"taxonomyCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomyCreate).toMatchObject({
      name: { de: "Zielgruppe", en: "Audience" },
      slug: { de: "zielgruppe", en: "audience" },
      hasIcons: true,
      hasColor: true,
      collectPrimaryTerm: true,
    });
    const row = await testDb().taxonomy.findUnique({
      where: { id: resData.taxonomyCreate.id },
      include: { modules: true },
    });
    expect(row).toMatchObject({
      name_de: "Zielgruppe",
      name_en: "Audience",
      slug_de: "zielgruppe",
      hasIcons: true,
      hasColor: true,
    });
    expect(row?.modules.map((m) => m.id)).toEqual([base.modules.event.id]);
  });

  it("taxonomyUpdate changes the taxonomy and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const base = getBaseline();

    const res = await api.gql(
      TAXONOMY_UPDATE,
      {
        id: base.eventType.taxonomyId,
        data: taxData(
          { connect: [{ id: base.modules.event.id }] },
          { name: { de: "Neu", en: "New" }, slug: { de: "neu", en: "new" } }
        ),
      },
      { as: editor }
    );
    const resData = expectData<OneData<"taxonomyUpdate">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomyUpdate).toMatchObject({
      id: base.eventType.taxonomyId,
      name: { de: "Neu", en: "New" },
      hasColor: true,
    });
    const row = await testDb().taxonomy.findUnique({
      where: { id: base.eventType.taxonomyId },
    });
    expect(row).toMatchObject({
      name_de: "Neu",
      name_en: "New",
      slug_de: "neu",
      hasColor: true,
    });
  });

  it("taxonomyDelete removes the taxonomy and answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const tax = await getFactories().taxonomy({
      name: "Weg",
      modules: ["event"],
      terms: [],
    });

    const res = await api.gql(TAXONOMY_DELETE, { id: tax.id }, { as: editor });
    const resData = expectData<OneData<"taxonomyDelete">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.taxonomyDelete).toEqual({ result: true });
    expect(
      await testDb().taxonomy.findUnique({ where: { id: tax.id } })
    ).toBeNull();
  });
});

describe("writing terms (editor)", () => {
  it("termCreate stores the term and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const taxonomyId = getBaseline().eventType.taxonomyId;

    const res = await api.gql(
      TERM_CREATE,
      {
        data: {
          name: { de: "Lesung", en: "Reading" },
          slug: { de: "lesung", en: "reading" },
          taxonomyId,
          hasReducedVisibility: true,
          iconKey: "book",
          berlinDeKey: "lesung",
          color: "#112233",
          colorDark: "#223344",
        },
      },
      { as: editor }
    );
    const resData = expectData<OneData<"termCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.termCreate).toMatchObject({
      taxonomyId,
      name: { de: "Lesung", en: "Reading" },
      slug: { de: "lesung", en: "reading" },
      iconKey: "book",
      berlinDeKey: "lesung",
      hasReducedVisibility: true,
      color: "#112233",
      colorDark: "#223344",
    });
    const row = await testDb().term.findUnique({
      where: { id: resData.termCreate.id },
    });
    expect(row).toMatchObject({
      name_de: "Lesung",
      name_en: "Reading",
      taxonomyId,
      hasReducedVisibility: true,
      iconKey: "book",
      color: "#112233",
    });
  });

  it("termUpdate changes the term and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const term = getBaseline().eventType.terms[0];

    const res = await api.gql(
      TERM_UPDATE,
      {
        id: term.id,
        data: {
          name: { de: "Neu", en: "New" },
          slug: { de: "neu", en: "new" },
          color: "#abcdef",
          hasReducedVisibility: true,
        },
      },
      { as: editor }
    );
    const resData = expectData<OneData<"termUpdate">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.termUpdate).toMatchObject({
      id: term.id,
      name: { de: "Neu", en: "New" },
      color: "#abcdef",
      hasReducedVisibility: true,
    });
    const row = await testDb().term.findUnique({ where: { id: term.id } });
    expect(row).toMatchObject({
      name_de: "Neu",
      slug_en: "new",
      color: "#abcdef",
    });
  });

  it("termDelete removes the term and answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const tax = await getFactories().taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      terms: ["Kinder"],
    });

    const res = await api.gql(
      TERM_DELETE,
      { id: tax.terms[0].id },
      { as: editor }
    );
    const resData = expectData<OneData<"termDelete">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.termDelete).toEqual({ result: true });
    expect(
      await testDb().term.findUnique({ where: { id: tax.terms[0].id } })
    ).toBeNull();
  });
});

describe("refused callers on the taxonomy and term mutations", () => {
  const termCreateData = (taxonomyId: number) => ({
    name: { de: "X", en: "X" },
    slug: { de: "x", en: "x" },
    taxonomyId,
    hasReducedVisibility: false,
  });
  const termUpdateData = {
    name: { de: "X", en: "X" },
    slug: { de: "x", en: "x" },
  };

  const cases = (taxonomyId: number, termId: number, moduleId: number) => [
    {
      name: "taxonomyCreate",
      doc: TAXONOMY_CREATE,
      vars: { data: taxData({ connect: [{ id: moduleId }] }) },
    },
    {
      name: "taxonomyUpdate",
      doc: TAXONOMY_UPDATE,
      vars: { id: taxonomyId, data: taxData({ connect: [{ id: moduleId }] }) },
    },
    { name: "taxonomyDelete", doc: TAXONOMY_DELETE, vars: { id: taxonomyId } },
    {
      name: "termCreate",
      doc: TERM_CREATE,
      vars: { data: termCreateData(taxonomyId) },
    },
    {
      name: "termUpdate",
      doc: TERM_UPDATE,
      vars: { id: termId, data: termUpdateData },
    },
    { name: "termDelete", doc: TERM_DELETE, vars: { id: termId } },
  ];

  const snapshot = async () => ({
    // the modules of each taxonomy are the module-taxonomy join table
    taxonomies: await testDb().taxonomy.findMany({
      orderBy: { id: "asc" },
      include: { modules: { orderBy: { id: "asc" } } },
    }),
    terms: await testDb().term.findMany({ orderBy: { id: "asc" } }),
  });

  it.each(["anonymous", "contributor"] as const)(
    "%s is refused every write with Access Denied / FORBIDDEN and nothing is written",
    async (caller) => {
      const api = await startApi();
      const base = getBaseline();
      const session =
        caller === "anonymous" ? undefined : await api.loginAs("contributor");
      const before = await snapshot();

      for (const c of cases(
        base.eventType.taxonomyId,
        base.eventType.terms[0].id,
        base.modules.event.id
      )) {
        const res = await api.gql(
          c.doc,
          c.vars,
          session ? { as: session } : {}
        );
        expect(res.errors, c.name).toEqual(FORBIDDEN);
        expect(res.data ?? null, c.name).toBeNull();
      }

      expect(await snapshot()).toEqual(before);
    }
  );

  it("a caller with only a refresh cookie is told to refresh (UNAUTHENTICATED) on every write and nothing is written", async () => {
    const api = await startApi();
    const base = getBaseline();
    const session = await api.loginAs("editor");
    const before = await snapshot();

    for (const c of cases(
      base.eventType.taxonomyId,
      base.eventType.terms[0].id,
      base.modules.event.id
    )) {
      const res = await api.gql(c.doc, c.vars, {
        cookie: session.refreshCookie,
      });
      expect(res.errors, c.name).toEqual([
        {
          message: "Authentication failed (maybe refresh)",
          extensions: { code: "UNAUTHENTICATED" },
        },
      ]);
      expect(res.data ?? null, c.name).toBeNull();
    }

    expect(await snapshot()).toEqual(before);
  });

  it("a contributor sending an invalid modules input is refused (FORBIDDEN), not told the input is invalid", async () => {
    const api = await startApi();
    const contributor = await api.loginAs("contributor");
    const before = await snapshot();

    const res = await api.gql(
      TAXONOMY_CREATE,
      { data: taxData({ create: [{ key: "evil", withTaxonomies: true }] }) },
      { as: contributor }
    );

    expect(res.errors).toEqual(FORBIDDEN);
    expect(await snapshot()).toEqual(before);
  });

  it("an editor sending an invalid modules input is told so (BAD_USER_INPUT) after the check", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const before = await snapshot();

    const res = await api.gql(
      TAXONOMY_CREATE,
      { data: taxData({ create: [{ key: "evil", withTaxonomies: true }] }) },
      { as: editor }
    );

    expect(res.data ?? null).toBeNull();
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toMatch(/^Invalid /);
    expect(await snapshot()).toEqual(before);
  });
});
