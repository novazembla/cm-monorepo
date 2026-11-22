/**
 * Introspection is off in production: the schema query is a validation error (400, no data), `__typename` still works.
 * Own file: the NODE_ENV stub must be set before the test API is built.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTestApi } from "../../support/api";

afterEach(() => vi.unstubAllEnvs());

describe("introspection in production", () => {
  it("is refused as a validation error", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const api = await startTestApi();
    const res = await api.gql("{ __schema { queryType { name } } }");
    expect(res.status).toBe(400);
    expect(res.errors?.[0]?.extensions?.code).toBe("GRAPHQL_VALIDATION_FAILED");
    expect(res.data).toBeUndefined();
  });

  it("does not stop __typename", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const api = await startTestApi();
    const res = await api.gql("{ __typename }");
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ __typename: "Query" });
  });
});
