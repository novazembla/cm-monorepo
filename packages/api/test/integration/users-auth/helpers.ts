/**
 * Small helpers shared by the files of this directory (documents and request helpers come from `../auth/documents`).
 *
 * - `payloadOf(jwt)`: the decoded payload of a JWT (no verification).
 * - `settleTokenDeletes(run)`: runs an operation whose token delete is not awaited by the code (login, logout, reset,
 *   verify) and returns after that delete has finished, so a following assertion never depends on timing.
 * - `orderedLogin(api, email, password)`: a login whose old-token delete has finished before the new refresh token
 *   is written, so the session is not lost to the login race.
 * - `bodyOf(res)`: what the caller sees of an error answer (`errors` reduced to message and code, and `data`).
 */
import type { GqlResult, Session, TestApi } from "../../support/api";
import { apiModule, holdCall } from "../../support/interleave";

type TokenDao = typeof import("../../../src/dao/token");

export const tokenDao = () => apiModule<TokenDao>("dao/token");

export const payloadOf = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));

export async function settleTokenDeletes<T>(run: () => Promise<T>): Promise<T> {
  const hold = holdCall(await tokenDao(), "daoTokenDeleteMany");
  const delivered = hold.reached.then(() => {
    hold.release();
    return hold.settled;
  });
  const out = await run();
  if (hold.calls > 0) await delivered;
  hold.restore();
  return out;
}

export async function orderedLogin(
  api: TestApi,
  email: string,
  password: string
): Promise<Session> {
  const dao = await tokenDao();
  const del = holdCall(dao, "daoTokenDeleteMany");
  const create = holdCall(dao, "daoTokenCreate");
  const login = api.login(email, password);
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

/** The part of an answer a caller can react to: error messages with their codes, and `data`. */
export const bodyOf = (res: GqlResult) => ({
  errors: (res.errors ?? []).map((e) => ({
    message: e.message,
    code: e.extensions?.code,
  })),
  data: res.data ?? null,
});

/** The `Set-Cookie` header of the refresh cookie, or undefined. */
export const refreshCookieHeader = (res: GqlResult) =>
  res.setCookie.find((c) => c.startsWith("refreshToken="));
