/**
 * Session tokens around login, logout and password reset when the token delete is slow.
 * The interleaving helper holds `daoTokenDeleteMany` (called by serviceAuth through
 * `dao/token`) so the order of "delete old tokens" and "write new token" is fixed by the test,
 * not by the database.
 *
 * Fallback: after a fix the operation itself waits for the held delete and would never answer
 * while the hold is in place. `settlesWithin` then gives up after FALLBACK_MS and the test
 * releases the hold first. Today the operation answers at once, so the fallback never decides
 * the outcome.
 */
import type { ProfileReadData, ResultData } from "./types";
import { describe, expect, it, vi } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi, type Session, type TestApi } from "../../support/api";
import { apiModule, holdCall } from "../../support/interleave";
import {
  AUTH_LOGOUT,
  AUTH_PASSWORD_REQUEST,
  AUTH_PASSWORD_RESET,
  PROFILE_READ,
  jwtOfCookie,
  refreshWithCookie,
  settlesWithin,
} from "./documents";
import { expectFound } from "../../support/graphql-result";

type TokenDao = typeof import("../../../src/dao/token");

const FALLBACK_MS = 5_000; // only reached once the code waits for the held delete (after a fix); bcrypt in login needs headroom under load

const tokenDao = () => apiModule<TokenDao>("dao/token");

/**
 * A login whose old-token delete has finished before the new refresh token is written
 * (the order the code intends), so the session is known to be good.
 */
async function orderedLogin(
  api: TestApi,
  role: "editor" | "administrator"
): Promise<Session> {
  const dao = await tokenDao();
  const del = holdCall(dao, "daoTokenDeleteMany");
  const create = holdCall(dao, "daoTokenCreate");
  const login = api.loginAs(role);
  await del.reached;
  del.release();
  await del.settled;
  await create.reached;
  create.release();
  const s = await login;
  await create.settled;
  del.restore();
  create.restore();
  return s;
}

/** the reset token of a password request: it is made after the request has been answered */
const resetTokenOf = (userId: number) =>
  vi.waitFor(async () => {
    const found = await testDb().token.findFirst({
      where: { userId, type: "resetPassword" },
    });
    if (!found) throw new Error("no reset token yet");
    return found;
  });

describe("login token delete", () => {
  it("a login whose token delete finishes first leaves a usable session", async () => {
    const api = await startTestApi();
    const s = await orderedLogin(api, "editor");
    expect(await refreshWithCookie(api, s.refreshCookie)).toBeTruthy();
  });

  it("login leaves a usable session even when its old-token delete runs after the new token is written", async () => {
    const api = await startTestApi();
    const hold = holdCall(await tokenDao(), "daoTokenDeleteMany");
    const login = api.loginAs("editor");
    await hold.reached;
    await settlesWithin(login, FALLBACK_MS); // today: the login answers (new refresh token written) while the delete waits
    hold.release();
    await hold.settled;
    const s = await login;
    expect(await refreshWithCookie(api, s.refreshCookie)).toBeTruthy();
  });

  it("two logins in a row: the second login's session survives the first login's delayed token delete", async () => {
    const api = await startTestApi();
    const hold = holdCall(await tokenDao(), "daoTokenDeleteMany"); // the first login's delete
    const first = api.loginAs("editor");
    await hold.reached;
    if (!(await settlesWithin(first, FALLBACK_MS))) hold.release();
    await first;
    const second = await api.loginAs("editor");
    hold.release();
    await hold.settled;
    expect(await refreshWithCookie(api, second.refreshCookie)).toBeTruthy();
  });
});

describe("login and the user's other sessions", () => {
  it("a login removes the user's expired refresh rows and keeps the live ones", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const f = getFactories();
    const expired = await f.token({
      userId: editor.id,
      type: "refresh",
      expires: new Date(Date.now() - 60_000),
    });
    const live = await f.token({
      userId: editor.id,
      type: "refresh",
      expires: new Date(Date.now() + 3_600_000),
    });
    const s = await orderedLogin(api, "editor");
    const tokens = (
      await testDb().token.findMany({
        where: { userId: editor.id, type: "refresh" },
      })
    ).map((row) => row.token);
    expect(tokens).not.toContain(expired.token);
    expect(tokens).toContain(live.token);
    expect(tokens).toContain(jwtOfCookie(s.refreshCookie));
  });
});

describe("logout and password reset token delete", () => {
  it("after logout the refresh cookie no longer refreshes (delete finished)", async () => {
    const api = await startTestApi();
    const s = await orderedLogin(api, "editor");
    const hold = holdCall(await tokenDao(), "daoTokenDeleteMany");
    const out = api.gql<ResultData<"authLogout">>(
      AUTH_LOGOUT,
      { userId: s.user.id },
      { token: s.accessToken, cookie: s.refreshCookie }
    );
    await hold.reached;
    hold.release();
    await Promise.all([out, hold.settled]);
    expect(await refreshWithCookie(api, s.refreshCookie)).toBeUndefined();
  });

  it("logout has deleted the refresh token by the time it answers", async () => {
    const api = await startTestApi();
    const s = await orderedLogin(api, "editor");
    const hold = holdCall(await tokenDao(), "daoTokenDeleteMany");
    const out = api.gql<ResultData<"authLogout">>(
      AUTH_LOGOUT,
      { userId: s.user.id },
      { token: s.accessToken, cookie: s.refreshCookie }
    );
    await hold.reached;
    if (!(await settlesWithin(out, FALLBACK_MS))) {
      hold.release();
      await hold.settled;
    }
    expect((await out).data?.authLogout?.result).toBe(true);
    const stillRefreshes = await refreshWithCookie(api, s.refreshCookie);
    hold.release();
    await hold.settled;
    expect(stillRefreshes).toBeUndefined();
  });

  it("password reset has ended the old sessions by the time it answers", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const s = await orderedLogin(api, "editor");
    const req = await api.gql<ResultData<"authPasswordRequest">>(
      AUTH_PASSWORD_REQUEST,
      {
        scope: "backend",
        email: editor.email,
      }
    );
    expect(req.data?.authPasswordRequest?.result).toBe(true);
    const row = expectFound(await resetTokenOf(editor.id), "row");
    expect(row?.token).toBeTruthy();

    const hold = holdCall(await tokenDao(), "daoTokenDeleteMany");
    const reset = api.gql<ResultData<"authPasswordReset">>(
      AUTH_PASSWORD_RESET,
      {
        password: "a-new-password-1",
        token: row.token,
      }
    );
    await hold.reached;
    if (!(await settlesWithin(reset, FALLBACK_MS))) {
      hold.release();
      await hold.settled;
    }
    expect((await reset).data?.authPasswordReset?.result).toBe(true);
    const oldSessionRefreshes = await refreshWithCookie(api, s.refreshCookie);
    hold.release();
    await hold.settled;
    expect(oldSessionRefreshes).toBeUndefined();
  });
});

describe("password reset and tokens issued before", () => {
  it("after a password reset an access token issued before is refused", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const s = await orderedLogin(api, "editor");
    const read = () =>
      api.gql<ProfileReadData>(
        PROFILE_READ,
        { scope: "backend", id: editor.id },
        { token: s.accessToken }
      );
    expect((await read()).data?.userProfileRead?.id).toBe(editor.id); // premise: the token works before the reset

    await api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const row = expectFound(await resetTokenOf(editor.id), "row");
    const reset = await api.gql<ResultData<"authPasswordReset">>(
      AUTH_PASSWORD_RESET,
      {
        password: "a-new-password-1",
        token: row.token,
      }
    );
    expect(reset.data?.authPasswordReset?.result).toBe(true);

    expect((await read()).data?.userProfileRead ?? null).toBeNull();
  });
});
