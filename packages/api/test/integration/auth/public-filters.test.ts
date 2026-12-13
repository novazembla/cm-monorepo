/**
 * Anonymous list queries with a raw `where`: an anonymous caller must not learn anything from
 * filters on fields it cannot read (owner email, owner password hash). Either the filter is
 * rejected or it is ignored – in both cases the answer for a registered owner email looks
 * exactly like the answer for an unregistered one.
 *
 * Compared per query: whether errors came back and the `totalCount` (never error texts, which
 * may echo the input).
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";

/** The answer of a list query: the root field by name, of which the tests read the count. */
type Counts = Record<string, { totalCount?: number } | null | undefined>;

type ListName = "events" | "locations" | "tours" | "pages" | "images";

const listQuery = (name: ListName) => /* GraphQL */ `
  query ($where: JSON) { ${name}(where: $where) { totalCount } }
`;

/** What an anonymous caller can observe: rejected, or a count. */
const observe = async (name: ListName, where: unknown) => {
  const api = await startTestApi();
  const res = await api.gql<Counts>(listQuery(name), { where });
  return res.errors?.length
    ? "rejected"
    : (res.data?.[name]?.totalCount ?? null);
};

const seedPublished = async (name: ListName, ownerId: number) => {
  const f = getFactories();
  const db = testDb();
  switch (name) {
    case "events":
      await f.event({ ownerId, status: PublishStatus.PUBLISHED });
      break;
    case "locations":
      await f.location({ ownerId, status: PublishStatus.PUBLISHED });
      break;
    case "tours":
      await db.tour.create({
        data: {
          title_de: "Tour",
          title_en: "Tour",
          slug_de: "tour",
          slug_en: "tour-en",
          path: [],
          status: PublishStatus.PUBLISHED,
          ownerId,
        },
      });
      break;
    case "pages":
      await db.page.create({
        data: {
          title_de: "Seite",
          title_en: "Page",
          slug_de: "seite",
          slug_en: "page",
          status: PublishStatus.PUBLISHED,
          ownerId,
        },
      });
      break;
    case "images":
      // an image is listed to an anonymous caller when a published record uses it
      await f.location({
        ownerId,
        status: PublishStatus.PUBLISHED,
        heroImage: { ownerId },
      });
      break;
  }
};

const LISTS: ListName[] = ["events", "locations", "tours", "pages", "images"];

describe("anonymous raw where filters", () => {
  for (const name of LISTS) {
    it(`anonymous ${name}: a filter on owner.email gives the same answer for a registered and an unregistered address`, async () => {
      const editor = getBaseline().users.editor;
      await seedPublished(name, editor.id);
      const registered = await observe(name, {
        owner: { email: editor.email },
      });
      const unregistered = await observe(name, {
        owner: { email: "nobody@test.local" },
      });
      expect(registered).toEqual(unregistered);
    });
  }

  it("anonymous events: a filter on the owner's password hash prefix gives the same answer for a matching and a non-matching prefix", async () => {
    const editor = getBaseline().users.editor;
    await seedPublished("events", editor.id);
    const matching = await observe("events", {
      owner: { email: editor.email, password: { startsWith: "$2" } },
    });
    const other = await observe("events", {
      owner: { email: editor.email, password: { startsWith: "not-a-hash" } },
    });
    expect(matching).toEqual(other);
  });

  it("anonymous taxonomies: a filter through terms and events on owner.email gives the same answer for a registered and an unregistered address", async () => {
    const base = getBaseline();
    await getFactories().event({
      ownerId: base.users.editor.id,
      termIds: [base.eventType.terms[0].id],
    });
    const byOwner = (email: string) => ({
      terms: { some: { events: { some: { owner: { email } } } } },
    });
    const api = await startTestApi();
    const q =
      "query ($where: JSON) { taxonomies(where: $where) { totalCount } }";
    const seen = async (email: string) => {
      const res = await api.gql<Counts>(q, { where: byOwner(email) });
      return res.errors?.length
        ? "rejected"
        : (res.data?.taxonomies?.totalCount ?? null);
    };
    expect(await seen(base.users.editor.email)).toEqual(
      await seen("nobody@test.local")
    );
  });

  it("anonymous terms: a filter through events on owner.email gives the same answer for a registered and an unregistered address", async () => {
    const base = getBaseline();
    await getFactories().event({
      ownerId: base.users.editor.id,
      termIds: [base.eventType.terms[0].id],
    });
    const api = await startTestApi();
    const q =
      "query ($taxonomyId: Int!, $where: JSON) { terms(taxonomyId: $taxonomyId, where: $where) { totalCount } }";
    const seen = async (email: string) => {
      const res = await api.gql<Counts>(q, {
        taxonomyId: base.eventType.taxonomyId,
        where: { events: { some: { owner: { email } } } },
      });
      return res.errors?.length
        ? "rejected"
        : (res.data?.terms?.totalCount ?? null);
    };
    expect(await seen(base.users.editor.email)).toEqual(
      await seen("nobody@test.local")
    );
  });

  it("anonymous users list is refused whatever the filter", async () => {
    const api = await startTestApi();
    const q = "query ($where: JSON) { users(where: $where) { totalCount } }";
    const res = await api.gql<Counts>(q, {
      where: { email: getBaseline().users.editor.email },
    });
    expect(res.errors?.length).toBeGreaterThan(0);
    expect(res.data?.users ?? null).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------------
 * where and orderBy per model and caller class: a key, operator or relation that is not listed is
 * refused as a whole ("Invalid where input" / "Invalid orderBy input", BAD_USER_INPUT); the shapes
 * the public site and the admin app send are accepted.
 * ---------------------------------------------------------------------------------------------- */

const ROOTS = {
  events: "events",
  locations: "locations",
  tours: "tours",
  pages: "pages",
  images: "images",
  taxonomies: "taxonomies",
} as const;
type RootName = keyof typeof ROOTS | "terms";

const listDoc = (name: RootName) =>
  name === "terms"
    ? "query ($taxonomyId: Int!, $where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) { terms(taxonomyId: $taxonomyId, where: $where, orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize) { totalCount terms { id } } }"
    : `query ($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) { ${name}(where: $where, orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize) { totalCount ${name} { id } } }`;

const ALL_ROOTS: RootName[] = [
  "events",
  "locations",
  "tours",
  "pages",
  "images",
  "taxonomies",
  "terms",
];

const ask = async (
  name: RootName,
  vars: Record<string, unknown>,
  as?: "editor" | "contributor" | "administrator"
) => {
  const api = await startTestApi();
  const session = as ? await api.loginAs(as) : undefined;
  // a list without rows answers before it reads them: give every list one row
  if (LISTS.includes(name as ListName))
    await seedPublished(name as ListName, getBaseline().users.editor.id);
  const taxonomyId = getBaseline().eventType.taxonomyId;
  const res = await api.gql<Counts>(
    listDoc(name),
    { taxonomyId, ...vars },
    session ? { as: session } : undefined
  );
  return {
    res,
    error: res.errors?.[0],
    total: res.data?.[name]?.totalCount as number | undefined,
  };
};

const refusal = (e?: { message?: string; extensions?: { code?: string } }) => ({
  message: e?.message,
  code: e?.extensions?.code,
});
const refusedAs = (field: string) => ({
  message: `Invalid ${field} input`,
  code: "BAD_USER_INPUT",
});

describe("where and orderBy of the lists: what is refused", () => {
  it.each(ALL_ROOTS)(
    "anonymous %s: a filter through the owner's e-mail is refused as a whole",
    async (name) => {
      const { error } = await ask(name, {
        where: { owner: { email: getBaseline().users.editor.email } },
      });
      expect(refusal(error)).toEqual(refusedAs("where"));
    }
  );

  it.each(ALL_ROOTS)(
    "anonymous %s: sorting by the owner's password hash is refused as a whole",
    async (name) => {
      const { error } = await ask(name, {
        orderBy: { owner: { password: "asc" } },
      });
      expect(refusal(error)).toEqual(refusedAs("orderBy"));
    }
  );

  it.each([
    "events",
    "locations",
    "tours",
    "pages",
    "images",
    "taxonomies",
  ] as RootName[])(
    "anonymous %s: a column that is not listed (fullText as sort key, a nested relation) is refused",
    async (name) => {
      const byFullText = await ask(name, { orderBy: { fullText: "asc" } });
      const byRelation = await ask(name, {
        where: { terms: { some: { events: { some: { id: 1 } } } } },
      });
      expect(refusal(byFullText.error)).toEqual(refusedAs("orderBy"));
      // terms are a relation of events, locations and taxonomies only; the others have no such relation
      expect(refusal(byRelation.error)).toEqual(refusedAs("where"));
    }
  );

  it("an operator that is not listed, a second key in one sort entry and a direction that is none are refused", async () => {
    const op = await ask("events", { where: { title_de: { regex: "a" } } });
    const two = await ask("events", {
      orderBy: { id: "asc", title_de: "asc" },
    });
    const dir = await ask("events", { orderBy: { id: "sideways" } });
    const notArray = await ask("events", { where: "id = 1" });
    expect([
      refusal(op.error),
      refusal(two.error),
      refusal(dir.error),
      refusal(notArray.error),
    ]).toEqual([
      refusedAs("where"),
      refusedAs("orderBy"),
      refusedAs("orderBy"),
      refusedAs("where"),
    ]);
  });

  it.each([undefined, "editor"] as const)(
    "a sort entry with a sort object and a null position is refused for a client (%s)",
    async (as) => {
      const { error } = await ask(
        "events",
        { orderBy: { firstEventDate: { sort: "asc", nulls: "last" } } },
        as
      );
      expect(refusal(error)).toEqual(refusedAs("orderBy"));
    }
  );

  it("a filter nested deeper than any form builds is refused", async () => {
    let where: Record<string, unknown> = { id: 1 };
    for (let i = 0; i < 40; i++) where = { NOT: where };
    const { error } = await ask("events", { where });
    expect(refusal(error)).toEqual(refusedAs("where"));
  });

  it("a page with a negative index or size is refused", async () => {
    const index = await ask("events", { pageIndex: -1 });
    const size = await ask("locations", { pageSize: -5 });
    expect([refusal(index.error), refusal(size.error)]).toEqual([
      refusedAs("pageIndex"),
      refusedAs("pageSize"),
    ]);
  });

  it("the caller class decides: ownerId and the owner relation are for the editorial side, not for a visitor", async () => {
    const editor = getBaseline().users.editor;
    const visitor = await ask("events", { where: { ownerId: editor.id } });
    const visitorSort = await ask("events", { orderBy: { ownerId: "asc" } });
    const staff = await ask(
      "events",
      { where: { ownerId: editor.id } },
      "editor"
    );
    const staffOwner = await ask(
      "events",
      { where: { owner: { id: editor.id } } },
      "contributor"
    );
    expect([
      refusal(visitor.error),
      refusal(visitorSort.error),
      staff.error,
      staffOwner.error,
    ]).toEqual([
      refusedAs("where"),
      refusedAs("orderBy"),
      undefined,
      undefined,
    ]);
  });

  it("editors and contributors may not reach the owner's e-mail or password either", async () => {
    const editor = getBaseline().users.editor;
    const byEmail = await ask(
      "events",
      { where: { owner: { email: editor.email } } },
      "editor"
    );
    const byHash = await ask(
      "locations",
      { where: { owner: { password: { startsWith: "$2" } } } },
      "contributor"
    );
    const sort = await ask(
      "pages",
      { orderBy: { owner: { email: "asc" } } },
      "editor"
    );
    expect([
      refusal(byEmail.error),
      refusal(byHash.error),
      refusal(sort.error),
    ]).toEqual([refusedAs("where"), refusedAs("where"), refusedAs("orderBy")]);
  });

  it("the administrator's user list does not offer the password, the token version or the tokens", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const q =
      "query ($where: JSON, $orderBy: JSON) { users(where: $where, orderBy: $orderBy) { totalCount } }";
    const seen = async (vars: Record<string, unknown>) =>
      refusal((await api.gql(q, vars, { as: admin })).errors?.[0]);
    expect([
      await seen({ where: { tokenVersion: 0 } }),
      await seen({ where: { tokens: { some: { type: "refresh" } } } }),
      await seen({ orderBy: { password: "asc" } }),
      await seen({ where: { profileImage: { is: { id: 1 } } } }),
    ]).toEqual([
      refusedAs("where"),
      refusedAs("where"),
      refusedAs("orderBy"),
      refusedAs("where"),
    ]);
  });
});

describe("where and orderBy of the lists: what the public site and the admin app send is accepted", () => {
  it("the public site's events list: term, date, keyword filters in AND, a sort by date and title", async () => {
    const f = getFactories();
    const [konzert] = getBaseline().eventType.terms;
    await f.event({ title: "Sommerfest", termIds: [konzert.id] });
    const where = {
      AND: [
        { terms: { some: { id: { in: [konzert.id] } } } },
        {
          dates: {
            some: {
              AND: [
                { date: { gte: "2000-01-01T00:00:00.000Z" } },
                { date: { lt: "2100-01-01T00:00:00.000Z" } },
              ],
            },
          },
        },
        { fullText: { contains: "sommerfest", mode: "insensitive" } },
        { dates: { some: { date: { lt: "2100-01-01T00:00:00.000Z" } } } },
      ],
    };
    const { res, total } = await ask("events", {
      where,
      orderBy: [{ firstEventDate: "asc" }, { title_de: "asc" }],
      pageIndex: 0,
      pageSize: 50,
    });
    expect(res.errors).toBeUndefined();
    expect(total).toBe(1);
  });

  it("the public site's locations list: AND as an object, none over primary terms, OR of term filters, ids as a list and as a single number", async () => {
    await getFactories().location({ title: "Galerie" });
    const [konzert] = getBaseline().eventType.terms;
    const shapes = [
      {
        AND: [
          { AND: { primaryTerms: { none: { id: { in: [konzert.id] } } } } },
        ],
      },
      { OR: [{ terms: { some: { id: { in: [konzert.id] } } } }] },
      { id: { in: [1, 2, 3] } },
      { AND: [{ fullText: { contains: "galerie", mode: "insensitive" } }] },
    ];
    for (const where of shapes) {
      const { res } = await ask("locations", {
        where,
        orderBy: [{ title_de: "asc" }],
        pageIndex: 0,
        pageSize: 20,
      });
      expect(res.errors).toBeUndefined();
    }
  });

  it("the public site's tours list sorts by the order number; an anonymous status filter is accepted and ignored", async () => {
    const sorted = await ask("tours", {
      orderBy: [{ orderNumber: "asc" }],
      pageIndex: 0,
      pageSize: 100,
    });
    const draft = await ask("tours", { where: { status: 1 } });
    expect([sorted.error, draft.error]).toEqual([undefined, undefined]);
  });

  it.each([
    ["events", { title_en: "asc" }],
    ["locations", { updatedAt: "desc" }],
    ["pages", { status: "asc" }],
    ["tours", { orderNumber: "desc" }],
    ["taxonomies", { name_de: "asc" }],
    ["terms", { name_en: "asc" }],
  ] as Array<[RootName, Record<string, string>]>)(
    "the admin list of %s: keyword, status and term filters with the sort of its column",
    async (name, orderBy) => {
      const where =
        name === "events" || name === "locations"
          ? {
              AND: [
                { fullText: { contains: "abc", mode: "insensitive" } },
                { status: { in: [1, 4] } },
                { terms: { some: { id: { in: [1] } } } },
                { terms: { some: { id: { equals: 2 } } } },
              ],
            }
          : {
              AND: [
                { fullText: { contains: "abc", mode: "insensitive" } },
                { status: { in: [1, 4] } },
              ],
            };
      const taxonomyOrTermWhere =
        name === "taxonomies" || name === "terms"
          ? { fullText: { contains: "abc", mode: "insensitive" } }
          : where;
      const { res } = await ask(
        name,
        { where: taxonomyOrTermWhere, orderBy, pageIndex: 0, pageSize: 30 },
        "editor"
      );
      expect(res.errors).toBeUndefined();
    }
  );

  it("the admin lists of users, imports and exports: filters on their columns and the sorts of their column headers", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const editor = await api.loginAs("editor");
    const users = await api.gql(
      "query ($where: JSON, $orderBy: JSON) { users(where: $where, orderBy: $orderBy) { totalCount } }",
      {
        where: { fullText: { contains: "abc", mode: "insensitive" } },
        orderBy: { emailVerified: "desc" },
      },
      { as: admin }
    );
    expect(users.errors).toBeUndefined();
    for (const [root, sort] of [
      ["dataImports", "errors"],
      ["dataImports", "warnings"],
      ["dataExports", "title"],
      ["dataImports", "status"],
    ]) {
      const res = await api.gql(
        `query ($where: JSON, $orderBy: JSON) { ${root}(where: $where, orderBy: $orderBy) { totalCount } }`,
        { where: { type: "event" }, orderBy: { [sort]: "asc" } },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
    }
  });
});
