/**
 * Users round smoke: does `vi.stubEnv("NODE_ENV", "development")` before `startTestApi()` reach `formatError`?
 * An `ApiError` (a refused password reset) carries `extensions.exception.stacktrace` only in development.
 * The server's `debug` option is fixed when the server is built (here: development, because the stub is set first),
 * while `formatError` reads `process.env.NODE_ENV` on every call – so the stack trace can be switched per call.
 * The reverse order (server built in the default test env, stub set afterwards) is `users-node-env-default.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTestApi } from "../../support/api";
import { AUTH_PASSWORD_RESET } from "../auth/documents";

const refusedReset = async () => {
  const api = await startTestApi();
  const res = await api.gql(AUTH_PASSWORD_RESET, {
    password: "a-long-password-1",
    token: "garbage",
  });
  return res.errors?.[0] as {
    message: string;
    extensions?: { code?: string; exception?: { stacktrace?: string[] } };
  };
};

afterEach(() => vi.unstubAllEnvs());

describe("NODE_ENV smoke (server built in development)", () => {
  it("with the stub set before startTestApi, the ApiError of a refused reset carries a stack trace", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const err = await refusedReset();
    expect(err.extensions?.code).toBe("BAD_REQUEST");
    expect(err.message).toContain("Password reset failed");
    expect(Array.isArray(err.extensions?.exception?.stacktrace)).toBe(true);
    expect(err.extensions?.exception?.stacktrace?.length).toBeGreaterThan(0);
  });

  it("formatError reads NODE_ENV per call: with another value stubbed afterwards the stack trace is gone, and it returns with development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await refusedReset(); // builds the server in development
    vi.stubEnv("NODE_ENV", "production");
    const off = await refusedReset();
    expect(off.extensions?.code).toBe("BAD_REQUEST");
    expect(off.extensions?.exception?.stacktrace).toBeUndefined();
    vi.stubEnv("NODE_ENV", "development");
    const on = await refusedReset();
    expect(on.extensions?.exception?.stacktrace?.length).toBeGreaterThan(0);
  });
});
