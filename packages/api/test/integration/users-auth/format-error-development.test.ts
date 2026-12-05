/**
 * `formatError` and the server when `NODE_ENV` is `development`: the stack trace appears in `extensions.exception`
 * for an `ApiError`, and the other branches keep the same client-visible answers (their extra debug logging runs).
 *
 * Own file: the server's development switch is fixed when the server is built, so the stub is set at the top, before the
 * file's first `startTestApi()`. The error answer itself also reads `NODE_ENV` on every call.
 *
 * Targets (file › function):
 * - packages/api/src/yoga/maskError.ts › maskError and packages/api/src/errors/index.ts › formatClientError, the `NODE_ENV === "development"` branches
 */
import type { ResultData, UsersEmailsData } from "../auth/types";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { makeToken } from "../../support/tokens";
import { AUTH_PASSWORD_RESET, USERS_EMAILS } from "../auth/documents";
import { expectFound } from "../../support/graphql-result";

vi.stubEnv("NODE_ENV", "development");

afterEach(() => vi.restoreAllMocks());
afterAll(() => vi.unstubAllEnvs());

const refusedReset = async () => {
  const api = await startTestApi();
  const res = await api.gql<ResultData<"authPasswordReset">>(
    AUTH_PASSWORD_RESET,
    {
      password: "a-long-password-1",
      token: "garbage",
    }
  );
  return expectFound(res.errors, "res.errors")[0] as {
    message: string;
    extensions?: { code?: string; exception?: { stacktrace?: string[] } };
  };
};

describe("NODE_ENV development", () => {
  it("the ApiError of a refused reset carries a stack trace (U-A53)", async () => {
    const err = await refusedReset();
    expect(err.extensions?.code).toBe("BAD_REQUEST");
    expect(Array.isArray(err.extensions?.exception?.stacktrace)).toBe(true);
    expect(err.extensions?.exception?.stacktrace?.length).toBeGreaterThan(0);
  });

  it("formatError reads NODE_ENV per call: with another value stubbed afterwards the stack trace is gone, and it returns with development (U-A53)", async () => {
    await refusedReset();
    vi.stubEnv("NODE_ENV", "production");
    expect(
      (await refusedReset()).extensions?.exception?.stacktrace
    ).toBeUndefined();
    vi.stubEnv("NODE_ENV", "development");
    expect(
      ((await refusedReset()).extensions?.exception?.stacktrace ?? []).length
    ).toBeGreaterThan(0);
  });

  it("an authorization rejection, a validation error and the fallback give the same answers as in the default environment (U-A53)", async () => {
    const api = await startTestApi();
    const token = await makeToken({
      userId: getBaseline().users.editor.id,
      type: "access",
    });
    const denied = await api.gql<UsersEmailsData>(USERS_EMAILS, {}, { token });
    expect(denied.errors).toEqual([
      { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
    ]);

    const invalid = await api.gql(`query { noSuchField }`);
    expect(invalid.errors?.[0].message).toBe(
      'Cannot query field "noSuchField" on type "Query".'
    );
    expect(invalid.errors?.[0].extensions?.code).toBe(
      "GRAPHQL_VALIDATION_FAILED"
    );

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = await api.gql(`query { users( `);
    expect(broken.errors?.[0].message).toBe(
      "SyntaxError Syntax Error: Expected Name, found <EOF>."
    );

    const login = await api.gql(
      `mutation { authLogin(scope: "backend", email: "editor@test.local", password: "wrong") { tokens { access { token } } } }`
    );
    expect(login.errors).toEqual([
      { message: "Login Failed", extensions: { code: "UNAUTHENTICATED" } },
    ]);
  });
});
