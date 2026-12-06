/**
 * What the holder of an edit link may do. The operations outside the share list are refused before they run
 * (`FORBIDDEN`, nothing written); inside the list, the grant lets through only the one shared record: its read
 * in any stage but trashed or deleted, its save without the owner or the imported flag, and the public reads
 * a visitor has. The role `share` is no role an account can have.
 *
 * Targets:
 * - packages/api/src/auth/bearerRefusal.ts › refusesShareOperation
 * - packages/api/src/yoga/plugins.ts › authBeforeExecutionPlugin
 * - packages/api/src/dao/ability.ts › readShape
 * - packages/core/src/ability/index.ts › defineAbilityFor (share grant)
 * - packages/api/src/dao/allowlist.ts › userRoleRule
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { expectData } from "../../support/graphql-result";
import { createShareLink, shareLogin } from "../../support/share";

const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id status } }";
const EVENT_UPDATE =
  "mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id status } }";

/** A location owned by the baseline contributor, a link to it and an open share session. */
const sharedLocation = async (status: number = PublishStatus.DRAFT) => {
  const api = await startTestApi();
  const ownerId = getBaseline().users.contributor.id;
  const loc = await getFactories().location({ status, ownerId });
  const link = await createShareLink("Location", loc.id);
  const session = await shareLogin(api, link.token);
  const as = { token: session.accessToken };
  return { api, loc, link, session, as, ownerId };
};

const locationData = async (id: number, status = PublishStatus.FORREVIEW) => {
  const row = await testDb().location.findUniqueOrThrow({ where: { id } });
  return {
    title: { de: `${row.title_de} neu`, en: row.title_en },
    slug: { de: row.slug_de, en: row.slug_en },
    owner: { connect: { id: row.ownerId } },
    status,
  };
};

const eventData = async (id: number, status = PublishStatus.FORREVIEW) => {
  const row = await testDb().event.findUniqueOrThrow({
    where: { id },
    include: { dates: true },
  });
  return {
    title: { de: row.title_de, en: row.title_en },
    slug: { de: row.slug_de, en: row.slug_en },
    owner: { connect: { id: row.ownerId } },
    isFree: row.isFree,
    organiser: row.organiser,
    ticketFee: row.ticketFee,
    status,
  };
};

const code = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;

describe("reads", () => {
  it("reads the shared record in every stage but trashed and deleted", async () => {
    const { api, loc, as } = await sharedLocation();

    for (const status of [
      PublishStatus.DRAFT,
      PublishStatus.FORREVIEW,
      PublishStatus.PUBLISHED,
      PublishStatus.REJECTED,
    ]) {
      await testDb().location.update({
        where: { id: loc.id },
        data: { status },
      });
      const res = await api.gql<{ location: { id: number; status: number } }>(
        "query ($id: Int!) { location(id: $id) { id status } }",
        { id: loc.id },
        as
      );
      expect(res.data?.location).toEqual({ id: loc.id, status });
    }
  });

  it("does not read another draft, and reads published content", async () => {
    const { api, as } = await sharedLocation();
    const draft = await getFactories().location({
      status: PublishStatus.DRAFT,
    });
    const published = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const query = "query ($id: Int!) { location(id: $id) { id } }";

    const other = await api.gql(query, { id: draft.id }, as);
    const open = await api.gql<{ location: { id: number } }>(
      query,
      { id: published.id },
      as
    );

    expect(other.data ?? null).toBeNull();
    expect(other.errors).toBeDefined();
    expect(open.data?.location.id).toBe(published.id);
  });

  it("a list shows the shared draft and the published records, and no other draft", async () => {
    const { api, loc, as } = await sharedLocation();
    const draft = await getFactories().location({
      status: PublishStatus.DRAFT,
    });
    const published = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });

    const res = await api.gql(
      "query { locations(pageSize: 100) { locations { id } } }",
      {},
      as
    );
    const ids = expectData<{
      locations: { locations: { id: number }[] };
    }>(res).locations.locations.map((l) => l.id);

    expect(ids).toContain(loc.id);
    expect(ids).toContain(published.id);
    expect(ids).not.toContain(draft.id);
  });

  it("filters a list by the public filters only: an owner filter is refused as for a visitor", async () => {
    const { api, as } = await sharedLocation();
    const query =
      "query ($where: JSON) { locations(where: $where) { totalCount } }";
    const owner = getBaseline().users.contributor.id;

    const anon = await api.gql(query, { where: { ownerId: owner } });
    const share = await api.gql(query, { where: { ownerId: owner } }, as);

    expect(anon.errors).toBeDefined();
    expect(share.errors?.map((e) => e.message)).toEqual(
      anon.errors?.map((e) => e.message)
    );
  });

  it("reads the taxonomies, the modules and the settings", async () => {
    const { api, as } = await sharedLocation();

    const res = await api.gql(
      `query { taxonomies { totalCount } modules { id } moduleTaxonomies(key: "event") { id } settings(scope: "frontend") { id } }`,
      {},
      as
    );

    expect(res.errors).toBeUndefined();
  });

  it("the owner of the shared record is null; an editor sees it", async () => {
    const { api, loc, as } = await sharedLocation();
    const editor = await api.loginAs("editor");
    const query =
      "query ($id: Int!) { location(id: $id) { id owner { id firstName } } }";

    const share = await api.gql<{ location: { owner: unknown } }>(
      query,
      { id: loc.id },
      as
    );
    const staff = await api.gql<{ location: { owner: unknown } }>(
      query,
      { id: loc.id },
      { as: editor }
    );

    expect(share.errors).toBeUndefined();
    expect(share.data?.location.owner).toBeNull();
    expect(staff.data?.location.owner).not.toBeNull();
  });

  it("the meta of an event is filtered as for the public: no submitter contact data", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      status: PublishStatus.DRAFT,
      meta: {
        suggestionSubmitters: [{ email: "someone@example.org" }],
        suggestionComments: "hello",
        other: 1,
      },
    });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    const editor = await api.loginAs("editor");
    const query = "query ($id: Int!) { event(id: $id) { id meta } }";

    const share = await api.gql<{ event: { meta: unknown } }>(
      query,
      { id: ev.id },
      { token: session.accessToken }
    );
    const staff = await api.gql<{ event: { meta: Record<string, unknown> } }>(
      query,
      { id: ev.id },
      { as: editor }
    );

    expect(share.data?.event.meta).toEqual({ other: 1 });
    expect(Object.keys(staff.data?.event.meta ?? {})).toContain(
      "suggestionSubmitters"
    );
  });

  it("a trashed record is not read any more", async () => {
    const { api, loc, as } = await sharedLocation();
    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.TRASHED },
    });

    const res = await api.gql(
      "query ($id: Int!) { location(id: $id) { id } }",
      { id: loc.id },
      as
    );

    expect(res.data ?? null).toBeNull();
    expect(code(res)).toBe("UNAUTHENTICATED");
  });
});

describe("operations outside the list are refused before they run", () => {
  const REFUSED = [
    ["a list of users", "query { users { totalCount } }"],
    ["a list of events", "query { events { totalCount } }"],
    ["a list of tours", "query { tours { totalCount } }"],
    ["the admin users", `query { adminUsers(roles: ["editor"]) { id } }`],
    ["the images list", "query { images { totalCount } }"],
    ["a data export", `query { dataExportRead(id: 1, type: "event") { id } }`],
    [
      "a location create",
      "mutation { locationCreate(data: { title: {}, slug: {}, owner: {}, status: 1 }) { id } }",
    ],
    ["a location delete", "mutation { locationDelete(id: 1) { result } }"],
    [
      "an event create",
      `mutation { eventCreate(data: { title: {}, slug: {}, owner: {}, status: 1, isFree: false, organiser: "", ticketFee: "" }) { id } }`,
    ],
    [
      "an image update",
      "mutation { imageUpdate(id: 1, data: { meta: {}, ownerId: 1 }) { id } }",
    ],
    [
      "a user create",
      `mutation { userCreate(scope: "backend", data: { acceptedTerms: true, email: "a@b.de", firstName: "A", lastName: "B", ownsContentOnDelete: false, ownsEventImports: false, ownsSubmittedSuggestions: false, password: "long-enough-password", role: "administrator", userBanned: false }) { id } }`,
    ],
    ["the admin logout", "mutation { authLogout(userId: 0) { result } }"],
    [
      "the admin refresh",
      `mutation { authRefresh(scope: "backend") { tokens { access { token } } } }`,
    ],
    [
      "a second share login",
      `mutation { authShareLogin(token: "${"A".repeat(43)}") { recordId } }`,
    ],
    [
      "a root fragment",
      "query { ...F } fragment F on Query { users { totalCount } }",
    ],
    [
      "an allowed field next to a refused one",
      "query { location(id: 1) { id } users { totalCount } }",
    ],
  ] as const;

  it.each(REFUSED)("%s: FORBIDDEN, data null", async (_name, doc) => {
    const { api, as } = await sharedLocation();

    const res = await api.gql(doc, {}, as);

    expect(code(res)).toBe("FORBIDDEN");
    expect(res.data ?? null).toBeNull();
  });

  it("a refused write changes nothing", async () => {
    const { api, loc, as } = await sharedLocation();
    const before = await testDb().location.count();

    await api.gql("mutation { locationDelete(id: 1) { result } }", {}, as);
    await api.gql(
      `mutation { locationDelete(id: ${loc.id}) { result } }`,
      {},
      as
    );
    await api.gql(
      "mutation ($data: LocationUpsertInput!) { locationCreate(data: $data) { id } }",
      {
        data: {
          ...(await locationData(loc.id)),
          title: { de: "new", en: "new" },
        },
      },
      as
    );

    expect(await testDb().location.count()).toBe(before);
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: loc.id } }))
        .status
    ).toBe(PublishStatus.DRAFT);
  });

  it("the allowed operations of the session itself run", async () => {
    const { api, session } = await sharedLocation();

    const res = await api.gql(
      "mutation { authShareRefresh { recordId } }",
      {},
      { token: session.accessToken, cookie: session.cookie }
    );

    expect(res.errors).toBeUndefined();
  });
});

describe("saves", () => {
  it("saves the shared record with the status FORREVIEW and the stored owner", async () => {
    const { api, loc, as } = await sharedLocation();

    const res = await api.gql<{
      locationUpdate: { id: number; status: number };
    }>(LOCATION_UPDATE, { id: loc.id, data: await locationData(loc.id) }, as);

    expect(res.errors).toBeUndefined();
    expect(res.data?.locationUpdate).toEqual({
      id: loc.id,
      status: PublishStatus.FORREVIEW,
    });
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: loc.id },
    });
    expect(row.title_de).toMatch(/ neu$/);
    expect(row.ownerId).toBe(getBaseline().users.contributor.id);
  });

  it("does not save another record, existing or not, of the same kind", async () => {
    const { api, as } = await sharedLocation();
    const other = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });

    const existing = await api.gql(
      LOCATION_UPDATE,
      { id: other.id, data: await locationData(other.id) },
      as
    );
    const missing = await api.gql(
      LOCATION_UPDATE,
      { id: other.id + 500, data: await locationData(other.id) },
      as
    );

    expect(code(existing)).toBe("FORBIDDEN");
    expect(code(missing)).toBe("NOT_FOUND");
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: other.id } }))
        .title_de
    ).not.toMatch(/ neu$/);
  });

  it("a location link does not save an event of the same id", async () => {
    const { api, loc, as } = await sharedLocation();
    const ev = await getFactories().event({ status: PublishStatus.DRAFT });

    const res = await api.gql(
      EVENT_UPDATE,
      { id: ev.id, data: await eventData(ev.id) },
      as
    );

    expect(loc.id).toBe(ev.id);
    expect(code(res)).toBe("FORBIDDEN");
  });

  it("a change of the owner is refused", async () => {
    const { api, loc, as } = await sharedLocation();
    const data = {
      ...(await locationData(loc.id)),
      owner: { connect: { id: getBaseline().users.editor.id } },
    };

    const res = await api.gql(LOCATION_UPDATE, { id: loc.id, data }, as);

    expect(code(res)).toBe("FORBIDDEN");
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: loc.id } }))
        .ownerId
    ).toBe(getBaseline().users.contributor.id);
  });

  it("an event link refuses a change of the owner and of isImported", async () => {
    const api = await startTestApi();
    const ownerId = getBaseline().users.contributor.id;
    const ev = await getFactories().event({
      status: PublishStatus.DRAFT,
      ownerId,
    });
    const link = await createShareLink("Event", ev.id);
    const as = { token: (await shareLogin(api, link.token)).accessToken };
    const base = await eventData(ev.id);

    const owner = await api.gql(
      EVENT_UPDATE,
      {
        id: ev.id,
        data: {
          ...base,
          owner: { connect: { id: getBaseline().users.editor.id } },
        },
      },
      as
    );
    const imported = await api.gql(
      EVENT_UPDATE,
      { id: ev.id, data: { ...base, isImported: true } },
      as
    );

    expect(code(owner)).toBe("FORBIDDEN");
    expect(code(imported)).toBe("FORBIDDEN");
    const after = await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
    });
    expect(after.ownerId).toBe(ownerId);
    expect(after.isImported).toBe(false);
  });
});

describe("the role share belongs to no account", () => {
  it.each(["share", "preview", "api"])(
    "userCreate with the role %s is refused",
    async (role) => {
      const api = await startTestApi();
      const admin = await api.loginAs("administrator");

      const res = await api.gql(
        `mutation ($data: UserCreateInput!) { userCreate(scope: "backend", data: $data) { id } }`,
        {
          data: {
            acceptedTerms: true,
            email: `${role}@example.org`,
            firstName: "A",
            lastName: "B",
            ownsContentOnDelete: false,
            ownsEventImports: false,
            ownsSubmittedSuggestions: false,
            password: "long-enough-password",
            role,
            userBanned: false,
          },
        },
        { as: admin }
      );

      expect(res.errors).toBeDefined();
      expect(await testDb().user.count({ where: { role } })).toBe(0);
    }
  );

  it("userUpdate to the role share is refused and the role stays", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const editor = getBaseline().users.editor;

    const res = await api.gql(
      `mutation ($id: Int!, $data: UserUpdateInput!) { userUpdate(scope: "backend", id: $id, data: $data) { result } }`,
      { id: editor.id, data: { role: "share" } },
      { as: admin }
    );

    expect(res.errors).toBeDefined();
    expect(
      (await testDb().user.findUniqueOrThrow({ where: { id: editor.id } })).role
    ).toBe("editor");
  });
});
