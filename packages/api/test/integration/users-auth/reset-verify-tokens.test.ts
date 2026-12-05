/**
 * authPasswordReset, authVerifyEmail and authRequestEmailVerificationEmail without mail capture: which tokens work,
 * what the answers say, and what a reset or a verification changes. Mail contents are in `auth-mails.test.ts`.
 *
 * Targets (file › function):
 * - packages/api/src/schema/auth.ts › authPasswordReset, authVerifyEmail, authRequestEmailVerificationEmail
 * - packages/api/src/services/serviceAuth.ts › authResetPassword, authVerifyEmail
 * - packages/api/src/services/serviceToken.ts › tokenVerify, tokenVerifyInDB
 * - packages/api/src/schema/helpers/authorizeApiUser.ts › authorizeApiUser
 * - packages/api/src/schema/helpers/isCurrentApiUser.ts › isCurrentApiUser
 *
 * Reset and verify tokens come from `makeToken` with their row. The token delete of reset and verify is not awaited
 * by the code, so `settleTokenDeletes` waits for it before a later assertion.
 */
import { expectData } from "../../support/graphql-result";
import type { ResultData } from "../auth/types";
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { makeToken } from "../../support/tokens";
import {
  AUTH_PASSWORD_RESET,
  AUTH_REQUEST_VERIFICATION,
  AUTH_VERIFY_EMAIL,
  refreshWithCookie,
} from "../auth/documents";
import { bodyOf, refreshCookieHeader, settleTokenDeletes } from "./helpers";

const RESET_FAILED = {
  errors: [
    {
      message: "[auth.authResetPassword] Password reset failed",
      code: "BAD_REQUEST",
    },
  ],
  data: null,
};
const VERIFY_FAILED = {
  errors: [{ message: "Email verification failed", code: "UNAUTHORIZED" }],
  data: null,
};
const NEW_PASSWORD = "a-new-password-1";

const reset = async (token: string, password = NEW_PASSWORD) =>
  (await startTestApi()).gql<ResultData<"authPasswordReset">>(
    AUTH_PASSWORD_RESET,
    { password, token }
  );
const verify = async (token: string) =>
  (await startTestApi()).gql<ResultData<"authVerifyEmail">>(AUTH_VERIFY_EMAIL, {
    token,
  });
const canLogin = async (email: string, password: string) => {
  try {
    await (await startTestApi()).login(email, password);
    return true;
  } catch {
    return false;
  }
};

describe("authPasswordReset", () => {
  it("a valid token sets the new password, the old one stops working, and the response clears the cookie (U-A25)", async () => {
    const editor = getBaseline().users.editor;
    const token = await makeToken({
      userId: editor.id,
      type: "resetPassword",
      row: true,
    });
    const res = await settleTokenDeletes(() => reset(token));
    const resData = expectData<ResultData<"authPasswordReset">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.authPasswordReset.result).toBe(true);
    expect(refreshCookieHeader(res)).toMatch(/^refreshToken=;.*Max-Age=0/);
    expect(await canLogin(editor.email, NEW_PASSWORD)).toBe(true);
    expect(await canLogin(editor.email, editor.password)).toBe(false);
  });

  it("the used token cannot be used a second time (U-A26)", async () => {
    const editor = getBaseline().users.editor;
    const token = await makeToken({
      userId: editor.id,
      type: "resetPassword",
      row: true,
    });
    await settleTokenDeletes(() => reset(token));
    const again = await reset(token, "another-password-2");
    expect(bodyOf(again)).toEqual(RESET_FAILED);
    expect(await canLogin(editor.email, NEW_PASSWORD)).toBe(true);
    expect(await canLogin(editor.email, "another-password-2")).toBe(false);
  });

  it("after the reset (delete finished) the old refresh cookies no longer refresh (U-A27)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh", row: true })}`;
    const token = await makeToken({
      userId: editor.id,
      type: "resetPassword",
      row: true,
    });
    await settleTokenDeletes(() => reset(token));
    expect(await refreshWithCookie(api, cookie)).toBeUndefined();
  });

  it("an expired reset token is refused and the password stays (U-A28)", async () => {
    const editor = getBaseline().users.editor;
    const token = await makeToken({
      userId: editor.id,
      type: "resetPassword",
      row: true,
      expired: true,
    });
    expect(bodyOf(await reset(token))).toEqual(RESET_FAILED);
    expect(await canLogin(editor.email, editor.password)).toBe(true);
    expect(await canLogin(editor.email, NEW_PASSWORD)).toBe(false);
  });

  it("a verify-email, an access and a refresh token used as reset token are refused and nothing changes (U-A29)", async () => {
    const editor = getBaseline().users.editor;
    const wrongTypes = [
      await makeToken({ userId: editor.id, type: "verifyEmail", row: true }),
      await makeToken({ userId: editor.id, type: "access", row: true }),
      await makeToken({ userId: editor.id, type: "refresh", row: true }),
    ];
    for (const token of wrongTypes)
      expect(bodyOf(await reset(token))).toEqual(RESET_FAILED);
    expect(await testDb().token.count({ where: { userId: editor.id } })).toBe(
      3
    ); // before the login below clears sessions
    expect(await canLogin(editor.email, editor.password)).toBe(true);
  });

  it("a garbage token answers Password reset failed / BAD_REQUEST and changes nothing (U-A30)", async () => {
    const editor = getBaseline().users.editor;
    const res = await reset("garbage");
    expect(bodyOf(res)).toEqual(RESET_FAILED);
    expect(res.status).toBe(200);
    expect(await canLogin(editor.email, editor.password)).toBe(true);
  });

  it("a banned user can reset the password and still cannot log in (U-A31)", async () => {
    const banned = await getFactories().user({
      role: "editor",
      userBanned: true,
    });
    const token = await makeToken({
      userId: banned.id,
      type: "resetPassword",
      row: true,
    });
    const res = await settleTokenDeletes(() => reset(token));
    const resData = expectData<ResultData<"authPasswordReset">>(res);
    expect(resData.authPasswordReset.result).toBe(true);
    expect(await canLogin(banned.email, NEW_PASSWORD)).toBe(false);
    expect(await canLogin(banned.email, banned.password)).toBe(false);
  });

  it("a reset with a password shorter than ten characters is refused (U-A32)", async () => {
    const f = getFactories();
    const nine = await f.user({ role: "editor" });
    const empty = await f.user({ role: "editor" });
    const nineToken = await makeToken({
      userId: nine.id,
      type: "resetPassword",
      row: true,
    });
    const emptyToken = await makeToken({
      userId: empty.id,
      type: "resetPassword",
      row: true,
    });
    const nineRes = await settleTokenDeletes(() =>
      reset(nineToken, "abcdefghi")
    );
    const emptyRes = await settleTokenDeletes(() => reset(emptyToken, ""));
    expect(nineRes.data?.authPasswordReset ?? null).toBeNull();
    expect(emptyRes.data?.authPasswordReset ?? null).toBeNull();
    expect(await canLogin(nine.email, nine.password)).toBe(true);
    expect(await canLogin(empty.email, empty.password)).toBe(true);
  });

  it("a refused short password answers like every other password refusal and leaves the token usable; exactly ten characters work with the same token", async () => {
    const u = await getFactories().user({ role: "editor" });
    const token = await makeToken({
      userId: u.id,
      type: "resetPassword",
      row: true,
    });
    const refused = await settleTokenDeletes(() => reset(token, "abcdefghi"));
    expect([
      refused.errors?.[0]?.message,
      refused.errors?.[0]?.extensions?.code,
    ]).toEqual(["Invalid password input", "BAD_USER_INPUT"]);

    const accepted = await settleTokenDeletes(() => reset(token, "abcdefghij"));
    const acceptedData = expectData<ResultData<"authPasswordReset">>(accepted);
    expect(acceptedData.authPasswordReset.result).toBe(true);
    expect(await canLogin(u.email, "abcdefghij")).toBe(true);
  });
});

describe("authRequestEmailVerificationEmail refusals", () => {
  it.each(["administrator", "editor", "contributor", "user"] as const)(
    "a %s cannot request a verification mail for another user (U-A34)",
    async (role) => {
      const api = await startTestApi();
      const { users } = getBaseline();
      const other = role === "editor" ? users.contributor : users.editor;
      const token = await makeToken({ userId: users[role].id, type: "access" });
      const res = await api.gql<
        ResultData<"authRequestEmailVerificationEmail">
      >(
        AUTH_REQUEST_VERIFICATION,
        { scope: "backend", userId: other.id },
        { token }
      );
      expect(bodyOf(res)).toEqual({
        errors: [{ message: "Access Denied", code: "FORBIDDEN" }],
        data: null,
      });
      expect(
        await testDb().token.count({ where: { type: "verifyEmail" } })
      ).toBe(0);
    }
  );

  it("an anonymous caller is refused (U-A34)", async () => {
    const api = await startTestApi();
    const res = await api.gql<ResultData<"authRequestEmailVerificationEmail">>(
      AUTH_REQUEST_VERIFICATION,
      {
        scope: "backend",
        userId: getBaseline().users.editor.id,
      }
    );
    expect(bodyOf(res)).toEqual({
      errors: [{ message: "Access Denied", code: "FORBIDDEN" }],
      data: null,
    });
    expect(await testDb().token.count({ where: { type: "verifyEmail" } })).toBe(
      0
    );
  });

  it("an expired access token with a valid refresh cookie gets the exact refresh hint (U-A35)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({
      userId: editor.id,
      type: "access",
      expired: true,
    });
    const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh", row: true })}`;
    const res = await api.gql<ResultData<"authRequestEmailVerificationEmail">>(
      AUTH_REQUEST_VERIFICATION,
      { scope: "backend", userId: editor.id },
      { token, cookie }
    );
    expect(res.status).toBe(200);
    expect(res.errors).toEqual([
      {
        message: "Authentication failed (maybe refresh)",
        extensions: { code: "UNAUTHENTICATED" },
      },
    ]);
    expect(res.data).toBeNull();
    expect(await testDb().token.count({ where: { type: "verifyEmail" } })).toBe(
      0
    );
  });
});

describe("authVerifyEmail", () => {
  it("a garbage token answers Email verification failed / UNAUTHORIZED (U-A37)", async () => {
    const res = await verify("garbage");
    expect(bodyOf(res)).toEqual(VERIFY_FAILED);
    expect(res.status).toBe(200);
  });

  it("an expired verify token and a reset token are refused and nothing changes (U-A37)", async () => {
    const u = await getFactories().user({ role: "user", emailVerified: false });
    const expired = await makeToken({
      userId: u.id,
      type: "verifyEmail",
      row: true,
      expired: true,
    });
    const resetToken = await makeToken({
      userId: u.id,
      type: "resetPassword",
      row: true,
    });
    expect(bodyOf(await verify(expired))).toEqual(VERIFY_FAILED);
    expect(bodyOf(await verify(resetToken))).toEqual(VERIFY_FAILED);
    expect(
      (await testDb().user.findUnique({ where: { id: u.id } }))?.emailVerified
    ).toBe(false);
    expect(await testDb().token.count({ where: { userId: u.id } })).toBe(2);
  });

  it("verification works for an anonymous caller (U-A38)", async () => {
    const u = await getFactories().user({ role: "user", emailVerified: false });
    const token = await makeToken({
      userId: u.id,
      type: "verifyEmail",
      row: true,
    });
    const res = await settleTokenDeletes(() => verify(token));
    const resData = expectData<ResultData<"authVerifyEmail">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.authVerifyEmail.result).toBe(true);
    expect(
      (await testDb().user.findUnique({ where: { id: u.id } }))?.emailVerified
    ).toBe(true);
  });
});
