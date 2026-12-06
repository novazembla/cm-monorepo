/**
 * The preview of an edit link's holder: `previewTicket` in a share session answers a ticket whose token reads
 * the shared record in any stage but trashed and deleted, plus published content, and nothing else. The
 * token carries the session of its link: it ends with the link (the reads then run as a visitor's) and is
 * refused on every operation but the preview reads.
 *
 * Targets:
 * - packages/api/src/schema/auth.ts › previewTicket (mayAskForPreviewTicket, previewTokenFor)
 * - packages/api/src/auth/authenticateRequest.ts › authenticateRequest (share preview token)
 * - packages/api/src/services/serviceShareLink.ts › shareTokenGenerate
 */
import jwt from "jsonwebtoken";
import { addMinutes } from "date-fns";
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi, type TestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { previewDocuments } from "../../support/frontend-documents";
import { expectFound } from "../../support/graphql-result";
import {
  TEST_PREVIEW_KEY,
  openPreviewTicket,
} from "../../support/preview-ticket";
import {
  createShareLink,
  shareLogin,
  type ShareSession,
} from "../../support/share";
import { makeShareToken } from "../../support/tokens";

const PREVIEW_TICKET = /* GraphQL */ `
  mutation previewTicket($path: String!) {
    previewTicket(path: $path) { ticket expires }
  }
`;

const locationQuery = () =>
  expectFound(
    previewDocuments().find((d) => d.name === "locationQuery"),
    "locationQuery document"
  ).source;
const eventQuery = () =>
  expectFound(
    previewDocuments().find((d) => d.name === "eventQuery"),
    "eventQuery document"
  ).source;

/** A draft location with a link and a session. */
const sharedDraft = async () => {
  const api = await startTestApi();
  const loc = await getFactories().location({ status: PublishStatus.DRAFT });
  const link = await createShareLink("Location", loc.id);
  const session = await shareLogin(api, link.token);
  return { api, loc, link, session };
};

const ticketOf = async (api: TestApi, session: ShareSession, path = "/x") => {
  const res = await api.gql<{
    previewTicket?: { ticket: string; expires: string } | null;
  }>(PREVIEW_TICKET, { path }, { token: session.accessToken });
  const answer = expectFound(res.data?.previewTicket, "ticket answer");
  return expectFound(
    openPreviewTicket(answer.ticket, TEST_PREVIEW_KEY),
    "opened ticket"
  );
};

const readLocation = (api: TestApi, slug: string, token?: string) =>
  api.gql<{ location?: { id: number } | null }>(
    locationQuery(),
    { slug },
    token ? { token } : {}
  );

describe("previewTicket in a share session", () => {
  it("answers a ticket that the website's key opens, with the path and a lifetime of 120 seconds", async () => {
    const { api, session } = await sharedDraft();

    const opened = await ticketOf(api, session, "/location/some-slug?x=1");

    expect(opened.path).toBe("/location/some-slug?x=1");
    expect(Math.abs(opened.exp - Date.now() / 1000 - 120)).toBeLessThanOrEqual(
      2
    );
  });

  it("its token is a preview token of the session, without a user, living as long as a preview token and never past the link", async () => {
    const { api, link, session } = await sharedDraft();

    const { token } = await ticketOf(api, session);
    const payload = jwt.decode(token) as {
      type: string;
      user?: unknown;
      share: {
        linkId: number;
        sessionId: number;
        subject: string;
        recordId: number;
      };
      exp: number;
      iat: number;
    };

    expect(payload.type).toBe("preview");
    expect(payload.user).toBeUndefined();
    expect(payload.share).toEqual({
      linkId: link.id,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: session.recordId,
    });
    expect(payload.exp * 1000).toBeLessThanOrEqual(link.expiresAt.getTime());
    expect(payload.exp - payload.iat).toBeGreaterThan(0);
  });

  it("a link that ends soon gives a token that ends with it", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ status: PublishStatus.DRAFT });
    const link = await createShareLink("Location", loc.id, {
      expiresAt: addMinutes(new Date(), 3),
    });
    const session = await shareLogin(api, link.token);

    const { token } = await ticketOf(api, session);

    expect(
      (jwt.decode(token) as { exp: number }).exp * 1000
    ).toBeLessThanOrEqual(link.expiresAt.getTime());
  });

  it("is refused for a path that is no site path, as for everyone", async () => {
    const { api, session } = await sharedDraft();

    const res = await api.gql(
      PREVIEW_TICKET,
      { path: "//evil.example" },
      { token: session.accessToken }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
  });

  it("a ticket asked with the share token of an ended session is refused", async () => {
    const { api, link, session } = await sharedDraft();
    await testDb().shareLink.update({
      where: { id: link.id },
      data: { revokedAt: new Date() },
    });

    const res = await api.gql(
      PREVIEW_TICKET,
      { path: "/x" },
      { token: session.accessToken }
    );

    expect(res.data ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe(
      "Authentication failed (maybe refresh)"
    );
  });
});

describe("what the preview token reads", () => {
  it("the shared draft through the website's document, and not an anonymous caller", async () => {
    const { api, loc, session } = await sharedDraft();
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const { token } = await ticketOf(api, session);

    const anonymous = await readLocation(api, slug);
    const preview = await readLocation(api, slug, token);

    expect(anonymous.data?.location ?? null).toBeNull();
    expect(preview.errors).toBeUndefined();
    expect(preview.data?.location?.id).toBe(loc.id);
  });

  it.each([
    PublishStatus.FORREVIEW,
    PublishStatus.REJECTED,
    PublishStatus.PUBLISHED,
  ])("the shared record in the stage %s", async (status) => {
    const { api, loc, session } = await sharedDraft();
    await testDb().location.update({ where: { id: loc.id }, data: { status } });
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const { token } = await ticketOf(api, session);

    const preview = await readLocation(api, slug, token);

    expect(preview.data?.location?.id).toBe(loc.id);
  });

  it("not another draft, but published content", async () => {
    const { api, session } = await sharedDraft();
    const draft = await getFactories().location({
      status: PublishStatus.DRAFT,
    });
    const published = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const { token } = await ticketOf(api, session);
    const slugOf = async (id: number) =>
      (await testDb().location.findUniqueOrThrow({ where: { id } })).slug_de;

    const other = await readLocation(api, await slugOf(draft.id), token);
    const open = await readLocation(api, await slugOf(published.id), token);

    expect(other.data?.location ?? null).toBeNull();
    expect(open.data?.location?.id).toBe(published.id);
  });

  it("an event link's token reads the shared event draft and no other draft event", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ status: PublishStatus.DRAFT });
    const other = await getFactories().event({ status: PublishStatus.DRAFT });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    const { token } = await ticketOf(api, session);
    const read = async (slug: string) =>
      api.gql<{ event?: { id: number } | null }>(
        eventQuery(),
        { slug },
        { token }
      );

    expect((await read(ev.slug.de)).data?.event?.id).toBe(ev.id);
    expect((await read(other.slug.de)).data?.event ?? null).toBeNull();
  });

  it("not a trashed or deleted shared record", async () => {
    const { api, loc, session } = await sharedDraft();
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const { token } = await ticketOf(api, session);

    for (const status of [PublishStatus.TRASHED, PublishStatus.DELETED]) {
      await testDb().location.update({
        where: { id: loc.id },
        data: { status },
      });
      // the session ended with the record: the preview reads fall back to a visitor's
      const preview = await readLocation(api, slug, token);
      expect(preview.data?.location ?? null).toBeNull();
    }
  });

  it("after the link is revoked the reads run as a visitor's: no draft, no error about the token", async () => {
    const { api, loc, link, session } = await sharedDraft();
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const { token } = await ticketOf(api, session);
    expect((await readLocation(api, slug, token)).data?.location?.id).toBe(
      loc.id
    );

    await testDb().shareLink.update({
      where: { id: link.id },
      data: { revokedAt: new Date() },
    });
    const after = await readLocation(api, slug, token);
    const anonymous = await readLocation(api, slug);

    expect(after.data?.location ?? null).toBeNull();
    expect(after.errors?.map((e) => e.message)).toEqual(
      anonymous.errors?.map((e) => e.message)
    );
  });

  it("an expired preview token runs as a visitor's", async () => {
    const { api, loc, session } = await sharedDraft();
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const token = await makeShareToken({
      linkId: session.linkId,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: session.recordId,
      type: "preview",
      expired: true,
    });

    const preview = await readLocation(api, slug, token);

    expect(preview.data?.location ?? null).toBeNull();
  });
});

describe("what the preview token may not do", () => {
  it.each([
    [
      "a save of the shared record",
      `mutation { locationUpdate(id: 1, data: { title: {}, slug: {}, owner: {}, status: 2 }) { id } }`,
    ],
    ["a list of events", "query { events { totalCount } }"],
    ["a ticket", `mutation { previewTicket(path: "/x") { ticket } }`],
  ])("%s is refused before it runs", async (_name, doc) => {
    const { api, loc, session } = await sharedDraft();
    const { token } = await ticketOf(api, session);

    const res = await api.gql(doc, {}, { token });

    expect(res.data ?? null).toBeNull();
    expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: loc.id } }))
        .status
    ).toBe(PublishStatus.DRAFT);
  });

  it("a preview token made with another secret is not accepted", async () => {
    const { api, loc, session } = await sharedDraft();
    const slug = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).slug_de;
    const token = await makeShareToken({
      linkId: session.linkId,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: session.recordId,
      type: "preview",
      secret: "another secret",
    });

    expect(
      (await readLocation(api, slug, token)).data?.location ?? null
    ).toBeNull();
  });
});

describe("the other roles keep their rules", () => {
  it("an editor's ticket is unchanged by the share branch", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<{ previewTicket?: { ticket: string } | null }>(
      PREVIEW_TICKET,
      { path: "/x" },
      { as: editor }
    );
    const opened = expectFound(
      openPreviewTicket(
        expectFound(res.data?.previewTicket, "ticket").ticket,
        TEST_PREVIEW_KEY
      ),
      "ticket"
    );
    const payload = jwt.decode(opened.token) as {
      user: { id: number };
      share?: unknown;
    };

    expect(payload.user.id).toBe(getBaseline().users.editor.id);
    expect(payload.share).toBeUndefined();
  });

  it("the role user is still refused", async () => {
    const api = await startTestApi();
    const user = await api.loginAs("user");

    const res = await api.gql(PREVIEW_TICKET, { path: "/x" }, { as: user });

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });
});
