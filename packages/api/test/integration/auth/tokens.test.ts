/**
 * Token types and token lifetime: only an access token authorises a request, and an access
 * token stops working once its session has ended (logout, ban).
 *
 * The probes are resolvers unrelated to previewing content: `users` (needs `userRead`,
 * administrator only), `userProfileRead` (own profile) and `authLogout` (needs only a user
 * whose id matches). Assertions check the outcome (protected data returned or not), never an
 * error text, because the shape of a fix is open.
 */
import type {
  AuthTokensData,
  ProfileReadData,
  ResultData,
  UsersEmailsData,
} from "./types";
import { request } from "node:http";
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { makeToken } from "../../support/tokens";
import { startTestApi } from "../../support/api";
import {
  AUTH_LOGIN,
  AUTH_LOGOUT,
  PROFILE_READ,
  USERS_EMAILS,
  accessTokenOf,
  jwtOfCookie,
} from "./documents";

const loginRaw = async (role: "administrator" | "editor") => {
  const api = await startTestApi();
  const u = getBaseline().users[role];
  const res = await api.gql<AuthTokensData>(AUTH_LOGIN, {
    scope: "backend",
    email: u.email,
    password: u.password,
  });
  return { api, res, user: u };
};

describe("token types", () => {
  it("the access token of an administrator reads the user list", async () => {
    const { api, res } = await loginRaw("administrator");
    const access = accessTokenOf(res);
    expect(access).toBeTruthy();
    const users = await api.gql<UsersEmailsData>(
      USERS_EMAILS,
      {},
      { token: access }
    );
    expect(users.errors).toBeUndefined();
    expect(users.data?.users?.users?.length).toBeGreaterThan(0);
  });

  it("a preview token used as Bearer access token does not read the user list", async () => {
    const { api, res } = await loginRaw("administrator");
    const preview = res.data?.authLogin?.tokens?.preview?.token ?? undefined;
    expect(preview).toBeTruthy();
    const users = await api.gql<UsersEmailsData>(
      USERS_EMAILS,
      {},
      { token: preview }
    );
    expect(users.data?.users?.users ?? null).toBeNull();
  });

  it("a refresh token used as Bearer access token cannot call authLogout", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    const res = await api.gql<ResultData<"authLogout">>(
      AUTH_LOGOUT,
      { userId: s.user.id },
      { token: jwtOfCookie(s.refreshCookie) }
    );
    expect(res.data?.authLogout?.result ?? null).not.toBe(true);
  });

  it("without any token authLogout is refused", async () => {
    const api = await startTestApi();
    const res = await api.gql<ResultData<"authLogout">>(AUTH_LOGOUT, {
      userId: getBaseline().users.editor.id,
    });
    expect(res.data?.authLogout?.result ?? null).not.toBe(true);
  });
});

describe("other token types as Bearer access token", () => {
  it("a password-reset token and a verify-email token do not read the user list", async () => {
    const api = await startTestApi();
    const admin = getBaseline().users.administrator;
    for (const type of ["resetPassword", "verifyEmail"] as const) {
      const token = await makeToken({ userId: admin.id, type, row: true });
      const users = await api.gql<UsersEmailsData>(USERS_EMAILS, {}, { token });
      expect(users.data?.users?.users ?? null).toBeNull();
    }
  });

  it("an editor's preview token cannot update an event and cannot read the user list", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const event = await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.DRAFT,
    });
    const preview = await makeToken({ userId: editor.id, type: "preview" });

    const update = await api.gql<{ eventUpdate?: { id: number } | null }>(
      `mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id } }`,
      {
        id: event.id,
        data: {
          title: { de: "changed" },
          slug: { de: "changed" },
          status: 1,
          address: "a",
          isFree: true,
          organiser: "o",
          ticketFee: "0",
          owner: { connect: { id: editor.id } },
        },
      },
      { token: preview }
    );
    expect(update.data?.eventUpdate ?? null).toBeNull();
    expect(
      (await testDb().event.findUnique({ where: { id: event.id } }))?.title_de
    ).not.toBe("changed");

    const users = await api.gql<UsersEmailsData>(
      USERS_EMAILS,
      {},
      { token: preview }
    );
    expect(users.data?.users?.users ?? null).toBeNull();
  });

  it("a GET carrying a preview-looking JSON body does not make a preview token read the user list", async () => {
    const api = await startTestApi();
    const admin = getBaseline().users.administrator;
    const preview = await makeToken({ userId: admin.id, type: "preview" });
    // fetch refuses a body on GET, so the request is sent with node:http
    const body = await new Promise<{ data?: { users?: unknown } }>(
      (resolve, reject) => {
        const target = new URL(
          `${api.url}/graphql?query=${encodeURIComponent(
            "{ users { users { email } } }"
          )}`
        );
        const payload = JSON.stringify({ query: "query { frontendSettings }" });
        const req = request(
          target,
          {
            method: "GET",
            headers: {
              authorization: `Bearer ${preview}`,
              "content-type": "application/json",
              "content-length": Buffer.byteLength(payload),
            },
          },
          (res) => {
            let text = "";
            res.on("data", (c) => (text += c));
            res.on("end", () => resolve(JSON.parse(text || "{}")));
          }
        );
        req.on("error", reject);
        req.end(payload);
      }
    );
    expect(body?.data?.users ?? null).toBeNull();
  });

  it("an editor's preview token still reads an unpublished event on the event query", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const event = await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.DRAFT,
    });
    const preview = await makeToken({ userId: editor.id, type: "preview" });

    const res = await api.gql<{ event?: { id: number } | null }>(
      `query ($id: Int!) { event(id: $id) { id } }`,
      { id: event.id },
      { token: preview }
    );
    expect(res.data?.event?.id).toBe(event.id);
  });

  it("a refresh token as Bearer is refused before execution, also on public data", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.DRAFT,
    });
    await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.PUBLISHED,
    });
    const refresh = await makeToken({
      userId: editor.id,
      type: "refresh",
      row: true,
    });

    const events = await api.gql(
      `query { events { events { id } } }`,
      {},
      { token: refresh }
    );
    expect(events.errors).toEqual([
      {
        message: "Authentication failed (maybe refresh)",
        extensions: { code: "UNAUTHENTICATED" },
      },
    ]);
    expect(events.data).toBeNull();
  });
});

describe("access token after the session ended", () => {
  it("the access token issued before logout is rejected after logout", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    const vars = { scope: "backend", id: s.user.id };
    const before = await api.gql<ProfileReadData>(PROFILE_READ, vars, {
      token: s.accessToken,
    });
    expect(before.data?.userProfileRead?.id).toBe(s.user.id);

    const out = await api.gql<ResultData<"authLogout">>(
      AUTH_LOGOUT,
      { userId: s.user.id },
      { as: s }
    );
    expect(out.data?.authLogout?.result).toBe(true);

    // only the old access token, no refresh cookie
    const after = await api.gql<ProfileReadData>(PROFILE_READ, vars, {
      token: s.accessToken,
    });
    expect(after.data?.userProfileRead ?? null).toBeNull();
  });

  it("a logout without a refresh cookie revokes the access token it was sent with", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    const vars = { scope: "backend", id: s.user.id };
    const out = await api.gql<ResultData<"authLogout">>(
      AUTH_LOGOUT,
      { userId: s.user.id },
      { token: s.accessToken }
    );
    expect(out.data?.authLogout?.result).toBe(true);
    const after = await api.gql<ProfileReadData>(PROFILE_READ, vars, {
      token: s.accessToken,
    });
    expect(after.data?.userProfileRead ?? null).toBeNull();
  });

  it("the access token of a user who has since been banned is rejected", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("administrator");
    const before = await api.gql<UsersEmailsData>(
      USERS_EMAILS,
      {},
      { token: s.accessToken }
    );
    expect(before.data?.users?.users?.length).toBeGreaterThan(0);

    await testDb().user.update({
      where: { id: s.user.id },
      data: { userBanned: true },
    });

    const after = await api.gql<UsersEmailsData>(
      USERS_EMAILS,
      {},
      { token: s.accessToken }
    );
    expect(after.data?.users?.users ?? null).toBeNull();
  });

  it("a banned user cannot log in", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await testDb().user.update({
      where: { id: editor.id },
      data: { userBanned: true },
    });
    const res = await api.gql<AuthTokensData>(AUTH_LOGIN, {
      scope: "backend",
      email: editor.email,
      password: editor.password,
    });
    expect(accessTokenOf(res)).toBeUndefined();
  });
});
