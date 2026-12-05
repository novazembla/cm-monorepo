/**
 * Public queries for logged-in callers without content permissions: an account with role
 * `user` gets the same public data an anonymous caller gets. A caller whose access token has
 * expired but whose refresh cookie is still valid is not served public data: the API answers
 * UNAUTHENTICATED so that the admin app refreshes the token (intended).
 *
 * `tours` has no authorisation hook and serves these callers today; it is pinned as the
 * reference.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi, type RequestOptions } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { minutes, useClock } from "../../support/time";

interface Ids {
  event: number;
  location: number;
  page: number;
  tour: number;
}

const seed = async (): Promise<Ids> => {
  const f = getFactories();
  const db = testDb();
  const editorId = getBaseline().users.editor.id;
  const event = (await f.event({ status: PublishStatus.PUBLISHED })).id;
  const location = (await f.location({ status: PublishStatus.PUBLISHED })).id;
  const page = (
    await db.page.create({
      data: {
        title_de: "Seite",
        title_en: "Page",
        slug_de: "seite",
        slug_en: "page",
        status: PublishStatus.PUBLISHED,
        ownerId: editorId,
      },
    })
  ).id;
  const tour = (
    await db.tour.create({
      data: {
        title_de: "Tour",
        title_en: "Tour",
        slug_de: "tour",
        slug_en: "tour-en",
        path: [],
        status: PublishStatus.PUBLISHED,
        ownerId: editorId,
      },
    })
  ).id;
  return { event, location, page, tour };
};

interface Case {
  name: string;
  doc: string;
  vars: (ids: Ids) => Record<string, unknown>;
}

const PUBLIC_QUERIES: Case[] = [
  {
    name: "events",
    doc: "query { events { totalCount events { id } } }",
    vars: () => ({}),
  },
  {
    name: "locations",
    doc: "query { locations { totalCount locations { id } } }",
    vars: () => ({}),
  },
  {
    name: "pages",
    doc: "query { pages { totalCount pages { id } } }",
    vars: () => ({}),
  },
  {
    name: "event(id)",
    doc: "query ($id: Int!) { event(id: $id) { id } }",
    vars: (ids) => ({ id: ids.event }),
  },
  {
    name: "location(id)",
    doc: "query ($id: Int!) { location(id: $id) { id } }",
    vars: (ids) => ({ id: ids.location }),
  },
  {
    name: "page(id)",
    doc: "query ($id: Int!) { page(id: $id) { id } }",
    vars: (ids) => ({ id: ids.page }),
  },
  {
    name: "tour(id)",
    doc: "query ($id: Int!) { tour(id: $id) { id } }",
    vars: (ids) => ({ id: ids.tour }),
  },
];

/** errors present or not, plus the data – what a public client sees. */
const view = async (c: Case, ids: Ids, opts?: RequestOptions) => {
  const api = await startTestApi();
  const res = await api.gql(c.doc, c.vars(ids), opts);
  return { errors: Boolean(res.errors?.length), data: res.data ?? null };
};

describe("public queries for logged-in callers", () => {
  it("anonymous callers get every public query without errors (reference)", async () => {
    const ids = await seed();
    for (const c of PUBLIC_QUERIES) {
      const anon = await view(c, ids);
      expect({ query: c.name, errors: anon.errors }).toEqual({
        query: c.name,
        errors: false,
      });
    }
  });

  for (const c of PUBLIC_QUERIES) {
    it(`an account with role "user" gets the public ${c.name} like an anonymous caller`, async () => {
      const api = await startTestApi();
      const ids = await seed();
      const user = await api.loginAs("user");
      const anon = await view(c, ids);
      const asUser = await view(c, ids, { as: user });
      expect(asUser).toEqual(anon);
    });
  }

  it('an account with role "user" gets the public tours list like an anonymous caller', async () => {
    const api = await startTestApi();
    const ids = await seed();
    const user = await api.loginAs("user");
    const c: Case = {
      name: "tours",
      doc: "query { tours { totalCount tours { id } } }",
      vars: () => ({}),
    };
    expect(await view(c, ids, { as: user })).toEqual(await view(c, ids));
  });

  it('a caller with an expired access token and a valid refresh cookie gets UNAUTHENTICATED "Authentication failed (maybe refresh)" on the public events, so the admin app refreshes', async () => {
    const clock = useClock();
    const api = await startTestApi();
    const ids = await seed();
    const user = await api.loginAs("user");
    clock.advance(minutes(11)); // access token: 10 minutes; refresh token: 30 days
    const c = PUBLIC_QUERIES[0];
    const anon = await view(c, ids);
    expect(anon.errors).toBe(false);
    const expired = await api.gql<{ events?: unknown }>(c.doc, c.vars(ids), {
      as: user,
    });
    expect(expired.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    expect(expired.errors?.[0]?.message).toBe(
      "Authentication failed (maybe refresh)"
    );
    expect(expired.data?.events ?? null).toBeNull();
  });
});
