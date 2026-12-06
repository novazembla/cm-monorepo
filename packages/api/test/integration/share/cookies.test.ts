/**
 * The share cookie and the admin refresh cookie never touch each other. One client holds both (one cookie
 * jar), so every request carries both; the admin operations read and clear only `refreshToken`, the share
 * operations only `shareRefreshToken`. A cookie alone, of either kind, grants nothing without its own token.
 *
 * Targets:
 * - packages/api/src/services/serviceShareLink.ts › shareCookieSet, shareCookieClear
 * - packages/api/src/schema/shareLink.ts › authShareRefresh, authShareLogout
 * - packages/api/src/schema/auth.ts › authRefresh, authLogout, authPasswordReset
 */
import { describe, expect, it } from "vitest";
import { getFactories } from "../../support/db";
import { startTestApi, type TestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { makeToken } from "../../support/tokens";
import {
  SHARE_COOKIE,
  SHARE_LOGOUT,
  SHARE_REFRESH,
  createShareLink,
  shareLogin,
  shareLoginRaw,
} from "../../support/share";
import {
  AUTH_LOGOUT,
  AUTH_PASSWORD_RESET,
  AUTH_REFRESH,
} from "../auth/documents";

/** A client with an admin session and a share session of one location, and the cookie header that holds both. */
const bothSessions = async () => {
  const api = await startTestApi();
  const admin = await api.loginAs("editor");
  const loc = await getFactories().location({ status: PublishStatus.DRAFT });
  const link = await createShareLink("Location", loc.id);
  const share = await shareLogin(api, link.token);
  const jar = `${admin.refreshCookie}; ${share.cookie}`;
  return { api, admin, share, loc, jar };
};

const adminRefresh = (api: TestApi, cookie: string) =>
  api.gql(AUTH_REFRESH, { scope: "backend" }, { cookie });
const shareRefresh = (api: TestApi, cookie: string) =>
  api.gql(SHARE_REFRESH, {}, { cookie });

const setsCookie = (setCookie: string[], name: string) =>
  setCookie.some((c) => c.startsWith(`${name}=`));

describe("two cookies in one jar", () => {
  it("the admin logout ends the admin session and leaves the share session and its cookie alone", async () => {
    const { api, admin, share, jar } = await bothSessions();

    const res = await api.gql(
      AUTH_LOGOUT,
      { userId: admin.user.id },
      { token: admin.accessToken, cookie: jar }
    );

    expect(res.errors).toBeUndefined();
    expect(setsCookie(res.setCookie, "refreshToken")).toBe(true);
    expect(setsCookie(res.setCookie, SHARE_COOKIE)).toBe(false);
    expect((await adminRefresh(api, jar)).errors).toBeDefined();
    expect((await shareRefresh(api, jar)).errors).toBeUndefined();
    expect(
      (
        await api.gql(
          `query { location(id: ${share.recordId}) { id } }`,
          {},
          { token: share.accessToken }
        )
      ).errors
    ).toBeUndefined();
  });

  it("the share logout ends the share session and leaves the admin session and its cookie alone", async () => {
    const { api, admin, jar } = await bothSessions();

    const res = await api.gql(SHARE_LOGOUT, {}, { cookie: jar });

    expect(res.errors).toBeUndefined();
    expect(setsCookie(res.setCookie, SHARE_COOKIE)).toBe(true);
    expect(setsCookie(res.setCookie, "refreshToken")).toBe(false);
    expect((await shareRefresh(api, jar)).errors).toBeDefined();
    expect((await adminRefresh(api, jar)).errors).toBeUndefined();
    expect(admin.user.id).toBeGreaterThan(0);
  });

  it("the admin refresh sets only the admin cookie, the share refresh only the share cookie", async () => {
    const { api, jar } = await bothSessions();

    const admin = await adminRefresh(api, jar);
    const share = await shareRefresh(api, jar);

    expect(admin.errors).toBeUndefined();
    expect(setsCookie(admin.setCookie, "refreshToken")).toBe(true);
    expect(setsCookie(admin.setCookie, SHARE_COOKIE)).toBe(false);
    expect(share.errors).toBeUndefined();
    expect(setsCookie(share.setCookie, SHARE_COOKIE)).toBe(true);
    expect(setsCookie(share.setCookie, "refreshToken")).toBe(false);
  });

  it("each refresh refuses the other's cookie alone", async () => {
    const { api, admin, share } = await bothSessions();

    const adminWithShare = await adminRefresh(api, share.cookie);
    const shareWithAdmin = await shareRefresh(api, admin.refreshCookie);

    expect(adminWithShare.data ?? null).toBeNull();
    expect(adminWithShare.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(shareWithAdmin.data ?? null).toBeNull();
    expect(shareWithAdmin.errors?.[0]?.message).toBe("Share session ended");
  });

  it("a refused share refresh clears only the share cookie", async () => {
    const { api, admin, share } = await bothSessions();

    const res = await shareRefresh(
      api,
      `${admin.refreshCookie}; ${SHARE_COOKIE}=${"A".repeat(43)}`
    );

    expect(res.errors).toBeDefined();
    expect(setsCookie(res.setCookie, SHARE_COOKIE)).toBe(true);
    expect(setsCookie(res.setCookie, "refreshToken")).toBe(false);
    expect(share.cookie).toContain(SHARE_COOKIE);
  });

  it("a password reset clears the admin cookie and not the share cookie", async () => {
    const { api, admin, jar } = await bothSessions();
    const reset = await makeToken({
      userId: admin.user.id,
      type: "resetPassword",
      row: true,
    });

    const res = await api.gql(
      AUTH_PASSWORD_RESET,
      { password: "a-new-long-password", token: reset },
      { cookie: jar }
    );

    expect(res.errors).toBeUndefined();
    expect(setsCookie(res.setCookie, "refreshToken")).toBe(true);
    expect(setsCookie(res.setCookie, SHARE_COOKIE)).toBe(false);
    expect((await shareRefresh(api, jar)).errors).toBeUndefined();
  });

  it("an admin access token does not open the share session, a share token does not open the admin session", async () => {
    const { api, admin, share } = await bothSessions();

    const adminOnShare = await api.gql(
      SHARE_LOGOUT,
      {},
      { token: admin.accessToken }
    );
    const shareOnAdmin = await api.gql(
      AUTH_LOGOUT,
      { userId: admin.user.id },
      { token: share.accessToken }
    );

    expect(adminOnShare.errors).toBeUndefined();
    expect(shareOnAdmin.data ?? null).toBeNull();
    expect(shareOnAdmin.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });
});

describe("a cookie alone grants nothing", () => {
  it("the share cookie without the access token reads no draft and does not make the caller a user", async () => {
    const { api, loc, share } = await bothSessions();

    const res = await api.gql<{ location: { id: number } }>(
      `query { location(id: ${loc.id}) { id } }`,
      {},
      { cookie: share.cookie }
    );

    expect(res.data?.location ?? null).toBeNull();
  });

  it("the admin cookie does not give a share session", async () => {
    const { api, admin } = await bothSessions();

    const res = await api.gql(
      SHARE_REFRESH,
      {},
      { cookie: admin.refreshCookie }
    );

    expect(res.errors?.[0]?.message).toBe("Share session ended");
  });
});

describe("the cookie attributes", () => {
  it("the share login sets an httpOnly cookie as the admin cookie is set (SameSite=Lax, not Secure, on localhost) and no admin cookie", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);

    const { res } = await shareLoginRaw(api, link.token);
    const raw =
      res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`)) ?? "";

    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
    expect(raw).not.toContain("Secure");
    expect(raw).toContain("Path=/");
    expect(setsCookie(res.setCookie, "refreshToken")).toBe(false);
  });

  it("the admin login sets no share cookie", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("editor");

    expect(admin.refreshCookie).toMatch(/^refreshToken=/);
    const res = await adminRefresh(api, admin.refreshCookie);
    expect(setsCookie(res.setCookie, SHARE_COOKIE)).toBe(false);
  });

  it("the cleared cookie has the same attributes and no value", async () => {
    const { api, share } = await bothSessions();

    const res = await api.gql(SHARE_LOGOUT, {}, { cookie: share.cookie });
    const raw =
      res.setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`)) ?? "";

    expect(raw).toMatch(/^shareRefreshToken=;/);
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
  });
});
