/**
 * Users round smoke, the other order of `users-node-env.test.ts`: the server is built in the default test env
 * (`debug` off), and `NODE_ENV=development` is stubbed only afterwards. Records what `formatError` does then.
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

describe("NODE_ENV smoke (server built in the default test env)", () => {
  it("without the stub, the ApiError of a refused reset carries no stack trace", async () => {
    const err = await refusedReset();
    expect(err.extensions?.code).toBe("BAD_REQUEST");
    expect(err.extensions?.exception?.stacktrace).toBeUndefined();
  });

  it("stubbing development after the server was built does not bring the stack trace back (debug was fixed at build time)", async () => {
    await refusedReset();
    vi.stubEnv("NODE_ENV", "development");
    const err = await refusedReset();
    expect(err.extensions?.exception?.stacktrace).toBeUndefined();
  });
});
