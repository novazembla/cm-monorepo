/**
 * The share session: the exchange of an edit link for an access token and the share cookie, the renewal from
 * the cookie, the end by logout, and the ways a link ends its sessions (revoke, expiry, the record gone, the
 * creator banned, demoted or deleted). Every request of a session asks the database again, so each end
 * is seen at the very next request, with the cookie cleared by the refresh.
 *
 * Targets:
 * - packages/api/src/services/serviceShareLink.ts › shareLogin, shareRefresh, shareLogout, shareFromClaims, shareGrantOfLink
 * - packages/api/src/schema/shareLink.ts › authShareLogin, authShareRefresh, authShareLogout
 * - packages/api/src/auth/authenticateRequest.ts › authenticateRequest
 * - packages/api/src/dao/shareLink.ts
 */
import jwt from "jsonwebtoken";
import { addDays, addMinutes } from "date-fns";
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi, type TestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { expectData } from "../../support/graphql-result";
import {
  SHARE_COOKIE,
  SHARE_LOGOUT,
  SHARE_REFRESH,
  createShareLink,
  shareCookieOf,
  shareLogin,
  shareLoginRaw,
  type ShareSession,
} from "../../support/share";
import { makeShareToken } from "../../support/tokens";

const READ = /* GraphQL */ `
  query read($id: Int!) { location(id: $id) { id status } }
`;
const READ_EVENT = /* GraphQL */ `
  query read($id: Int!) { event(id: $id) { id status } }
`;

const REFRESH_HINT = "Authentication failed (maybe refresh)";

const read = (api: TestApi, token: string, id: number) =>
  api.gql<{ location: { id: number; status: number } }>(
    READ,
    { id },
    { token }
  );

/** A draft location with a link and an opened session. */
const opened = async (o: { status?: number } = {}) => {
  const api = await startTestApi();
  const loc = await getFactories().location({
    status: o.status ?? PublishStatus.DRAFT,
  });
  const link = await createShareLink("Location", loc.id);
  const session = await shareLogin(api, link.token);
  return { api, loc, link, session };
};

const expectRefused = (res: Awaited<ReturnType<typeof read>>) => {
  expect(res.data ?? null).toBeNull();
  expect(res.errors?.[0]?.message).toBe(REFRESH_HINT);
  expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
};

const refresh = (api: TestApi, session: ShareSession) =>
  api.gql<{
    authShareRefresh: { recordId: number; access: { token: string } };
  }>(SHARE_REFRESH, {}, { cookie: session.cookie });

const expectSessionEnded = async (api: TestApi, session: ShareSession) => {
  const res = await refresh(api, session);
  expect(res.data ?? null).toBeNull();
  expect(res.errors?.[0]?.message).toBe("Share session ended");
  expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  const raw = res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`));
  expect(raw).toMatch(/^shareRefreshToken=;/);
  expect(raw).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/);
};

describe("authShareLogin", () => {
  it("answers an access token for the one record and sets the share cookie", async () => {
    const { api, loc, link, session } = await opened();

    expect(session.subject).toBe("Location");
    expect(session.recordId).toBe(loc.id);
    expect(new Date(session.linkExpiresAt).getTime()).toBe(
      link.expiresAt.getTime()
    );

    const payload = jwt.decode(session.accessToken) as {
      type: string;
      share: {
        linkId: number;
        sessionId: number;
        subject: string;
        recordId: number;
      };
      user?: unknown;
      exp: number;
    };
    expect(payload.type).toBe("share");
    expect(payload.user).toBeUndefined();
    expect(payload.share).toEqual({
      linkId: link.id,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: loc.id,
    });

    const res = await read(api, session.accessToken, loc.id);
    expect(res.errors).toBeUndefined();
    expect(res.data?.location).toEqual({
      id: loc.id,
      status: PublishStatus.DRAFT,
    });
  });

  it("stores only hashes of the link token and of the cookie, and marks the link as used", async () => {
    const { link, session } = await opened();

    const row = await testDb().shareLink.findUniqueOrThrow({
      where: { id: link.id },
    });
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).not.toBe(link.token);
    expect(row.lastUsedAt).not.toBeNull();

    const stored = await testDb().shareSession.findMany();
    expect(stored).toHaveLength(1);
    expect(stored[0].refreshHash).toMatch(/^[0-9a-f]{64}$/);
    expect(session.cookie.split("=")[1]).not.toBe(stored[0].refreshHash);
    expect(stored[0].expiresAt.getTime()).toBeLessThanOrEqual(
      link.expiresAt.getTime()
    );
  });

  it("sets an httpOnly cookie on the share name that lives as long as the session", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);

    const { res } = await shareLoginRaw(api, link.token);
    const raw = res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`));

    expect(raw).toContain("HttpOnly");
    expect(
      res.setCookie.find((c) => c.startsWith("refreshToken="))
    ).toBeUndefined();
    const maxAge = Number(/Max-Age=(\d+)/.exec(raw ?? "")?.[1]);
    expect(Math.abs(maxAge - 14 * 24 * 3600)).toBeLessThan(5);
  });

  it("a link of an event opens the event", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ status: PublishStatus.DRAFT });
    const link = await createShareLink("Event", ev.id);

    const session = await shareLogin(api, link.token);
    const res = await api.gql<{ event: { id: number } }>(
      READ_EVENT,
      { id: ev.id },
      { token: session.accessToken }
    );

    expect(session.subject).toBe("Event");
    expect(res.data?.event.id).toBe(ev.id);
  });

  it("a second login makes a second session of the same link", async () => {
    const { api, link, session } = await opened();

    const second = await shareLogin(api, link.token);

    expect(second.sessionId).not.toBe(session.sessionId);
    expect(second.cookie).not.toBe(session.cookie);
    expect(await testDb().shareSession.count()).toBe(2);
  });

  describe("one answer for every link that does not open", () => {
    const answerOf = async (token: string) => {
      const api = await startTestApi();
      const { res, cookie } = await shareLoginRaw(api, token);
      expect(res.data ?? null).toBeNull();
      expect(cookie).toBeUndefined();
      return res.errors?.map((e) => [e.message, e.extensions?.code]);
    };
    const INVALID = [["Invalid share link", "UNAUTHENTICATED"]];

    it("unknown token", async () => {
      expect(await answerOf("A".repeat(43))).toEqual(INVALID);
    });

    it.each([
      "",
      "short",
      `${"A".repeat(43)}x`,
      `${"A".repeat(42)}!`,
      "ä".repeat(43),
    ])("malformed token %j", async (token) => {
      expect(await answerOf(token)).toEqual(INVALID);
    });

    it("expired link", async () => {
      const loc = await getFactories().location();
      const link = await createShareLink("Location", loc.id, {
        expiresAt: addMinutes(new Date(), -1),
      });
      expect(await answerOf(link.token)).toEqual(INVALID);
    });

    it("revoked link", async () => {
      const loc = await getFactories().location();
      const link = await createShareLink("Location", loc.id, { revoked: true });
      expect(await answerOf(link.token)).toEqual(INVALID);
    });

    it("trashed record", async () => {
      const loc = await getFactories().location({
        status: PublishStatus.TRASHED,
      });
      const link = await createShareLink("Location", loc.id);
      expect(await answerOf(link.token)).toEqual(INVALID);
    });

    it("banned creator", async () => {
      const loc = await getFactories().location();
      const creator = await getFactories().user({
        role: "editor",
        userBanned: true,
      });
      const link = await createShareLink("Location", loc.id, {
        createdById: creator.id,
      });
      expect(await answerOf(link.token)).toEqual(INVALID);
    });

    it("creator who is no editor or administrator any more", async () => {
      const loc = await getFactories().location();
      const creator = await getFactories().user({ role: "contributor" });
      const link = await createShareLink("Location", loc.id, {
        createdById: creator.id,
      });
      expect(await answerOf(link.token)).toEqual(INVALID);
    });

    it("a refused login stores no session", async () => {
      await answerOf("A".repeat(43));
      expect(await testDb().shareSession.count()).toBe(0);
    });
  });

  it("an administrator may be the creator", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id, {
      createdById: getBaseline().users.administrator.id,
    });

    const session = await shareLogin(api, link.token);

    expect(session.recordId).toBe(loc.id);
  });

  it("removes the expired sessions of the link", async () => {
    const { api, link, session } = await opened();
    await testDb().shareSession.update({
      where: { id: session.sessionId },
      data: { expiresAt: addMinutes(new Date(), -5) },
    });

    await shareLogin(api, link.token);

    const ids = (await testDb().shareSession.findMany()).map((s) => s.id);
    expect(ids).not.toContain(session.sessionId);
    expect(ids).toHaveLength(1);
  });
});

describe("authShareRefresh (S18)", () => {
  it("renews the access token from the share cookie alone, as a reload does", async () => {
    const { api, loc, session } = await opened();

    const res = await refresh(api, session);
    const renewed = expectData<{
      authShareRefresh: { recordId: number; access: { token: string } };
    }>(res).authShareRefresh;

    expect(renewed.recordId).toBe(loc.id);
    const read2 = await read(api, renewed.access.token, loc.id);
    expect(read2.data?.location.id).toBe(loc.id);
  });

  it("does not rotate the cookie: it sets the same value again", async () => {
    const { api, session } = await opened();

    const res = await refresh(api, session);

    expect(shareCookieOf(res.setCookie)).toBe(session.cookie);
  });

  it("two refreshes in parallel both succeed, and the old cookie keeps working", async () => {
    const { api, session } = await opened();

    const [a, b] = await Promise.all([
      refresh(api, session),
      refresh(api, session),
    ]);

    expect(a.errors).toBeUndefined();
    expect(b.errors).toBeUndefined();
    expect((await refresh(api, session)).errors).toBeUndefined();
  });

  it("marks the link as used", async () => {
    const { api, link, session } = await opened();
    await testDb().shareLink.update({
      where: { id: link.id },
      data: { lastUsedAt: null },
    });

    await refresh(api, session);

    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .lastUsedAt
    ).not.toBeNull();
  });

  it.each([
    ["no cookie", undefined],
    ["an unknown value", `${SHARE_COOKIE}=${"A".repeat(43)}`],
    ["a malformed value", `${SHARE_COOKIE}=nope`],
  ])(
    "a call with %s answers the ended-session error and clears the cookie",
    async (_name, cookie) => {
      const api = await startTestApi();

      const res = await api.gql(SHARE_REFRESH, {}, cookie ? { cookie } : {});

      expect(res.errors?.[0]?.message).toBe("Share session ended");
      expect(
        res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`))
      ).toMatch(/^shareRefreshToken=;/);
    }
  );

  it("a session whose own time has passed is ended", async () => {
    const { api, session } = await opened();
    await testDb().shareSession.update({
      where: { id: session.sessionId },
      data: { expiresAt: addMinutes(new Date(), -1) },
    });

    await expectSessionEnded(api, session);
  });

  it("is open to a request that carries an expired or broken Bearer token", async () => {
    const { api, session } = await opened();

    const res = await api.gql(
      SHARE_REFRESH,
      {},
      { cookie: session.cookie, token: "garbage" }
    );

    expect(res.errors).toBeUndefined();
  });
});

describe("authShareLogout", () => {
  it("ends the session: the cookie is cleared, the access token is refused at its next request, a refresh fails", async () => {
    const { api, loc, session } = await opened();

    const res = await api.gql<{ authShareLogout: { result: boolean } }>(
      SHARE_LOGOUT,
      {},
      { cookie: session.cookie, token: session.accessToken }
    );

    expect(res.data?.authShareLogout.result).toBe(true);
    expect(res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`))).toMatch(
      /^shareRefreshToken=;/
    );
    expect(await testDb().shareSession.count()).toBe(0);
    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
  });

  it("leaves the other sessions of the link alone", async () => {
    const { api, link, loc, session } = await opened();
    const other = await shareLogin(api, link.token);

    await api.gql(SHARE_LOGOUT, {}, { cookie: session.cookie });

    expect((await read(api, other.accessToken, loc.id)).errors).toBeUndefined();
    expect((await refresh(api, other)).errors).toBeUndefined();
  });

  it("answers true without a cookie, and with one that is unknown", async () => {
    const api = await startTestApi();

    for (const cookie of [
      undefined,
      `${SHARE_COOKIE}=${"B".repeat(43)}`,
      `${SHARE_COOKIE}=x`,
    ]) {
      const res = await api.gql<{ authShareLogout: { result: boolean } }>(
        SHARE_LOGOUT,
        {},
        cookie ? { cookie } : {}
      );
      expect(res.data?.authShareLogout.result).toBe(true);
    }
  });

  it("runs with an expired Bearer token", async () => {
    const { api, session } = await opened();
    const expired = await makeShareToken({
      linkId: session.linkId,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: session.recordId,
      expired: true,
    });

    const res = await api.gql(
      SHARE_LOGOUT,
      {},
      { cookie: session.cookie, token: expired }
    );

    expect(res.errors).toBeUndefined();
  });
});

describe("a link ends its sessions (S19)", () => {
  it("revoking the link refuses the access token at the next request, then the refresh", async () => {
    const { api, loc, link, session } = await opened();
    const dao =
      await apiModule<typeof import("../../../src/dao/shareLink")>(
        "dao/shareLink"
      );

    await dao.daoShareLinkRevoke(link.id);

    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
    expect(await testDb().shareSession.count()).toBe(0);
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .revokedAt
    ).not.toBeNull();
  });

  it("a revoked link with its sessions still stored (revokedAt alone) refuses the token", async () => {
    const { api, loc, link, session } = await opened();
    await testDb().shareLink.update({
      where: { id: link.id },
      data: { revokedAt: new Date() },
    });

    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
  });

  it("revoking twice keeps the first time", async () => {
    const { link } = await opened();
    const dao =
      await apiModule<typeof import("../../../src/dao/shareLink")>(
        "dao/shareLink"
      );

    const first = await dao.daoShareLinkRevoke(link.id);
    const second = await dao.daoShareLinkRevoke(link.id);

    expect(second?.revokedAt?.getTime()).toBe(first?.revokedAt?.getTime());
    expect(await dao.daoShareLinkRevoke(link.id + 100)).toBeNull();
  });

  it("the end of the link time refuses the token and the refresh", async () => {
    const { api, loc, link, session } = await opened();
    await testDb().shareLink.update({
      where: { id: link.id },
      data: { expiresAt: addMinutes(new Date(), -1) },
    });

    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
  });

  it("trashing the record refuses the token and the refresh", async () => {
    const { api, loc, session } = await opened();
    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.TRASHED },
    });

    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
  });

  it("marking the record deleted refuses the token", async () => {
    const { api, loc, session } = await opened();
    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.DELETED },
    });

    expectRefused(await read(api, session.accessToken, loc.id));
  });

  it("deleting the record removes the link and its sessions, and refuses the token", async () => {
    const { api, loc, session } = await opened();

    await testDb().location.delete({ where: { id: loc.id } });

    expect(await testDb().shareLink.count()).toBe(0);
    expect(await testDb().shareSession.count()).toBe(0);
    expectRefused(await read(api, session.accessToken, loc.id));
    await expectSessionEnded(api, session);
  });

  it("publishing the record again does not end the session", async () => {
    const { api, loc, session } = await opened();
    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.PUBLISHED },
    });

    expect(
      (await read(api, session.accessToken, loc.id)).errors
    ).toBeUndefined();
    expect((await refresh(api, session)).errors).toBeUndefined();
  });

  it("another link of the same record is not affected by the end of the first", async () => {
    const { api, loc, link, session } = await opened();
    const second = await createShareLink("Location", loc.id);
    const secondSession = await shareLogin(api, second.token);

    await testDb().shareLink.update({
      where: { id: link.id },
      data: { revokedAt: new Date() },
    });

    expectRefused(await read(api, session.accessToken, loc.id));
    expect(
      (await read(api, secondSession.accessToken, loc.id)).errors
    ).toBeUndefined();
  });

  describe("the creator of the link", () => {
    const creatorSession = async (
      role: "editor" | "administrator",
      data: Record<string, unknown>
    ) => {
      const api = await startTestApi();
      const loc = await getFactories().location({
        status: PublishStatus.DRAFT,
      });
      const creator = await getFactories().user({ role });
      const link = await createShareLink("Location", loc.id, {
        createdById: creator.id,
      });
      const session = await shareLogin(api, link.token);
      await testDb().user.update({ where: { id: creator.id }, data });
      return { api, loc, session };
    };

    it("banned: the token and the refresh are refused", async () => {
      const { api, loc, session } = await creatorSession("editor", {
        userBanned: true,
      });

      expectRefused(await read(api, session.accessToken, loc.id));
      await expectSessionEnded(api, session);
    });

    it.each(["contributor", "user"])(
      "demoted to %s: the token and the refresh are refused",
      async (role) => {
        const { api, loc, session } = await creatorSession("editor", { role });

        expectRefused(await read(api, session.accessToken, loc.id));
        await expectSessionEnded(api, session);
      }
    );

    it("moved from administrator to editor: the link still works", async () => {
      const { api, loc, session } = await creatorSession("administrator", {
        role: "editor",
      });

      expect(
        (await read(api, session.accessToken, loc.id)).errors
      ).toBeUndefined();
    });

    it("deleted: the link and its sessions are gone", async () => {
      const api = await startTestApi();
      const loc = await getFactories().location();
      const creator = await getFactories().user({ role: "editor" });
      const link = await createShareLink("Location", loc.id, {
        createdById: creator.id,
      });
      const session = await shareLogin(api, link.token);

      await testDb().user.delete({ where: { id: creator.id } });

      expect(await testDb().shareLink.count()).toBe(0);
      expectRefused(await read(api, session.accessToken, loc.id));
    });
  });
});

describe("the access token", () => {
  it("never outlives the link", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id, {
      expiresAt: addMinutes(new Date(), 2),
    });

    const session = await shareLogin(api, link.token);
    const { exp } = jwt.decode(session.accessToken) as { exp: number };

    expect(exp * 1000).toBeLessThanOrEqual(link.expiresAt.getTime());
    expect(Number.isInteger(exp)).toBe(true);
    expect(new Date(session.expires).getTime()).toBe(exp * 1000);
  });

  it("lives as long as an access token of the API for a link with time left", async () => {
    const { api, session } = await opened();
    const { getApiConfig } =
      await apiModule<typeof import("../../../src/config")>("config");

    const { exp } = jwt.decode(session.accessToken) as { exp: number };

    expect(
      Math.abs(
        exp - Date.now() / 1000 - getApiConfig().jwt.expiration.access * 60
      )
    ).toBeLessThan(5);
    expect(api.url).toBeTruthy();
  });

  it("the cookie never outlives the link", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id, {
      expiresAt: addDays(new Date(), 1),
    });

    const { res } = await shareLoginRaw(api, link.token);
    const raw = res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`));
    const maxAge = Number(/Max-Age=(\d+)/.exec(raw ?? "")?.[1]);

    expect(maxAge).toBeLessThanOrEqual(24 * 3600);
  });

  it.each([
    ["an expired token", { expired: true }],
    ["a token signed with another secret", { secret: "another secret" }],
  ])("%s is refused before anything runs", async (_name, opts) => {
    const { api, loc, session } = await opened();
    const token = await makeShareToken({
      linkId: session.linkId,
      sessionId: session.sessionId,
      subject: "Location",
      recordId: session.recordId,
      ...opts,
    });

    expectRefused(await read(api, token, loc.id));
  });

  it("a token for another session id, another link or another record is refused", async () => {
    const { api, loc, session } = await opened();
    const other = await getFactories().location();
    const base = {
      linkId: session.linkId,
      sessionId: session.sessionId,
      subject: "Location" as const,
      recordId: session.recordId,
    };

    for (const change of [
      { sessionId: session.sessionId + 50 },
      { linkId: session.linkId + 50 },
      { recordId: other.id },
      { subject: "Event" as const },
    ])
      expectRefused(
        await read(api, await makeShareToken({ ...base, ...change }), loc.id)
      );
  });

  it("a token whose share claim is broken is refused", async () => {
    const { api, loc, session } = await opened();

    for (const claims of [
      null,
      "x",
      {},
      { linkId: "1", sessionId: 1, subject: "Location", recordId: 1 },
      { linkId: 1, sessionId: 1, subject: "Tour", recordId: 1 },
    ]) {
      const token = await makeShareToken({
        linkId: session.linkId,
        sessionId: session.sessionId,
        subject: "Location",
        recordId: session.recordId,
        claims,
      });
      const res = await read(api, token, loc.id);
      expect(res.data ?? null).toBeNull();
      expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    }
  });

  it("a token of type access or refresh that carries a share claim is refused", async () => {
    const { api, loc, session } = await opened();
    const config = (
      await apiModule<typeof import("../../../src/config")>("config")
    ).getApiConfig();

    for (const type of ["access", "refresh", "resetPassword"]) {
      const token = jwt.sign(
        {
          type,
          scope: "backend",
          share: {
            linkId: session.linkId,
            sessionId: session.sessionId,
            subject: "Location",
            recordId: session.recordId,
          },
          exp: Math.floor(Date.now() / 1000) + 600,
        },
        config.jwt.secret
      );
      expectRefused(await read(api, token, loc.id));
    }
  });

  it("a share token carries no user: a user claim added to the type is not read", async () => {
    const { api, session } = await opened();
    const config = (
      await apiModule<typeof import("../../../src/config")>("config")
    ).getApiConfig();
    const editor = getBaseline().users.editor;
    const token = jwt.sign(
      {
        type: "share",
        scope: "backend",
        user: {
          id: editor.id,
          role: "editor",
          roles: ["editor"],
          permissions: ["locationUpdate"],
        },
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      config.jwt.secret
    );

    // no share claim: a token of type share is the wrong type for a user
    const other = await getFactories().location();
    expectRefused(await read(api, token, other.id));
    expect(session.recordId).toBeGreaterThan(0);
  });
});
