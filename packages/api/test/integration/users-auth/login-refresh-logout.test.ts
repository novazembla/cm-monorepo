/**
 * authLogin, authRefresh and authLogout over HTTP: refused answers (exact text and code), the refresh cookie,
 * the token payload per role, rotation, and what a logout ends.
 *
 * Targets (file › function):
 * - packages/api/src/schema/auth.ts › authLogin, authRefresh, authLogout
 * - packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword, authRefresh, authLogout
 * - packages/api/src/services/serviceToken.ts › tokenGenerateAuthTokens, tokenProcessRefreshToken, tokenClearRefreshToken, tokenVerifyInDB
 * - packages/api/src/schema/helpers/authorizeApiUser.ts › authorizeApiUser (refresh branch)
 *
 * Sessions that must outlive a login come from `makeToken` (refresh token with its row) or from an ordered login,
 * so no test depends on the login race. Logout and refresh deletes are awaited through `settleTokenDeletes`.
 */
import { expectData } from "../../support/graphql-result";
import type {
  AuthTokensData,
  LoginData,
  ProfileReadData,
  RefreshData,
  ResultData,
} from "../auth/types";
import { describe, expect, it } from "vitest";
import { roles } from "@culturemap/core";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { makeToken } from "../../support/tokens";
import {
  AUTH_LOGIN,
  AUTH_LOGOUT,
  AUTH_REFRESH,
  accessTokenOf,
  jwtOfCookie,
  refreshWithCookie,
} from "../auth/documents";
import {
  bodyOf,
  orderedLogin,
  payloadOf,
  refreshCookieHeader,
  settleTokenDeletes,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

const REFUSED_LOGIN = {
  errors: [{ message: "Login Failed", code: "UNAUTHENTICATED" }],
  data: null,
};
const ACCESS_DENIED = {
  errors: [{ message: "Access Denied", code: "FORBIDDEN" }],
  data: null,
};
const ROLES = ["administrator", "editor", "contributor", "user"] as const;
const login = async (email: string, password: string) =>
  (await startTestApi()).gql<AuthTokensData>(AUTH_LOGIN, {
    scope: "backend",
    email,
    password,
  });
const cookieOf = (jwt: string) => `refreshToken=${jwt}`;

describe("authLogin refusals", () => {
  it("a wrong password is refused with Login Failed, no token and no cookie (U-A1)", async () => {
    const editor = getBaseline().users.editor;
    const res = await login(editor.email, "not-the-password");
    expect(bodyOf(res)).toEqual(REFUSED_LOGIN);
    expect(res.status).toBe(200);
    expect(res.setCookie).toEqual([]);
    expect(accessTokenOf(res)).toBeUndefined();
  });

  it("an unknown e-mail gets the same answer as a wrong password (U-A2)", async () => {
    const wrong = await login(
      getBaseline().users.editor.email,
      "not-the-password"
    );
    const unknown = await login(
      "nobody-registered@test.local",
      "not-the-password"
    );
    expect(bodyOf(unknown)).toEqual(REFUSED_LOGIN);
    expect(bodyOf(unknown)).toEqual(bodyOf(wrong));
    expect(unknown.setCookie).toEqual([]);
  });

  it("a banned user with the right password gets the same Login Failed answer (U-A1)", async () => {
    const banned = await getFactories().user({
      role: "editor",
      userBanned: true,
    });
    const res = await login(banned.email, banned.password);
    expect(bodyOf(res)).toEqual(REFUSED_LOGIN);
    expect(res.setCookie).toEqual([]);
  });
});

describe("authLogin", () => {
  it("an e-mail typed in another case logs in (U-A3)", async () => {
    const editor = getBaseline().users.editor;
    const res = await login(editor.email.toUpperCase(), editor.password);
    expect(res.errors).toBeUndefined();
    expect(
      payloadOf(expectFound(accessTokenOf(res), "accessTokenOf(res)")).user.id
    ).toBe(editor.id);
  });

  it("the refresh cookie is HttpOnly and SameSite=Lax with the configured lifetime, and the body hides the refresh token (U-A4)", async () => {
    const editor = getBaseline().users.editor;
    const res = await login(editor.email, editor.password);
    const cookie = expectFound(refreshCookieHeader(res), "cookie");
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    const maxAge = Number(
      expectFound(/Max-Age=(\d+)/.exec(cookie), "maxAge")[1]
    );
    expect(Math.abs(maxAge - 30 * 24 * 3600)).toBeLessThan(120);
    // the JWT scalar rejects the placeholder, so the real token is never in the body
    const api = await startTestApi();
    // the answer carries the scalar's error next to the data, so it is read without expectData
    const withToken = await api.gql<LoginData>(
      `mutation { authLogin(scope: "backend", email: "${editor.email}", password: "${editor.password}") { tokens { refresh { token expires } } } }`
    );
    expect(JSON.stringify(withToken)).toContain("content is hidden ;-P");
    expect(JSON.stringify(withToken.data)).not.toContain(
      jwtOfCookie(
        expectFound(
          refreshCookieHeader(withToken),
          "refreshCookieHeader(withToken)"
        ).split(";")[0]
      )
    );
    expect(
      new Date(
        expectFound(withToken.data, "data").authLogin.tokens.refresh.expires
      ).getTime()
    ).toBeGreaterThan(Date.now());
  });

  it.each(ROLES)(
    "the access and preview tokens of role %s carry the payload of that role (U-A5)",
    async (role) => {
      const user = getBaseline().users[role];
      const res = await login(user.email, user.password);
      const resData = expectData<LoginData>(res);
      const access = payloadOf(expectFound(accessTokenOf(res), "access"));
      expect(access.type).toBe("access");
      expect(access.user).toMatchObject({
        id: user.id,
        scope: "backend",
        role,
      });
      expect(access.user.roles).toEqual(roles.getExtendedRoles(role));
      expect(access.user.permissions).toEqual(
        roles.getExtendedPermissions(role)
      );

      const preview = payloadOf(resData.authLogin.tokens.preview.token);
      expect(preview.type).toBe("preview");
      expect(preview.user.roles).toEqual(["preview"]);
      expect(preview.user.permissions).toEqual(
        roles.getExtendedPermissions(role).filter((p) => p.includes("Read"))
      );
      expect(preview.user.permissions.length).toBeGreaterThan(0);
    }
  );

  it("a user whose e-mail is not verified can log in (U-A7)", async () => {
    const u = await getFactories().user({
      role: "contributor",
      emailVerified: false,
    });
    const res = await login(u.email, u.password);
    expect(res.errors).toBeUndefined();
    expect(accessTokenOf(res)).toBeTruthy();
    expect(refreshCookieHeader(res)).toBeTruthy();
  });

  it("after a second login of the same user the first login's refresh cookie still refreshes (U-A6)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const first = await orderedLogin(api, editor.email, editor.password);
    const second = await orderedLogin(api, editor.email, editor.password);
    expect(await refreshWithCookie(api, second.refreshCookie)).toBeTruthy();
    expect(await refreshWithCookie(api, first.refreshCookie)).toBeTruthy();
  });
});

describe("authRefresh", () => {
  it("rotation: after one refresh the old cookie is dead and the new one refreshes (U-A8)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const old = cookieOf(
      await makeToken({ userId: editor.id, type: "refresh", row: true })
    );
    const first = await api.gql(
      AUTH_REFRESH,
      { scope: "backend" },
      { cookie: old }
    );
    const firstData = expectData<RefreshData>(first);
    expect(first.errors).toBeUndefined();
    expect(
      payloadOf(firstData.authRefresh.tokens.access.token).user
    ).toMatchObject({ id: editor.id, role: "editor" });
    const rotated = expectFound(refreshCookieHeader(first), "rotated").split(
      ";"
    )[0];
    expect(rotated).not.toBe(old);

    const again = await api.gql<AuthTokensData>(
      AUTH_REFRESH,
      { scope: "backend" },
      { cookie: old }
    );
    expect(again.data).toBeNull();
    expect(again.errors?.length).toBe(1);
    expect(await refreshWithCookie(api, rotated)).toBeTruthy();
  });

  it("without a cookie the refresh is refused with Access Denied / FORBIDDEN and sets no cookie (U-A9)", async () => {
    const api = await startTestApi();
    const res = await api.gql<AuthTokensData>(AUTH_REFRESH, {
      scope: "backend",
    });
    expect(bodyOf(res)).toEqual(ACCESS_DENIED);
    expect(res.setCookie).toEqual([]);
  });

  it("a garbage cookie and an expired refresh token are refused with Access Denied (U-A10)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const expired = cookieOf(
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expired: true,
      })
    );
    for (const cookie of ["refreshToken=not-a-jwt", expired]) {
      const res = await api.gql<AuthTokensData>(
        AUTH_REFRESH,
        { scope: "backend" },
        { cookie }
      );
      expect(bodyOf(res)).toEqual(ACCESS_DENIED);
      expect(res.setCookie).toEqual([]);
    }
  });

  it("a validly signed refresh token whose database row is gone is refused with FORBIDDEN (U-A11)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const cookie = cookieOf(
      await makeToken({ userId: editor.id, type: "refresh" })
    );
    const res = await api.gql<AuthTokensData>(
      AUTH_REFRESH,
      { scope: "backend" },
      { cookie }
    );
    expect(bodyOf(res)).toEqual({
      errors: [
        {
          message: "[auth.authRefresh] Please authenticate (2)",
          code: "FORBIDDEN",
        },
      ],
      data: null,
    });
    expect(res.setCookie).toEqual([]);
  });

  it("the refresh of a banned user and of a deleted user is refused and sets no cookie (U-A12)", async () => {
    const api = await startTestApi();
    const banned = await getFactories().user({ role: "editor" });
    const gone = await getFactories().user({ role: "editor" });
    const bannedCookie = cookieOf(
      await makeToken({ userId: banned.id, type: "refresh", row: true })
    );
    const goneCookie = cookieOf(
      await makeToken({ userId: gone.id, type: "refresh", row: true })
    );
    await testDb().user.update({
      where: { id: banned.id },
      data: { userBanned: true },
    });
    await testDb().user.delete({ where: { id: gone.id } });
    for (const cookie of [bannedCookie, goneCookie]) {
      const res = await api.gql<AuthTokensData>(
        AUTH_REFRESH,
        { scope: "backend" },
        { cookie }
      );
      expect(res.data).toBeNull();
      expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
      expect(res.setCookie).toEqual([]);
    }
  });

  it("after a role change in the database the next refresh issues a token with the new role and permissions (U-A13)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const cookie = cookieOf(
      await makeToken({ userId: editor.id, type: "refresh", row: true })
    );
    await testDb().user.update({
      where: { id: editor.id },
      data: { role: "administrator" },
    });
    const res = await api.gql(AUTH_REFRESH, { scope: "backend" }, { cookie });
    const resData = expectData<RefreshData>(res);
    const access = payloadOf(resData.authRefresh.tokens.access.token);
    expect(access.user.role).toBe("administrator");
    expect(access.user.roles).toEqual(roles.getExtendedRoles("administrator"));
    expect(access.user.permissions).toEqual(
      roles.getExtendedPermissions("administrator")
    );
  });

  it("an access token sent as Bearer without a cookie cannot refresh (U-A14)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await api.gql<AuthTokensData>(
      AUTH_REFRESH,
      { scope: "backend" },
      { token }
    );
    expect(bodyOf(res)).toEqual(ACCESS_DENIED);
    expect(res.setCookie).toEqual([]);
  });

  it("when one session of a user refreshes, the user's other session still refreshes (U-A6)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const a = cookieOf(
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expiresInMs: 29 * 24 * 3600 * 1000,
      })
    );
    const b = cookieOf(
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expiresInMs: 30 * 24 * 3600 * 1000,
      })
    );
    expect(await refreshWithCookie(api, b)).toBeTruthy();
    expect(await refreshWithCookie(api, a)).toBeTruthy();
  });
});

describe("authLogout", () => {
  it("the response clears the refresh cookie (U-A15)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: editor.id },
        { token }
      )
    );
    const resData = expectData<ResultData<"authLogout">>(res);
    expect(resData.authLogout.result).toBe(true);
    const cookie = expectFound(refreshCookieHeader(res), "cookie");
    expect(cookie).toMatch(/^refreshToken=;/);
    expect(cookie).toMatch(/Max-Age=0/);
  });

  it("logout ends only the caller's tokens; another user's session still refreshes (U-A16)", async () => {
    const api = await startTestApi();
    const { editor, contributor } = getBaseline().users;
    const own = cookieOf(
      await makeToken({ userId: editor.id, type: "refresh", row: true })
    );
    const other = cookieOf(
      await makeToken({ userId: contributor.id, type: "refresh", row: true })
    );
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: editor.id },
        { token, cookie: own }
      )
    );
    const resData = expectData<ResultData<"authLogout">>(res);
    expect(resData.authLogout.result).toBe(true);
    expect(await refreshWithCookie(api, own)).toBeUndefined();
    expect(await refreshWithCookie(api, other)).toBeTruthy();
  });

  it("when one session of a user logs out, the user's other session still refreshes (U-A6)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const leaving = cookieOf(
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expiresInMs: 29 * 24 * 3600 * 1000,
      })
    );
    const staying = cookieOf(
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expiresInMs: 30 * 24 * 3600 * 1000,
      })
    );
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: editor.id },
        { token, cookie: leaving }
      )
    );
    const resData = expectData<ResultData<"authLogout">>(res);
    expect(resData.authLogout.result).toBe(true);
    expect(await refreshWithCookie(api, leaving)).toBeUndefined();
    expect(await refreshWithCookie(api, staying)).toBeTruthy();
  });

  it("a refused logout of a foreign user id leaves the other user's session untouched (U-A17)", async () => {
    const api = await startTestApi();
    const { editor, administrator } = getBaseline().users;
    const victim = cookieOf(
      await makeToken({ userId: administrator.id, type: "refresh", row: true })
    );
    const token = await makeToken({ userId: editor.id, type: "access" });
    await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: administrator.id },
        { token }
      )
    );
    expect(
      await testDb().token.count({
        where: { userId: administrator.id, type: "refresh" },
      })
    ).toBe(1);
    expect(await refreshWithCookie(api, victim)).toBeTruthy();
  });

  it("a logout without a valid login is refused with Logout Failed / UNAUTHENTICATED (U-A17)", async () => {
    const api = await startTestApi();
    const { administrator } = getBaseline().users;
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(AUTH_LOGOUT, {
        userId: administrator.id,
      })
    );
    expect(bodyOf(res)).toEqual({
      errors: [{ message: "Logout Failed (1)", code: "UNAUTHENTICATED" }],
      data: null,
    });
  });

  it("a refused logout of a foreign user id by a logged-in caller answers Access Denied / FORBIDDEN (U-A17)", async () => {
    const api = await startTestApi();
    const { editor, administrator } = getBaseline().users;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: administrator.id },
        { token }
      )
    );
    expect(bodyOf(res)).toEqual(ACCESS_DENIED);
  });

  it("the logout of one session leaves the access token of the user's other session working", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const leaving = await makeToken({ userId: editor.id, type: "access" });
    const staying = await makeToken({ userId: editor.id, type: "access" });
    const out = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: editor.id },
        { token: leaving }
      )
    );
    const outData = expectData<ResultData<"authLogout">>(out);
    expect(outData.authLogout.result).toBe(true);
    const read = await api.gql<ProfileReadData>(
      `query ($id: Int!) { userProfileRead(scope: "backend", id: $id) { id } }`,
      { id: editor.id },
      { token: staying }
    );
    expect(read.data?.userProfileRead?.id).toBe(editor.id);
  });

  it("a refused logout of a foreign user id sends no cookie-clearing Set-Cookie (U-A18)", async () => {
    const api = await startTestApi();
    const { editor, administrator } = getBaseline().users;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authLogout">>(
        AUTH_LOGOUT,
        { userId: administrator.id },
        { token }
      )
    );
    expect(res.errors?.length).toBe(1);
    expect(res.data).toBeNull();
    expect(refreshCookieHeader(res)).toBeUndefined();
  });
});
