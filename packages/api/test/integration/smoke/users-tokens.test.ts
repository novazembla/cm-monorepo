/**
 * Users round smoke: `makeToken` builds real signed tokens of every type and expiry, with or without the
 * Token row. A reset token from the helper works with `authPasswordReset`; tokens that must be refused are
 * refused. These tests show the helper works; they pin no behaviour beyond what the smoke needs.
 */
import type {
  AuthTokensData,
  ProfileReadData,
  ResultData,
} from "../auth/types";
import { describe, expect, it } from "vitest";
import {
  AUTH_PASSWORD_RESET,
  AUTH_REFRESH,
  PROFILE_READ,
  jwtOfCookie,
} from "../auth/documents";
import { startTestApi } from "../../support/api";
import { getBaseline, testDb } from "../../support/db";
import { makeToken } from "../../support/tokens";

const payloadOf = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
const loginWorks = async (email: string, password: string) => {
  const api = await startTestApi();
  try {
    await api.login(email, password);
    return true;
  } catch {
    return false;
  }
};

describe("makeToken smoke", () => {
  it("a reset token with its row resets the password: the new password logs in, the old one does not", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({
      userId: editor.id,
      type: "resetPassword",
      row: true,
    });

    const res = await api.gql<ResultData<"authPasswordReset">>(
      AUTH_PASSWORD_RESET,
      {
        password: "a-new-password-1",
        token,
      }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.authPasswordReset?.result).toBe(true);
    expect(await loginWorks(editor.email, "a-new-password-1")).toBe(true);
    expect(await loginWorks(editor.email, editor.password)).toBe(false);
  });

  it("a reset token that is expired, signed with another secret, of another type or without a row is refused and changes nothing", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const refused = [
      await makeToken({
        userId: editor.id,
        type: "resetPassword",
        row: true,
        expired: true,
      }),
      await makeToken({
        userId: editor.id,
        type: "resetPassword",
        row: true,
        secret: "another secret",
      }),
      await makeToken({ userId: editor.id, type: "verifyEmail", row: true }),
      await makeToken({ userId: editor.id, type: "resetPassword" }),
    ];
    for (const token of refused) {
      const res = await api.gql<ResultData<"authPasswordReset">>(
        AUTH_PASSWORD_RESET,
        {
          password: "a-new-password-1",
          token,
        }
      );
      expect(res.data?.authPasswordReset ?? null).toBeNull();
      expect(res.errors?.[0]?.message).toContain("Password reset failed");
    }
    expect(await loginWorks(editor.email, editor.password)).toBe(true);
  });

  it("an access token is accepted as Bearer; its payload carries the role, roles, permissions and scope of the type", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });

    const claims = payloadOf(token);
    expect(claims.type).toBe("access");
    expect(claims.user).toMatchObject({
      id: editor.id,
      scope: "backend",
      role: "editor",
    });
    expect(claims.user.permissions.length).toBeGreaterThan(0);
    expect(claims.exp * 1000).toBeGreaterThan(Date.now());

    const res = await api.gql<ProfileReadData>(
      PROFILE_READ,
      { scope: "backend", id: editor.id },
      { token }
    );
    expect(res.data?.userProfileRead?.id).toBe(editor.id);

    // the expired twin of the same token is not accepted
    const expired = await makeToken({
      userId: editor.id,
      type: "access",
      expired: true,
    });
    expect(payloadOf(expired).exp * 1000).toBeLessThan(Date.now());
    const refused = await api.gql<ProfileReadData>(
      PROFILE_READ,
      { scope: "backend", id: editor.id },
      { token: expired }
    );
    expect(refused.data?.userProfileRead ?? null).toBeNull();
  });

  it("a refresh token with its row works as cookie and is rotated; without a row, or expired, it does not refresh", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;

    const refresh = await makeToken({
      userId: editor.id,
      type: "refresh",
      row: true,
    });
    expect(payloadOf(refresh).user.roles).toEqual(["refresh"]);
    const ok = await api.gql<AuthTokensData>(
      AUTH_REFRESH,
      { scope: "backend" },
      { cookie: `refreshToken=${refresh}` }
    );
    expect(ok.errors).toBeUndefined();
    expect(ok.data?.authRefresh?.tokens?.access?.token).toBeTruthy();
    const rotated = ok.setCookie.find((c) => c.startsWith("refreshToken="));
    expect(rotated && jwtOfCookie(rotated.split(";")[0])).toBeTruthy();

    for (const cookie of [
      await makeToken({ userId: editor.id, type: "refresh" }),
      await makeToken({
        userId: editor.id,
        type: "refresh",
        row: true,
        expired: true,
      }),
    ]) {
      const res = await api.gql<AuthTokensData>(
        AUTH_REFRESH,
        { scope: "backend" },
        { cookie: `refreshToken=${cookie}` }
      );
      expect(res.data?.authRefresh ?? null).toBeNull();
    }
  });

  it("a preview token carries only read permissions; expires, expiresInMs and the stored row follow the options", async () => {
    const editor = getBaseline().users.editor;
    await startTestApi();
    const preview = payloadOf(
      await makeToken({ userId: editor.id, type: "preview" })
    );
    expect(preview.user.roles).toEqual(["preview"]);
    expect(
      preview.user.permissions.every((p: string) => p.includes("Read"))
    ).toBe(true);

    const at = new Date(Date.now() + 5_000);
    const exact = await makeToken({
      userId: editor.id,
      type: "verifyEmail",
      expires: at,
      row: true,
    });
    expect(payloadOf(exact).exp).toBe(at.getTime() / 1000);
    const relative = await makeToken({
      userId: editor.id,
      type: "access",
      expiresInMs: 60_000,
      role: "administrator",
    });
    expect(payloadOf(relative).user.role).toBe("administrator");

    const rows = await testDb().token.findMany({
      where: { userId: editor.id },
    });
    expect(rows.map((r) => [r.type, r.token, r.expires.getTime()])).toEqual([
      ["verifyEmail", exact, at.getTime()],
    ]);
  });
});
