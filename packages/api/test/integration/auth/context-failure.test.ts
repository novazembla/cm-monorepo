/**
 * A failure while the request context is built (here: the authentication step cannot reach the database) is answered
 * with HTTP 500 and one error, no data (the message is the generic fallback of the error module).
 *
 * Targets (file › function):
 * - packages/api/src/schema/context.ts › context
 * - packages/api/src/server.ts › createGraphQLServer (error masking, HTTP status)
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { apiModule, failCall } from "../../support/interleave";

describe("a failure while building the request context", () => {
  it("is answered with HTTP 500 and one error without data", async () => {
    const api = await startTestApi();
    const failure = failCall(
      await apiModule("auth/authenticateRequest"),
      "authenticateRequest",
      {
        error: new Error("connect ECONNREFUSED db.internal:5432"),
      }
    );

    const res = await api.gql("query { events { totalCount } }");

    expect(failure.calls).toBe(1);
    expect(res.status).toBe(500);
    expect(res.data ?? null).toBeNull();
    expect(res.errors).toHaveLength(1);
  });

  it("[BUG] KB-12902 does not show the text of the failure to the client", async () => {
    const api = await startTestApi();
    failCall(
      await apiModule("auth/authenticateRequest"),
      "authenticateRequest",
      {
        error: new Error("connect ECONNREFUSED db.internal:5432"),
      }
    );

    const res = await api.gql("query { events { totalCount } }");

    expect(res.errors).toHaveLength(1);
    expect(JSON.stringify(res.errors)).not.toContain("db.internal");
  });
});
