/**
 * Preview reads: the public frontend sends a preview token as `Authorization: Bearer` with its
 * preview documents (event, location, page, tour and the homepage) so that editors can see
 * records that are not published yet. The documents come from the recorded frontend fixture,
 * the token is the one `authLogin` issues, and it is sent the way the frontend sends it: the
 * token only, no refresh cookie.
 *
 * Owner decision: a preview token is accepted on the frontend's preview documents and lifts
 * the published-only filter there. A preview token that is not accepted there (expired, revoked,
 * bad signature) and a Bearer that cannot be read at all run the operation as an anonymous
 * caller; a token that claims to be an access token is refused there with the refresh hint, as
 * everywhere. Operations outside the preview documents are not covered here.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi, type GqlResult } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import {
  previewDocuments,
  type FrontendDocument,
} from "../../support/frontend-documents";
import { makeToken } from "../../support/tokens";
import { AUTH_LOGIN } from "./documents";
import { expectFound } from "../../support/graphql-result";

type Field = "event" | "location" | "page" | "tour";
interface Seeded {
  id: number;
  slug: string;
}
/** What the preview documents answer that these tests read. */
interface PreviewData {
  event?: { id: number } | null;
  location?: { id: number } | null;
  page?: { id: number } | null;
  tour?: { id: number; tourStops: unknown[]; tourStopCount: number } | null;
  homepage?: unknown;
  frontendSettings?: unknown;
}
interface PreviewCase {
  field: Field | null;
  /** a record of the field type with the given status and owner (a tour comes with one stop at a location of the same status) */
  seed?: (status: number, ownerId: number) => Promise<Seeded>;
  /** extra assertions on the data of a preview read of a DRAFT record */
  extra?: (data: PreviewData | null | undefined) => void;
}

const CASES: Record<string, PreviewCase> = {
  eventQuery: {
    field: "event",
    seed: async (status, ownerId) => {
      const e = await getFactories().event({ status, ownerId });
      return { id: e.id, slug: e.slug.de };
    },
  },
  locationQuery: {
    field: "location",
    seed: async (status, ownerId) => {
      const l = await getFactories().location({ status, ownerId });
      return { id: l.id, slug: l.slug.de };
    },
  },
  pageQuery: {
    field: "page",
    seed: async (status, ownerId) => {
      const p = await getFactories().page({ status, ownerId });
      return { id: p.id, slug: p.slug.de };
    },
  },
  tourQuery: {
    field: "tour",
    seed: async (status, ownerId) => {
      const f = getFactories();
      const tour = await f.tour({ status, ownerId });
      const location = await f.location({ status, ownerId });
      await f.tourStop({ tourId: tour.id, locationId: location.id, ownerId });
      return { id: tour.id, slug: tour.slug.de };
    },
    extra: (data) => {
      expect(data?.tour?.tourStops).toHaveLength(1);
      expect(data?.tour?.tourStopCount).toBe(1);
    },
  },
  homepageQuery: { field: null },
};

const seedEvent = expectFound(CASES.eventQuery.seed, "seed of the event case");

const docs = previewDocuments();
const fieldDocs = docs.filter((d) => CASES[d.name]?.field);
const doc = (name: string): FrontendDocument => {
  const d = docs.find((x) => x.name === name);
  if (!d) throw new Error(`no preview document ${name} in the fixture`);
  return d;
};

const previewToken = async (
  role: "editor" | "contributor"
): Promise<string> => {
  const api = await startTestApi();
  const user = getBaseline().users[role];
  const res = await api.gql<{
    authLogin?: {
      tokens?: { preview?: { token?: string | null } | null } | null;
    } | null;
  }>(AUTH_LOGIN, {
    scope: "backend",
    email: user.email,
    password: user.password,
  });
  const token = res.data?.authLogin?.tokens?.preview?.token;
  if (!token)
    throw new Error(
      `no preview token for ${role}: ${JSON.stringify(res.errors ?? res.data)}`
    );
  return token;
};

const read = async (
  d: FrontendDocument,
  variables: Record<string, unknown>,
  token?: string
): Promise<GqlResult<PreviewData>> => {
  const api = await startTestApi();
  return api.gql<PreviewData>(
    d.source,
    variables,
    token ? { token } : undefined
  );
};

describe("preview reads through the frontend's documents", () => {
  it("the preview cases cover exactly the frontend's preview documents", () => {
    expect(Object.keys(CASES).sort()).toEqual(docs.map((d) => d.name).sort());
  });

  it.each(fieldDocs.map((d) => [CASES[d.name].field, d.name] as const))(
    "an editor's preview token as Bearer reads a DRAFT %s through the frontend's %s",
    async (field, name) => {
      const c = CASES[name];
      const seed = expectFound(c.seed, "seed of the case");
      const key = expectFound(field, "field of the case");
      const d = doc(name);
      const editorId = getBaseline().users.editor.id;
      const token = await previewToken("editor");

      const published = await seed(PublishStatus.PUBLISHED, editorId);
      const reference = await read(d, { slug: published.slug });
      expect(reference.errors).toBeUndefined();
      expect(reference.data?.[key]?.id).toBe(published.id);

      const draft = await seed(PublishStatus.DRAFT, editorId);
      const anonymous = await read(d, { slug: draft.slug });
      expect(anonymous.data?.[key] ?? null).toBeNull();

      const preview = await read(d, { slug: draft.slug }, token);
      expect(preview.errors).toBeUndefined();
      expect(preview.data?.[key]?.id).toBe(draft.id);
      expect(preview.data?.frontendSettings).toEqual(
        reference.data?.frontendSettings
      );
      c.extra?.(preview.data);
    }
  );

  it("an editor's preview token as Bearer gets the frontend's homepageQuery without errors and with the same homepage and settings as an anonymous caller", async () => {
    const f = getFactories();
    const d = doc("homepageQuery");
    const location = await f.location({ status: PublishStatus.PUBLISHED });
    await f.setting({
      scope: "homepage",
      key: "highlights",
      json: [{ type: "location", id: location.id, item: { id: location.id } }],
    });
    const token = await previewToken("editor");

    const anonymous = await read(d, {});
    expect(anonymous.errors).toBeUndefined();
    const preview = await read(d, {}, token);
    expect(preview.errors).toBeUndefined();
    expect(preview.data?.homepage).toEqual(anonymous.data?.homepage);
    expect(preview.data?.frontendSettings).toEqual(
      anonymous.data?.frontendSettings
    );
  });

  it.each(fieldDocs.map((d) => [CASES[d.name].field, d.name] as const))(
    "a contributor's preview token as Bearer reads the contributor's own DRAFT %s through the frontend's %s",
    async (field, name) => {
      const c = CASES[name];
      const seed = expectFound(c.seed, "seed of the case");
      const key = expectFound(field, "field of the case");
      const d = doc(name);
      const contributorId = getBaseline().users.contributor.id;
      const token = await previewToken("contributor");

      const draft = await seed(PublishStatus.DRAFT, contributorId);
      const anonymous = await read(d, { slug: draft.slug });
      expect(anonymous.data?.[key] ?? null).toBeNull();

      const preview = await read(d, { slug: draft.slug }, token);
      expect(preview.errors).toBeUndefined();
      expect(preview.data?.[key]?.id).toBe(draft.id);
      c.extra?.(preview.data);
    }
  );

  it("an expired preview token on the frontend's eventQuery is ignored and the published event is served as to an anonymous caller", async () => {
    const d = doc("eventQuery");
    const editor = getBaseline().users.editor;
    await startTestApi();
    const expired = await makeToken({
      userId: editor.id,
      type: "preview",
      expired: true,
    });
    const published = await seedEvent(PublishStatus.PUBLISHED, editor.id);
    const draft = await seedEvent(PublishStatus.DRAFT, editor.id);

    const served = await read(d, { slug: published.slug }, expired);
    expect(served.errors).toBeUndefined();
    expect(served.data?.event?.id).toBe(published.id);

    const hidden = await read(d, { slug: draft.slug }, expired);
    expect(hidden.data?.event ?? null).toBeNull();
  });
});

describe("a Bearer that is not accepted on the frontend's preview documents", () => {
  type Case = [string, (userId: number) => Promise<string>];

  // owner decision: the website has no session to refresh, so these read as an anonymous caller
  const anonymous: Case[] = [
    [
      "a revoked preview token (the user's token version moved on)",
      async (userId) => {
        const token = await makeToken({ userId, type: "preview" });
        await testDb().user.update({
          where: { id: userId },
          data: { tokenVersion: { increment: 1 } },
        });
        return token;
      },
    ],
    [
      "a preview token of a banned user",
      async (userId) => {
        const token = await makeToken({ userId, type: "preview" });
        await testDb().user.update({
          where: { id: userId },
          data: { userBanned: true },
        });
        return token;
      },
    ],
    [
      "a preview token signed with another secret",
      (userId) =>
        makeToken({ userId, type: "preview", secret: "another secret" }),
    ],
    ["a string that is no token", async () => "not-a-token"],
  ];

  // the admin app reads `event` and `tour` too: its broken session still gets the refresh hint
  const refused: Case[] = [
    [
      "an expired access token",
      (userId) => makeToken({ userId, type: "access", expired: true }),
    ],
    [
      "an access token signed with another secret",
      (userId) =>
        makeToken({ userId, type: "access", secret: "another secret" }),
    ],
  ];

  it.each(anonymous.map(([name]) => name))(
    "%s reads like an anonymous caller: the published event without errors, the draft not found",
    async (name) => {
      const d = doc("eventQuery");
      await startTestApi();
      const editor = await getFactories().user({ role: "editor" });
      const published = await seedEvent(PublishStatus.PUBLISHED, editor.id);
      const draft = await seedEvent(PublishStatus.DRAFT, editor.id);
      const token = await expectFound(
        anonymous.find(([n]) => n === name),
        "anonymous token"
      )[1](editor.id);

      const served = await read(d, { slug: published.slug }, token);
      expect(served.status).toBe(200);
      expect(served.errors).toBeUndefined();
      expect(served.data?.event?.id).toBe(published.id);

      const hidden = await read(d, { slug: draft.slug }, token);
      expect(hidden.status).toBe(200);
      expect(hidden.data?.event ?? null).toBeNull();
      expect(hidden.errors?.map((e) => e.extensions?.code)).toEqual([
        "NOT_FOUND",
      ]);
    }
  );

  it.each(refused.map(([name]) => name))(
    "%s is refused with the refresh hint",
    async (name) => {
      const d = doc("eventQuery");
      await startTestApi();
      const editor = await getFactories().user({ role: "editor" });
      const published = await seedEvent(PublishStatus.PUBLISHED, editor.id);
      const token = await expectFound(
        refused.find(([n]) => n === name),
        "refused token"
      )[1](editor.id);

      const res = await read(d, { slug: published.slug }, token);

      expect(res.data).toBeNull();
      expect(res.errors?.map((e) => e.extensions?.code)).toEqual([
        "UNAUTHENTICATED",
      ]);
    }
  );
});
