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

type ListName = "events" | "locations" | "tours" | "pages" | "images";

const listQuery = (name: ListName) => /* GraphQL */ `
  query ($where: JSON) { ${name}(where: $where) { totalCount } }
`;

/** What an anonymous caller can observe: rejected, or a count. */
const observe = async (name: ListName, where: unknown) => {
  const api = await startTestApi();
  const res = await api.gql(listQuery(name), { where });
  return res.errors?.length ? "rejected" : (res.data?.[name]?.totalCount ?? null);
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
        data: { title_de: "Tour", title_en: "Tour", slug_de: "tour", slug_en: "tour-en", path: [], status: PublishStatus.PUBLISHED, ownerId },
      });
      break;
    case "pages":
      await db.page.create({
        data: { title_de: "Seite", title_en: "Page", slug_de: "seite", slug_en: "page", status: PublishStatus.PUBLISHED, ownerId },
      });
      break;
    case "images":
      await f.image({ ownerId });
      break;
  }
};

const LISTS: ListName[] = ["events", "locations", "tours", "pages", "images"];

describe("anonymous raw where filters", () => {
  for (const name of LISTS) {
    it(`[BUG] S6 anonymous ${name}: a filter on owner.email gives the same answer for a registered and an unregistered address`, async () => {
      const editor = getBaseline().users.editor;
      await seedPublished(name, editor.id);
      const registered = await observe(name, { owner: { email: editor.email } });
      const unregistered = await observe(name, { owner: { email: "nobody@test.local" } });
      expect(registered).toEqual(unregistered);
    });
  }

  it("[BUG] S6 anonymous events: a filter on the owner's password hash prefix gives the same answer for a matching and a non-matching prefix", async () => {
    const editor = getBaseline().users.editor;
    await seedPublished("events", editor.id);
    const matching = await observe("events", { owner: { email: editor.email, password: { startsWith: "$2" } } });
    const other = await observe("events", { owner: { email: editor.email, password: { startsWith: "not-a-hash" } } });
    expect(matching).toEqual(other);
  });

  it("[BUG] S6 anonymous taxonomies: a filter through terms and events on owner.email gives the same answer for a registered and an unregistered address", async () => {
    const base = getBaseline();
    await getFactories().event({ ownerId: base.users.editor.id, termIds: [base.eventType.terms[0].id] });
    const byOwner = (email: string) => ({ terms: { some: { events: { some: { owner: { email } } } } } });
    const api = await startTestApi();
    const q = "query ($where: JSON) { taxonomies(where: $where) { totalCount } }";
    const seen = async (email: string) => {
      const res = await api.gql(q, { where: byOwner(email) });
      return res.errors?.length ? "rejected" : (res.data?.taxonomies?.totalCount ?? null);
    };
    expect(await seen(base.users.editor.email)).toEqual(await seen("nobody@test.local"));
  });

  it("[BUG] S6 anonymous terms: a filter through events on owner.email gives the same answer for a registered and an unregistered address", async () => {
    const base = getBaseline();
    await getFactories().event({ ownerId: base.users.editor.id, termIds: [base.eventType.terms[0].id] });
    const api = await startTestApi();
    const q = "query ($taxonomyId: Int!, $where: JSON) { terms(taxonomyId: $taxonomyId, where: $where) { totalCount } }";
    const seen = async (email: string) => {
      const res = await api.gql(q, { taxonomyId: base.eventType.taxonomyId, where: { events: { some: { owner: { email } } } } });
      return res.errors?.length ? "rejected" : (res.data?.terms?.totalCount ?? null);
    };
    expect(await seen(base.users.editor.email)).toEqual(await seen("nobody@test.local"));
  });

  it("anonymous users list is refused whatever the filter", async () => {
    const api = await startTestApi();
    const q = "query ($where: JSON) { users(where: $where) { totalCount } }";
    const res = await api.gql(q, { where: { email: getBaseline().users.editor.email } });
    expect(res.errors?.length).toBeGreaterThan(0);
    expect(res.data?.users ?? null).toBeNull();
  });
});
