/**
 * What a client never sees: the text of an internal failure. The probes make a database call
 * fail with a recognisable message that does not mention Prisma: inside a resolver, while the
 * request context is built and inside an authorize callback.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { apiModule, failCall } from "../../support/interleave";

const INTERNAL = "internal-detail-xyz: connection to db-host-17 lost";

describe("internal failures", () => {
  /** each row makes one internal call fail with INTERNAL, at the place the client's answer is built from */
  it.each([
    [
      "a failing resolver",
      async (api: Awaited<ReturnType<typeof startTestApi>>) => {
        failCall(
          (await apiModule<typeof import("../../../src/dao/term")>("dao/term"))
            .daoTerm,
          "getFirst",
          { error: new Error(INTERNAL) }
        );
        return api.gql("query { term(id: 1) { id } }");
      },
    ],
    [
      "a failure while the request context is built",
      async (api: Awaited<ReturnType<typeof startTestApi>>) => {
        failCall(
          await apiModule<
            typeof import("../../../src/auth/authenticateRequest")
          >("auth/authenticateRequest"),
          "authenticateRequest",
          { error: new Error(INTERNAL) }
        );
        return api.gql("query { events { totalCount } }");
      },
    ],
    [
      "a failing authorize callback",
      async (api: Awaited<ReturnType<typeof startTestApi>>) => {
        const contributor = await api.loginAs("contributor");
        failCall(
          await apiModule<typeof import("../../../src/dao/user")>("dao/user"),
          "daoUserQueryFirst",
          { error: new Error(INTERNAL) }
        );
        // the callback looks up the user of the profile image before it decides
        return api.gql(
          `mutation ($id: Int!) { userProfileImageDelete(scope: "backend", id: $id) { result } }`,
          { id: 1 },
          { as: contributor }
        );
      },
    ],
  ])(
    "%s answers a generic internal error, not the text of the failure and not UNAUTHENTICATED",
    async (_name, trigger) => {
      const api = await startTestApi();

      const res = await trigger(api);

      expect(res.errors).toHaveLength(1);
      expect(JSON.stringify(res.errors)).not.toContain("internal-detail-xyz");
      expect(res.errors?.[0]?.extensions?.code).toBe("INTERNAL_SERVER_ERROR");
    }
  );
});
