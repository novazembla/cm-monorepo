/**
 * Characterisation of the page API (`pages`, `page`, `pageCreate`, `pageUpdate`, `pageDelete`)
 * through GraphQL: every selected field of the answers with its value, the page size from the
 * config, who is refused and with what (anonymous, a logged-in caller without the permission,
 * a caller who only holds the refresh cookie), and that a refused call writes nothing. Written
 * against the Nexus schema and kept unchanged across the move to Pothos: the answers must not
 * change.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";

const PAGE_FIELDS =
  "id title slug intro content metaDesc fullText ownerId status heroImage { id } createdAt updatedAt";

const PAGES = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  pages(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { totalCount pages { ${PAGE_FIELDS} } }
}`;
const PAGES_DEFAULT = "query { pages { totalCount pages { id } } }";
const PAGE = `query ($id: Int, $slug: String) { page(id: $id, slug: $slug) { ${PAGE_FIELDS} } }`;
const PAGE_CREATE = `mutation ($data: PageUpsertInput!) { pageCreate(data: $data) { ${PAGE_FIELDS} } }`;
const PAGE_UPDATE = `mutation ($id: Int!, $data: PageUpsertInput!) { pageUpdate(id: $id, data: $data) { ${PAGE_FIELDS} } }`;
const PAGE_DELETE = "mutation ($id: Int!) { pageDelete(id: $id) { result } }";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const pageData = (slug: string, over: Record<string, unknown> = {}) => ({
  title: { de: `Titel ${slug}`, en: `Title ${slug}` },
  slug: { de: slug, en: `${slug}-en` },
  intro: { de: "Einleitung", en: "Intro" },
  content: { de: "Inhalt", en: "Content" },
  metaDesc: { de: "Meta", en: "Meta en" },
  owner: { connect: { id: getBaseline().users.editor.id } },
  status: PublishStatus.PUBLISHED,
  ...over,
});

const state = async () => ({
  pages: (await testDb().page.findMany({ orderBy: { id: "asc" } })).map(
    (p) => ({ ...p })
  ),
  images: await testDb().image.count(),
});

describe("reading pages", () => {
  it("pages answers every field of a published page, anonymous", async () => {
    const api = await startApi();
    const f = getFactories();
    const page = await f.page({
      title: "Leitbild",
      slug: { de: "leitbild", en: "mission" },
      heroImage: true,
    });
    await testDb().page.update({
      where: { id: page.id },
      data: {
        intro_de: "Intro de",
        intro_en: "Intro en",
        content_de: "<p>Inhalt</p>",
        content_en: "<p>Content</p>",
        metaDesc_de: "Meta de",
        metaDesc_en: "Meta en",
      },
    });
    const row = await testDb().page.findUniqueOrThrow({
      where: { id: page.id },
    });

    const res = await api.gql(PAGES, { where: { id: page.id } });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      pages: {
        totalCount: 1,
        pages: [
          {
            id: page.id,
            title: { de: "Leitbild", en: "Leitbild" },
            slug: { de: "leitbild", en: "mission" },
            intro: { de: "Intro de", en: "Intro en" },
            content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
            metaDesc: { de: "Meta de", en: "Meta en" },
            fullText: null, // the data layer never lets the search text out
            ownerId: getBaseline().users.editor.id,
            status: PublishStatus.PUBLISHED,
            heroImage: { id: page.heroImage!.id },
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
          },
        ],
      },
    });
  });

  it("pages pages, orders and filters; without pageSize it uses the configured page size", async () => {
    const api = await startApi();
    const f = getFactories();
    const a = await f.page({ title: "Aaa" });
    const b = await f.page({ title: "Bbb" });
    const c = await f.page({ title: "Ccc" });

    const all = await api.gql(PAGES_DEFAULT);
    expect(all.errors).toBeUndefined();
    expect(all.data).toEqual({
      pages: { totalCount: 3, pages: [{ id: a.id }, { id: b.id }] },
    });

    const paged = await api.gql(PAGES, {
      orderBy: { title_de: "desc" },
      pageIndex: 1,
      pageSize: 1,
    });
    expect(paged.errors).toBeUndefined();
    expect(paged.data.pages.totalCount).toBe(3);
    expect(paged.data.pages.pages.map((p: { id: number }) => p.id)).toEqual([
      b.id,
    ]);

    const filtered = await api.gql(PAGES, { where: { title_de: "Ccc" } });
    expect(filtered.errors).toBeUndefined();
    expect(filtered.data.pages.pages.map((p: { id: number }) => p.id)).toEqual([
      c.id,
    ]);
  });

  it("pages of an empty selection answers totalCount 0 and an empty list", async () => {
    const api = await startApi();
    const res = await api.gql(PAGES, { where: { id: 999999 } });
    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ pages: { totalCount: 0, pages: [] } });
  });

  it("pages shows an unpublished page to the editor, not to anonymous callers or a contributor who does not own it", async () => {
    const api = await startApi();
    const f = getFactories();
    const draft = await f.page({
      title: "Entwurf",
      status: PublishStatus.DRAFT,
    });
    const editor = await api.loginAs("editor");
    const contributor = await api.loginAs("contributor");

    const asEditor = await api.gql(PAGES_DEFAULT, {}, { as: editor });
    expect(asEditor.data).toEqual({
      pages: { totalCount: 1, pages: [{ id: draft.id }] },
    });
    const anonymous = await api.gql(PAGES_DEFAULT);
    expect(anonymous.data).toEqual({ pages: { totalCount: 0, pages: [] } });
    const asContributor = await api.gql(PAGES_DEFAULT, {}, { as: contributor });
    expect(asContributor.data).toEqual({ pages: { totalCount: 0, pages: [] } });
  });

  it("page(id) and page(slug) answer one page with every field", async () => {
    const api = await startApi();
    const page = await getFactories().page({
      title: "Impressum",
      slug: { de: "impressum", en: "imprint" },
      heroImage: true,
    });
    const row = await testDb().page.findUniqueOrThrow({
      where: { id: page.id },
    });
    const expected = {
      id: page.id,
      title: { de: "Impressum", en: "Impressum" },
      slug: { de: "impressum", en: "imprint" },
      intro: { de: "", en: "" },
      content: { de: "", en: "" },
      metaDesc: { de: "", en: "" },
      fullText: null, // the data layer never lets the search text out
      ownerId: getBaseline().users.editor.id,
      status: PublishStatus.PUBLISHED,
      heroImage: { id: page.heroImage!.id },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    const byId = await api.gql(PAGE, { id: page.id });
    expect(byId.errors).toBeUndefined();
    expect(byId.data).toEqual({ page: expected });

    const bySlug = await api.gql(PAGE, { slug: "imprint" });
    expect(bySlug.errors).toBeUndefined();
    expect(bySlug.data).toEqual({ page: expected });
  });

  it("page(id) of a page the caller may not see answers Not found", async () => {
    const api = await startApi();
    const draft = await getFactories().page({ status: PublishStatus.DRAFT });

    const res = await api.gql(PAGE, { id: draft.id });
    expect(res.data).toBeNull();
    expect(
      res.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
        path: e.path,
      }))
    ).toEqual([{ message: "Not found", code: "NOT_FOUND", path: ["page"] }]);
  });

  it("a caller who only holds the refresh cookie is asked to refresh for pages and page", async () => {
    const api = await startApi();
    const page = await getFactories().page();
    const session = await api.loginAs("editor");

    const pages = await api.gql(
      PAGES_DEFAULT,
      {},
      { cookie: session.refreshCookie }
    );
    expect(pages.data).toEqual({ pages: null });
    expect(pages.errors).toEqual(REFRESH);
    const one = await api.gql(
      PAGE,
      { id: page.id },
      { cookie: session.refreshCookie }
    );
    expect(one.data).toBeNull();
    expect(one.errors).toEqual(REFRESH);
  });
});

describe("writing pages", () => {
  it("pageCreate as editor answers the new page and stores it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      PAGE_CREATE,
      { data: pageData("neu") },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().page.findFirstOrThrow({
      where: { slug_de: "neu" },
    });
    expect(res.data).toEqual({
      pageCreate: {
        id: row.id,
        title: { de: "Titel neu", en: "Title neu" },
        slug: { de: "neu", en: "neu-en" },
        intro: { de: "Einleitung", en: "Intro" },
        content: { de: "Inhalt", en: "Content" },
        metaDesc: { de: "Meta", en: "Meta en" },
        fullText: null, // the data layer never lets the search text out
        ownerId: editor.user.id,
        status: PublishStatus.PUBLISHED,
        heroImage: null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
    });
    expect(row).toMatchObject({
      title_de: "Titel neu",
      title_en: "Title neu",
      intro_de: "Einleitung",
      content_en: "Content",
      metaDesc_de: "Meta",
      ownerId: editor.user.id,
    });
  });

  it("pageUpdate as editor answers the changed page and stores it", async () => {
    const api = await startApi();
    const page = await getFactories().page({ title: "Alt" });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      PAGE_UPDATE,
      {
        id: page.id,
        data: pageData("geaendert", { status: PublishStatus.DRAFT }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().page.findUniqueOrThrow({
      where: { id: page.id },
    });
    expect(res.data.pageUpdate).toMatchObject({
      id: page.id,
      title: { de: "Titel geaendert", en: "Title geaendert" },
      slug: { de: "geaendert", en: "geaendert-en" },
      intro: { de: "Einleitung", en: "Intro" },
      status: PublishStatus.DRAFT,
      ownerId: editor.user.id,
    });
    expect(row).toMatchObject({
      title_de: "Titel geaendert",
      slug_de: "geaendert",
      status: PublishStatus.DRAFT,
    });
  });

  it("pageDelete as editor answers result true and removes the page", async () => {
    const api = await startApi();
    const page = await getFactories().page();
    const editor = await api.loginAs("editor");

    const res = await api.gql(PAGE_DELETE, { id: page.id }, { as: editor });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ pageDelete: { result: true } });
    expect(
      await testDb().page.findUnique({ where: { id: page.id } })
    ).toBeNull();
  });

  it("[BUG] KB-818 after pageDelete the page's hero image is marked DELETED or removed", async () => {
    const api = await startApi();
    const page = await getFactories().page({ heroImage: true });
    const editor = await api.loginAs("editor");

    const res = await api.gql(PAGE_DELETE, { id: page.id }, { as: editor });
    expect(res.errors).toBeUndefined();

    const images = await testDb().image.findMany({
      where: { id: page.heroImage!.id },
      select: { id: true, status: true },
    });
    expect(images.filter((i) => i.status !== ImageStatus.DELETED)).toEqual([]);
  });

  it("pageDelete of a missing page answers Not found", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql(PAGE_DELETE, { id: 999999 }, { as: editor });

    expect(res.data).toBeNull();
    expect(
      res.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
        path: e.path,
      }))
    ).toEqual([
      { message: "Not found", code: "NOT_FOUND", path: ["pageDelete"] },
    ]);
  });

  describe("refused callers write nothing", () => {
    const writes = (id: number) => [
      {
        name: "pageCreate",
        doc: PAGE_CREATE,
        vars: { data: pageData("verboten") },
        path: "pageCreate",
      },
      {
        name: "pageUpdate",
        doc: PAGE_UPDATE,
        vars: { id, data: pageData("verboten") },
        path: "pageUpdate",
      },
      {
        name: "pageDelete",
        doc: PAGE_DELETE,
        vars: { id },
        path: "pageDelete",
      },
    ];

    it("anonymous and a logged-in caller without the permission get FORBIDDEN, the refresh-only caller is asked to refresh", async () => {
      const api = await startApi();
      const page = await getFactories().page();
      const user = await api.loginAs("user");
      const before = await state();

      for (const w of writes(page.id)) {
        const anonymous = await api.gql(w.doc, w.vars);
        expect({
          name: w.name,
          data: anonymous.data,
          errors: anonymous.errors,
        }).toEqual({ name: w.name, data: null, errors: FORBIDDEN });

        const asUser = await api.gql(w.doc, w.vars, { as: user });
        expect({
          name: w.name,
          data: asUser.data,
          errors: asUser.errors,
        }).toEqual({ name: w.name, data: null, errors: FORBIDDEN });

        const refreshOnly = await api.gql(w.doc, w.vars, {
          cookie: user.refreshCookie,
        });
        expect({
          name: w.name,
          data: refreshOnly.data,
          errors: refreshOnly.errors,
        }).toEqual({ name: w.name, data: null, errors: REFRESH });
      }

      expect(await state()).toEqual(before);
    });

    it("a contributor is refused for an update or delete of a page of somebody else", async () => {
      const api = await startApi();
      const page = await getFactories().page();
      const contributor = await api.loginAs("contributor");
      const before = await state();

      for (const w of writes(page.id).slice(1)) {
        const res = await api.gql(w.doc, w.vars, { as: contributor });
        expect({ name: w.name, data: res.data, errors: res.errors }).toEqual({
          name: w.name,
          data: null,
          errors: FORBIDDEN,
        });
      }

      expect(await state()).toEqual(before);
    });
  });
});
