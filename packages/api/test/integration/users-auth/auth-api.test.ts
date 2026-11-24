/**
 * Characterisation of the auth API (`authLogin`, `authRefresh`, `authLogout`, `authPasswordRequest`,
 * `authPasswordReset`, `userProfilePasswordUpdate`) through GraphQL: the whole answer with every output
 * field selected, what a malformed e-mail does, and that refused calls set no cookie. Written against the
 * Nexus schema and kept unchanged across the move to Pothos: the answers must not change.
 *
 * Sessions, tokens, rate limits and the cookie attributes are pinned by the other files of this directory
 * and of `../auth`.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline } from "../../support/db";
import { refreshCookieHeader } from "./helpers";

const SCOPE = "backend";

const LOGIN_ALL = `mutation ($scope: String!, $email: EmailAddress!, $password: String!) {
  authLogin(scope: $scope, email: $email, password: $password) {
    __typename
    user { __typename id }
    tokens { __typename access { __typename expires } refresh { __typename expires } preview { __typename expires } }
  }
}`;
const LOGIN_REFRESH_TOKEN = `mutation ($scope: String!, $email: EmailAddress!, $password: String!) {
  authLogin(scope: $scope, email: $email, password: $password) { tokens { refresh { token expires } } }
}`;
const REFRESH_ALL = `mutation ($scope: String!) {
  authRefresh(scope: $scope) {
    __typename
    user { __typename id }
    tokens { __typename access { __typename expires } refresh { __typename expires } preview { __typename expires } }
  }
}`;
const LOGOUT =
  "mutation ($userId: Int!) { authLogout(userId: $userId) { result } }";
const PASSWORD_REQUEST = `mutation ($scope: String!, $email: EmailAddress!) { authPasswordRequest(scope: $scope, email: $email) { result } }`;
const PASSWORD_RESET =
  "mutation ($password: String!, $token: String!) { authPasswordReset(password: $password, token: $token) { result } }";
const PROFILE_PASSWORD_UPDATE = `mutation ($scope: String!, $id: Int!, $password: String!) { userProfilePasswordUpdate(scope: $scope, id: $id, password: $password) { id } }`;

describe("authLogin", () => {
  it("answers the payload of the user: id, tokens with their expiry", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;

    const res = await api.gql(LOGIN_ALL, {
      scope: SCOPE,
      email: editor.email,
      password: editor.password,
    });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      authLogin: {
        __typename: "AuthPayload",
        user: { __typename: "AuthUser", id: editor.id },
        tokens: {
          __typename: "AuthPayloadTokens",
          access: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
          refresh: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
          preview: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
        },
      },
    });
    expect(refreshCookieHeader(res)).toMatch(/^refreshToken=/);
  });

  it("a client that selects tokens.refresh.token gets a field error: the token is replaced by a text the JWT type cannot serialize", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;

    const res = await api.gql(LOGIN_REFRESH_TOKEN, {
      scope: SCOPE,
      email: editor.email,
      password: editor.password,
    });

    expect(res.status).toBe(200);
    expect(
      res.errors?.map((e) => ({ message: e.message, path: e.path }))
    ).toEqual([
      {
        message: "GraphQLError Value is not a valid JWT: content is hidden ;-P",
        path: undefined,
      },
    ]);
    // the field is nullable: the rest of the answer stays
    expect(res.data).toEqual({
      authLogin: {
        tokens: { refresh: { token: null, expires: expect.any(String) } },
      },
    });
  });

  it("a malformed e-mail address is refused before the resolver runs", async () => {
    const api = await startTestApi();

    const res = await api.gql(LOGIN_ALL, {
      scope: SCOPE,
      email: "not-an-address",
      password: "x",
    });

    expect(res.status).toBe(400);
    expect(res.errors?.map((e) => e.message)).toEqual([
      'Variable "$email" got invalid value "not-an-address"; Value is not a valid email address: not-an-address',
    ]);
    expect(res.data).toBeUndefined();
    expect(res.setCookie).toEqual([]);
  });
});

describe("authRefresh", () => {
  it("answers the payload of the refreshed session and sets the rotated cookie", async () => {
    const api = await startTestApi();
    const session = await api.loginAs("editor");

    const res = await api.gql(
      REFRESH_ALL,
      { scope: SCOPE },
      { cookie: session.refreshCookie }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      authRefresh: {
        __typename: "AuthPayload",
        user: null,
        tokens: {
          __typename: "AuthPayloadTokens",
          access: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
          refresh: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
          preview: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
        },
      },
    });
    expect(refreshCookieHeader(res)).toMatch(/^refreshToken=/);
  });
});

describe("authLogout", () => {
  it("a caller with only the refresh cookie (no access token) logs out their own user: result true and the cookie is cleared", async () => {
    const api = await startTestApi();
    const session = await api.loginAs("editor");

    const res = await api.gql(
      LOGOUT,
      { userId: session.user.id },
      { cookie: session.refreshCookie }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ authLogout: { result: true } });
    expect(refreshCookieHeader(res)).toMatch(/^refreshToken=;/);
  });
});

describe("authPasswordRequest", () => {
  it("answers result true for an address that belongs to nobody", async () => {
    const api = await startTestApi();

    const res = await api.gql(PASSWORD_REQUEST, {
      scope: SCOPE,
      email: "nobody@nowhere.test",
    });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ authPasswordRequest: { result: true } });
  });
});

describe("refused password changes", () => {
  it("authPasswordReset with a token that is not one is refused and sets no cookie", async () => {
    const api = await startTestApi();

    const res = await api.gql(PASSWORD_RESET, {
      password: "a-long-password-1",
      token: "garbage",
    });

    expect(res.errors).toEqual([
      {
        message: "[auth.authResetPassword] Password reset failed",
        locations: [{ line: 1, column: expect.any(Number) }],
        path: ["authPasswordReset"],
        extensions: { code: "BAD_REQUEST" },
      },
    ]);
    expect(res.data).toBeNull();
    expect(res.setCookie).toEqual([]);
  });

  it("userProfilePasswordUpdate for a foreign id is refused and sets no cookie", async () => {
    const api = await startTestApi();
    const session = await api.loginAs("editor");
    const { contributor } = getBaseline().users;

    const res = await api.gql(
      PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: contributor.id, password: "a-long-password-1" },
      { as: session }
    );

    expect(res.errors).toEqual([
      { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
    ]);
    expect(res.data).toBeNull();
    expect(res.setCookie).toEqual([]);
  });
});
