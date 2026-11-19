/**
 * Token types and token lifetime: only an access token authorises a request, and an access
 * token stops working once its session has ended (logout, ban).
 *
 * The probes are resolvers unrelated to previewing content: `users` (needs `userRead`,
 * administrator only), `userProfileRead` (own profile) and `authLogout` (needs only a user
 * whose id matches). Assertions check the outcome (protected data returned or not), never an
 * error text, because the shape of a fix is open.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { AUTH_LOGIN, AUTH_LOGOUT, PROFILE_READ, USERS_EMAILS, accessTokenOf, jwtOfCookie } from "./documents";

const loginRaw = async (role: "administrator" | "editor") => {
  const api = await startTestApi();
  const u = getBaseline().users[role];
  const res = await api.gql(AUTH_LOGIN, { scope: "backend", email: u.email, password: u.password });
  return { api, res, user: u };
};

describe("token types", () => {
  it("the access token of an administrator reads the user list", async () => {
    const { api, res } = await loginRaw("administrator");
    const access = accessTokenOf(res);
    expect(access).toBeTruthy();
    const users = await api.gql(USERS_EMAILS, {}, { token: access });
    expect(users.errors).toBeUndefined();
    expect(users.data?.users?.users?.length).toBeGreaterThan(0);
  });

  it("[BUG] S4 a preview token used as Bearer access token does not read the user list", async () => {
    const { api, res } = await loginRaw("administrator");
    const preview = res.data?.authLogin?.tokens?.preview?.token;
    expect(preview).toBeTruthy();
    const users = await api.gql(USERS_EMAILS, {}, { token: preview });
    expect(users.data?.users?.users ?? null).toBeNull();
  });

  it("[BUG] S4 a refresh token used as Bearer access token cannot call authLogout", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    const res = await api.gql(AUTH_LOGOUT, { userId: s.user.id }, { token: jwtOfCookie(s.refreshCookie) });
    expect(res.data?.authLogout?.result ?? null).not.toBe(true);
  });

  it("without any token authLogout is refused", async () => {
    const api = await startTestApi();
    const res = await api.gql(AUTH_LOGOUT, { userId: getBaseline().users.editor.id });
    expect(res.data?.authLogout?.result ?? null).not.toBe(true);
  });
});

describe("access token after the session ended", () => {
  it("[BUG] S17 the access token issued before logout is rejected after logout", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    const vars = { scope: "backend", id: s.user.id };
    const before = await api.gql(PROFILE_READ, vars, { token: s.accessToken });
    expect(before.data?.userProfileRead?.id).toBe(s.user.id);

    const out = await api.gql(AUTH_LOGOUT, { userId: s.user.id }, { as: s });
    expect(out.data?.authLogout?.result).toBe(true);

    // only the old access token, no refresh cookie
    const after = await api.gql(PROFILE_READ, vars, { token: s.accessToken });
    expect(after.data?.userProfileRead ?? null).toBeNull();
  });

  it("[BUG] S17 the access token of a user who has since been banned is rejected", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("administrator");
    const before = await api.gql(USERS_EMAILS, {}, { token: s.accessToken });
    expect(before.data?.users?.users?.length).toBeGreaterThan(0);

    await testDb().user.update({ where: { id: s.user.id }, data: { userBanned: true } });

    const after = await api.gql(USERS_EMAILS, {}, { token: s.accessToken });
    expect(after.data?.users?.users ?? null).toBeNull();
  });

  it("a banned user cannot log in", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await testDb().user.update({ where: { id: editor.id }, data: { userBanned: true } });
    const res = await api.gql(AUTH_LOGIN, { scope: "backend", email: editor.email, password: editor.password });
    expect(accessTokenOf(res)).toBeUndefined();
  });
});
