/**
 * The operations that hand out, list, change and end edit links. Editors and administrators manage
 * links; everyone else is refused. The URL with the token is answered once; the list never carries it
 * and the database holds only its hash.
 *
 * Targets:
 * - packages/api/src/schema/shareLink.ts › shareLinkCreate, shareLinkReplace, shareLinkRevoke, shareLinks
 * - packages/api/src/services/serviceShareLink.ts › shareLinkCreate, shareLinkReplace, shareLinkRevoke
 * - packages/api/src/dao/shareLink.ts › daoShareLinksActiveOf, daoShareLinkEndIfOpen
 */
import { createHash } from "node:crypto";
import { addDays, addHours, addMinutes } from "date-fns";
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { expectData } from "../../support/graphql-result";
import {
  createShareLink,
  shareLogin,
  shareLoginRaw,
} from "../../support/share";
import { TEST_ENV } from "../../support/env";

const LINK_FIELDS =
  "id subject recordId note createdAt expiresAt lastUsedAt lastSavedAt createdBy { id firstName lastName }";
const CREATE = `mutation ($subject: ShareSubject!, $id: Int!, $expiresAt: DateTime, $note: String) {
  shareLinkCreate(subject: $subject, id: $id, expiresAt: $expiresAt, note: $note) { url link { ${LINK_FIELDS} } }
}`;
const REPLACE = `mutation ($id: Int!, $expiresAt: DateTime!) {
  shareLinkReplace(id: $id, expiresAt: $expiresAt) { url link { ${LINK_FIELDS} } }
}`;
const REVOKE = "mutation ($id: Int!) { shareLinkRevoke(id: $id) { result } }";
const LIST = `query ($subject: ShareSubject!, $id: Int!) { shareLinks(subject: $subject, id: $id) { ${LINK_FIELDS} } }`;

interface Created {
  shareLinkCreate: {
    url: string;
    link: {
      id: number;
      subject: string;
      recordId: number;
      note: string;
      expiresAt: string;
      createdBy: { id: number } | null;
    };
  };
}

const code = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;

const setUp = async () => {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  const loc = await getFactories().location({
    status: PublishStatus.PUBLISHED,
  });
  const ev = await getFactories().event({ status: PublishStatus.PUBLISHED });
  return { api, editor, loc, ev };
};

const tokenOf = (url: string) => url.split("#")[1] ?? "";

describe("who manages links", () => {
  it("lets an editor and an administrator create, list and revoke a link", async () => {
    const { api, loc, ev } = await setUp();

    for (const role of ["editor", "administrator"] as const) {
      const session = await api.loginAs(role);
      const made = await api.gql<Created>(
        CREATE,
        { subject: "Location", id: loc.id },
        { as: session }
      );
      const { link } = expectData<Created>(made).shareLinkCreate;
      expect(link.createdBy?.id).toBe(session.user.id);

      const listed = await api.gql<{ shareLinks: { id: number }[] }>(
        LIST,
        { subject: "Location", id: loc.id },
        { as: session }
      );
      expect(
        expectData<{ shareLinks: { id: number }[] }>(listed).shareLinks.map(
          (l) => l.id
        )
      ).toContain(link.id);

      const revoked = await api.gql(REVOKE, { id: link.id }, { as: session });
      expect(
        expectData<{ shareLinkRevoke: { result: boolean } }>(revoked)
          .shareLinkRevoke.result
      ).toBe(true);
    }

    const event = await api.gql<Created>(
      CREATE,
      { subject: "Event", id: ev.id },
      { as: await api.loginAs("editor") }
    );
    expect(expectData<Created>(event).shareLinkCreate.link.subject).toBe(
      "Event"
    );
  });

  it("refuses a contributor, the role user and a visitor on every link operation", async () => {
    const { api, loc } = await setUp();
    const link = await createShareLink("Location", loc.id);
    const operations: [string, string, Record<string, unknown>][] = [
      ["create", CREATE, { subject: "Location", id: loc.id }],
      ["list", LIST, { subject: "Location", id: loc.id }],
      ["revoke", REVOKE, { id: link.id }],
      ["replace", REPLACE, { id: link.id, expiresAt: addDays(new Date(), 5) }],
    ];
    const callers = [
      await api.loginAs("contributor"),
      await api.loginAs("user"),
      null,
    ];

    for (const caller of callers)
      for (const [, document, variables] of operations) {
        const res = await api.gql(
          document,
          variables,
          caller ? { as: caller } : {}
        );
        expect(code(res)).toBe("FORBIDDEN");
      }

    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .revokedAt
    ).toBeNull();
    expect(
      await testDb().shareLink.count({ where: { locationId: loc.id } })
    ).toBe(1);
  });

  it("refuses a link holder: the operations are not on the share list", async () => {
    const { api, loc } = await setUp();
    const link = await createShareLink("Location", loc.id);
    const session = await shareLogin(api, link.token);

    const res = await api.gql(
      CREATE,
      { subject: "Location", id: loc.id },
      { token: session.accessToken }
    );

    expect(code(res)).toBe("FORBIDDEN");
  });
});

describe("shareLinkCreate", () => {
  it("answers the URL once, in the form <admin base>/share#<43 characters>, and the database holds only the hash", async () => {
    const { api, editor, loc } = await setUp();

    const res = await api.gql<Created>(
      CREATE,
      { subject: "Location", id: loc.id, note: "for the organiser" },
      { as: editor }
    );
    const { url, link } = expectData<Created>(res).shareLinkCreate;

    const base = String(TEST_ENV.BASE_URL_BACKEND).replace(/\/$/, "");
    expect(url).toMatch(
      new RegExp(
        `^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/share#[A-Za-z0-9_-]{43}$`
      )
    );

    const row = await testDb().shareLink.findUniqueOrThrow({
      where: { id: link.id },
    });
    expect(row.tokenHash).toBe(
      createHash("sha256").update(tokenOf(url)).digest("hex")
    );
    expect(JSON.stringify(row)).not.toContain(tokenOf(url));
    expect(row.note).toBe("for the organiser");
    expect(row.createdById).toBe(editor.user.id);

    // the answered token opens the link
    const login = await shareLoginRaw(api, tokenOf(url));
    expect(login.res.errors).toBeUndefined();
  });

  it("defaults the expiry to 14 days", async () => {
    const { api, editor, loc } = await setUp();

    const res = await api.gql<Created>(
      CREATE,
      { subject: "Location", id: loc.id },
      { as: editor }
    );
    const expiresAt = new Date(
      expectData<Created>(res).shareLinkCreate.link.expiresAt
    );

    expect(
      Math.abs(expiresAt.getTime() - addDays(new Date(), 14).getTime())
    ).toBeLessThan(60_000);
  });

  it("accepts the ends of the range and refuses what lies outside it", async () => {
    const { api, editor, loc } = await setUp();
    const create = (expiresAt: Date) =>
      api.gql<Created>(
        CREATE,
        { subject: "Location", id: loc.id, expiresAt },
        { as: editor }
      );

    expect(
      (await create(addMinutes(addHours(new Date(), 1), 2))).errors
    ).toBeUndefined();
    expect((await create(addDays(new Date(), 89))).errors).toBeUndefined();

    for (const bad of [
      addMinutes(new Date(), 30),
      new Date(Date.now() - 1000),
      addDays(new Date(), 91),
    ]) {
      const res = await create(bad);
      expect(code(res)).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid expiresAt input");
    }
  });

  it("takes a note of 200 characters and refuses a longer one", async () => {
    const { api, editor, loc } = await setUp();
    const create = (note: string) =>
      api.gql<Created>(
        CREATE,
        { subject: "Location", id: loc.id, note },
        { as: editor }
      );

    expect((await create("x".repeat(200))).errors).toBeUndefined();
    const res = await create("x".repeat(201));

    expect(code(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid note input");
  });

  it("answers NOT_FOUND for an unknown record and BAD_USER_INPUT for a trashed or deleted one", async () => {
    const { api, editor } = await setUp();
    const trashed = await getFactories().location({
      status: PublishStatus.TRASHED,
    });
    const deleted = await getFactories().event({
      status: PublishStatus.DELETED,
    });
    const create = (subject: string, id: number) =>
      api.gql(CREATE, { subject, id }, { as: editor });

    expect(code(await create("Location", 999999))).toBe("NOT_FOUND");
    for (const res of [
      await create("Location", trashed.id),
      await create("Event", deleted.id),
    ]) {
      expect(code(res)).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid id input");
    }
    expect(await testDb().shareLink.count()).toBe(0);
  });

  it("allows several open links for one record", async () => {
    const { api, editor, loc } = await setUp();

    for (let i = 0; i < 2; i += 1)
      expect(
        (
          await api.gql(
            CREATE,
            { subject: "Location", id: loc.id },
            { as: editor }
          )
        ).errors
      ).toBeUndefined();

    const listed = await api.gql<{ shareLinks: { id: number }[] }>(
      LIST,
      { subject: "Location", id: loc.id },
      { as: editor }
    );
    expect(
      expectData<{ shareLinks: unknown[] }>(listed).shareLinks
    ).toHaveLength(2);
  });
});

describe("shareLinks", () => {
  it("lists the open links of the record, newest first, without a token, and leaves out revoked and expired ones", async () => {
    const { api, editor, loc, ev } = await setUp();
    const first = await createShareLink("Location", loc.id, { note: "first" });
    await createShareLink("Location", loc.id, { revoked: true });
    await createShareLink("Location", loc.id, {
      expiresAt: new Date(Date.now() + 60_000),
    });
    await testDb().shareLink.updateMany({
      where: { locationId: loc.id, note: "" },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const third = await createShareLink("Location", loc.id, { note: "third" });
    await createShareLink("Event", ev.id, { note: "other record" });

    const res = await api.gql<{
      shareLinks: {
        id: number;
        note: string;
        createdBy: { id: number } | null;
      }[];
    }>(LIST, { subject: "Location", id: loc.id }, { as: editor });
    const list = expectData<{ shareLinks: { id: number; note: string }[] }>(
      res
    ).shareLinks;

    expect(list.map((l) => l.id)).toEqual([third.id, first.id]);
    expect(list.map((l) => l.note)).toEqual(["third", "first"]);
    expect(JSON.stringify(res.data)).not.toContain(first.token);
    expect(JSON.stringify(res.data)).not.toMatch(/tokenHash|token"/);
  });

  it("has no field that carries the token or its hash", async () => {
    const { api, editor, loc } = await setUp();
    await createShareLink("Location", loc.id);

    const res = await api.gql(
      "query ($id: Int!) { shareLinks(subject: Location, id: $id) { tokenHash } }",
      { id: loc.id },
      { as: editor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBeDefined();
    expect(res.data ?? null).toBeNull();
  });
});

describe("shareLinkRevoke", () => {
  it("ends the link and its sessions, and a second call answers true again", async () => {
    const { api, editor, loc } = await setUp();
    const link = await createShareLink("Location", loc.id);
    const session = await shareLogin(api, link.token);

    for (let i = 0; i < 2; i += 1) {
      const res = await api.gql<{ shareLinkRevoke: { result: boolean } }>(
        REVOKE,
        { id: link.id },
        { as: editor }
      );
      expect(
        expectData<{ shareLinkRevoke: { result: boolean } }>(res)
          .shareLinkRevoke.result
      ).toBe(true);
    }

    expect(
      await testDb().shareSession.count({ where: { shareLinkId: link.id } })
    ).toBe(0);
    const row = await testDb().shareLink.findUniqueOrThrow({
      where: { id: link.id },
    });
    expect(row.revokedAt).not.toBeNull();
    expect(
      (await shareLoginRaw(api, link.token)).res.errors?.[0]?.message
    ).toBe("Invalid share link");

    const read = await api.gql(
      "query ($id: Int!) { location(id: $id) { id } }",
      { id: loc.id },
      { token: session.accessToken }
    );
    expect(code(read)).toBe("UNAUTHENTICATED");
  });

  it("answers NOT_FOUND for an unknown link", async () => {
    const { api, editor } = await setUp();

    const res = await api.gql(REVOKE, { id: 999999 }, { as: editor });

    expect(code(res)).toBe("NOT_FOUND");
  });
});

describe("shareLinkReplace", () => {
  it("ends the old link with its sessions and answers a new URL with the same note in one step", async () => {
    const { api, editor, loc } = await setUp();
    const old = await createShareLink("Location", loc.id, { note: "keep me" });
    const session = await shareLogin(api, old.token);
    const expiresAt = addDays(new Date(), 30);

    const res = await api.gql<Created>(
      REPLACE,
      { id: old.id, expiresAt },
      { as: editor }
    );
    const { url, link } = expectData<{
      shareLinkReplace: Created["shareLinkCreate"];
    }>(res).shareLinkReplace;

    expect(link.id).not.toBe(old.id);
    expect(link.note).toBe("keep me");
    expect(link.recordId).toBe(loc.id);
    expect(new Date(link.expiresAt).getTime()).toBe(expiresAt.getTime());
    expect(link.createdBy?.id).toBe(editor.user.id);

    const oldRow = await testDb().shareLink.findUniqueOrThrow({
      where: { id: old.id },
    });
    expect(oldRow.revokedAt).not.toBeNull();
    expect(
      await testDb().shareSession.count({ where: { shareLinkId: old.id } })
    ).toBe(0);
    expect((await shareLoginRaw(api, old.token)).res.errors?.[0]?.message).toBe(
      "Invalid share link"
    );
    expect((await shareLoginRaw(api, tokenOf(url))).res.errors).toBeUndefined();

    const open = await testDb().shareLink.count({
      where: { locationId: loc.id, revokedAt: null },
    });
    expect(open).toBe(1);
    const read = await api.gql(
      "query ($id: Int!) { location(id: $id) { id } }",
      { id: loc.id },
      { token: session.accessToken }
    );
    expect(code(read)).toBe("UNAUTHENTICATED");
  });

  it("refuses a link that is revoked, expired or whose record is trashed, and changes nothing", async () => {
    const { api, editor, loc } = await setUp();
    const revoked = await createShareLink("Location", loc.id, {
      revoked: true,
    });
    const expired = await createShareLink("Location", loc.id);
    await testDb().shareLink.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const live = await createShareLink("Location", loc.id);
    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.TRASHED },
    });
    const before = await testDb().shareLink.count();

    for (const link of [revoked, expired, live]) {
      const res = await api.gql(
        REPLACE,
        { id: link.id, expiresAt: addDays(new Date(), 5) },
        { as: editor }
      );
      expect(code(res)).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid id input");
    }

    expect(await testDb().shareLink.count()).toBe(before);
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: live.id } }))
        .revokedAt
    ).toBeNull();
  });

  it("refuses an expiry outside the range and a link that does not exist, and leaves the old link open", async () => {
    const { api, editor, loc } = await setUp();
    const link = await createShareLink("Location", loc.id);

    const tooFar = await api.gql(
      REPLACE,
      { id: link.id, expiresAt: addDays(new Date(), 120) },
      { as: editor }
    );
    const unknown = await api.gql(
      REPLACE,
      { id: 999999, expiresAt: addDays(new Date(), 5) },
      { as: editor }
    );

    expect(tooFar.errors?.[0]?.message).toBe("Invalid expiresAt input");
    expect(code(unknown)).toBe("NOT_FOUND");
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .revokedAt
    ).toBeNull();
  });
});
