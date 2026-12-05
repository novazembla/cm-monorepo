/**
 * The request context (how the Authorization header and the refresh cookie become the caller) and the branches of
 * `formatError` that a client can reach, in the default test environment (stack traces off). The development
 * environment has its own file, `format-error-development.test.ts`.
 *
 * Branches (formatError, in order): (a) a message containing "prisma" -> "Bad request"; (b) the plain "Not authorized" ->
 * "Access Denied" (FORBIDDEN) or the original message (UNAUTHENTICATED); (c) ForbiddenError / AuthenticationError pass;
 * (d) ValidationError / UserInputError pass; (e) GraphQLError: validation, UNAUTHENTICATED, ApiError with its code;
 * (f) the fallback for everything else.
 *
 * Targets (file › function):
 * - packages/api/src/schema/context.ts › context
 * - packages/api/src/yoga/maskError.ts › maskError and packages/api/src/errors/index.ts › formatClientError
 * - packages/api/src/schema/helpers/authorizeApiUser.ts › authorizeApiUser
 */
import type {
  AuthTokensData,
  ProfileReadData,
  ResultData,
  UsersEmailsData,
} from "../auth/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { makeToken } from "../../support/tokens";
import {
  AUTH_LOGIN,
  AUTH_PASSWORD_RESET,
  PROFILE_READ,
  USERS_EMAILS,
} from "../auth/documents";
import { bodyOf } from "./helpers";
import { expectFound, expectData } from "../../support/graphql-result";

/** The exact bodies the admin app reacts to (HTTP 200). */
const UNAUTHENTICATED_ERRORS = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];
const FORBIDDEN_ERRORS = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];

afterEach(() => vi.restoreAllMocks());

describe("context: Authorization header forms", () => {
  it.each([
    ["Bearer <token>", (t: string) => `Bearer ${t}`],
    ["Bearer: <token>", (t: string) => `Bearer: ${t}`],
    ["a raw token", (t: string) => t],
  ])("%s is accepted as the access token (U-A47)", async (_name, header) => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await api.gql(
      PROFILE_READ,
      { scope: "backend", id: editor.id },
      { headers: { authorization: header(token) } }
    );
    const resData = expectData<{ userProfileRead: { id: number } }>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfileRead.id).toBe(editor.id);
  });

  it("an invalid Bearer token plus a valid refresh cookie gets the refresh hint, not Access Denied (U-A48)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh", row: true })}`;
    const res = await api.gql<ProfileReadData>(
      PROFILE_READ,
      { scope: "backend", id: editor.id },
      { token: "not-a-token", cookie }
    );
    expect(res.errors).toEqual(UNAUTHENTICATED_ERRORS);
    expect(res.data).toBeNull();
  });

  it("an invalid Bearer token without a cookie gets the refresh hint before execution, as with a cookie (U-A48)", async () => {
    const api = await startTestApi();
    const res = await api.gql<ProfileReadData>(
      PROFILE_READ,
      { scope: "backend", id: getBaseline().users.editor.id },
      { token: "not-a-token" }
    );
    expect(res.errors).toEqual(UNAUTHENTICATED_ERRORS);
    expect(res.data).toBeNull();
  });
});

describe("formatError branch (b): the field authorization rejection", () => {
  it("an editor on users gets Access Denied / FORBIDDEN, exactly (U-A49)", async () => {
    const api = await startTestApi();
    const token = await makeToken({
      userId: getBaseline().users.editor.id,
      type: "access",
    });
    const res = await api.gql<UsersEmailsData>(USERS_EMAILS, {}, { token });
    expect(res.status).toBe(200);
    expect(res.errors).toEqual(FORBIDDEN_ERRORS);
    expect(res.data).toEqual({ users: null });
  });

  it("a caller with only a valid refresh cookie gets Authentication failed (maybe refresh) / UNAUTHENTICATED, exactly (U-A49)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh", row: true })}`;
    const res = await api.gql<UsersEmailsData>(USERS_EMAILS, {}, { cookie });
    expect(res.status).toBe(200);
    expect(res.errors).toEqual(UNAUTHENTICATED_ERRORS);
    expect(res.data).toEqual({ users: null });
  });
});

describe("formatError branch (a): Prisma errors", () => {
  it("a where filter with an invalid date is answered with Bad request and no Prisma text (U-A50)", async () => {
    const api = await startTestApi();
    const token = await makeToken({
      userId: getBaseline().users.administrator.id,
      type: "access",
    });
    const res = await api.gql(
      `query { users(where: { createdAt: "not a date" }) { totalCount } }`,
      {},
      { token }
    );
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe(
      "Bad request"
    );
    expect(JSON.stringify(res)).not.toMatch(/prisma/i);
    expect(res.data).toEqual({ users: null });
  });
});

describe("formatError branches (c), (d) and (e): errors that keep their message", () => {
  it("an ApiError keeps its message and gets the code of its status: 400 BAD_REQUEST, 401 UNAUTHORIZED, 403 FORBIDDEN (U-A51)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const reset = await api.gql<ResultData<"authPasswordReset">>(
      AUTH_PASSWORD_RESET,
      {
        password: "a-long-password-1",
        token: "garbage",
      }
    );
    expect(bodyOf(reset).errors).toEqual([
      {
        message: "[auth.authResetPassword] Password reset failed",
        code: "BAD_REQUEST",
      },
    ]);

    const verify = await api.gql(
      `mutation { authVerifyEmail(token: "garbage") { result } }`
    );
    expect(bodyOf(verify).errors).toEqual([
      { message: "Email verification failed", code: "UNAUTHORIZED" },
    ]);

    const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh" })}`; // signed, but no database row
    const refresh = await api.gql(
      `mutation { authRefresh(scope: "backend") { tokens { access { expires } } } }`,
      {},
      { cookie }
    );
    expect(bodyOf(refresh).errors).toEqual([
      {
        message: "[auth.authRefresh] Please authenticate (2)",
        code: "FORBIDDEN",
      },
    ]);
  });

  it("an ApiError of another status keeps its message (U-A51)", async () => {
    const api = await startTestApi();
    const token = await makeToken({
      userId: getBaseline().users.administrator.id,
      type: "access",
    });
    const res = await api.gql(
      `query { userRead(scope: "backend", id: 99999) { id } }`,
      {},
      { token }
    );
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe("Not found");
    expect(res.data).toBeNull();
  });

  it("an AuthenticationError of a resolver passes unchanged (U-A51)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const res = await api.gql<AuthTokensData>(AUTH_LOGIN, {
      scope: "backend",
      email: editor.email,
      password: "wrong-password",
    });
    expect(res.errors).toEqual([
      { message: "Login Failed", extensions: { code: "UNAUTHENTICATED" } },
    ]);
  });

  it("an unknown field is a validation error with its message and GRAPHQL_VALIDATION_FAILED, and HTTP 400 (U-A51)", async () => {
    const api = await startTestApi();
    const res = await api.gql(`query { noSuchField }`);
    expect(res.status).toBe(400);
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe(
      'Cannot query field "noSuchField" on type "Query".'
    );
    expect(expectFound(res.errors, "res.errors")[0].extensions?.code).toBe(
      "GRAPHQL_VALIDATION_FAILED"
    );
  });

  it("an invalid variable value is a user-input error that keeps its message and BAD_USER_INPUT (U-A51)", async () => {
    const api = await startTestApi();
    const res = await api.gql<AuthTokensData>(AUTH_LOGIN, {
      scope: "backend",
      email: "not-an-email",
      password: "x",
    });
    expect(res.status).toBe(400);
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].extensions?.code).toBe(
      "BAD_USER_INPUT"
    );
    expect(expectFound(res.errors, "res.errors")[0].message).toContain(
      "Value is not a valid email address: not-an-email"
    );
  });
});

describe("formatError branch (f): the fallback", () => {
  it("a query that does not parse is answered as '<name> <message>' and logged as untracked (U-A52)", async () => {
    const api = await startTestApi();
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const res = await api.gql(`query { users( `);
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe(
      "SyntaxError Syntax Error: Expected Name, found <EOF>."
    );
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0][0])).toContain(
      "Untracked GraphQL Error SyntaxError"
    );
    expect(JSON.stringify(res.errors)).not.toContain("stacktrace");
  });

  it("a selected refresh token is refused by the JWT scalar and answered through the fallback, without the token (U-A52)", async () => {
    const api = await startTestApi();
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const editor = getBaseline().users.editor;
    const res = await api.gql(
      `mutation { authLogin(scope: "backend", email: "${editor.email}", password: "${editor.password}") { tokens { refresh { token } } } }`
    );
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe(
      "GraphQLError Value is not a valid JWT: content is hidden ;-P"
    );
    expect(logged).toHaveBeenCalledTimes(1);
  });
});

describe("formatError without NODE_ENV development", () => {
  it("the ApiError of a refused reset carries no stack trace in the default environment (U-A53)", async () => {
    const api = await startTestApi();
    const res = await api.gql<ResultData<"authPasswordReset">>(
      AUTH_PASSWORD_RESET,
      {
        password: "a-long-password-1",
        token: "garbage",
      }
    );
    expect(res.errors?.[0].extensions?.code).toBe("BAD_REQUEST");
    expect(
      (
        expectFound(res.errors, "res.errors")[0].extensions as
          | { exception?: { stacktrace?: unknown } }
          | undefined
      )?.exception?.stacktrace
    ).toBeUndefined();
  });
});
