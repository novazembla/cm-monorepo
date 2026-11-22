/**
 * What a client never sees: the text of an internal failure. The probes make a database call
 * fail with a recognisable message that does not mention Prisma, once inside a resolver and
 * once inside an authorize callback.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { apiModule, failCall } from "../../support/interleave";

const INTERNAL = "internal-detail-xyz: connection to db-host-17 lost";

describe("internal failures", () => {
  it("[BUG] KB-12902 a failing resolver answers a generic message, not the text of the internal error", async () => {
    const api = await startTestApi();
    failCall(
      await apiModule<typeof import("../../../src/dao/term")>("dao/term"),
      "daoTermQuery",
      { error: new Error(INTERNAL) }
    );

    const res = await api.gql("query { term(id: 1) { id } }");

    expect(res.errors).toHaveLength(1);
    expect(JSON.stringify(res.errors)).not.toContain("internal-detail-xyz");
  });

  it("[BUG] KB-12903 a failing authorize callback answers a generic internal error, not UNAUTHENTICATED with the text of the failure", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    failCall(
      await apiModule<typeof import("../../../src/dao/dataImport")>("dao/dataImport"),
      "daoDataImportQueryCount",
      { error: new Error(INTERNAL) }
    );

    // a contributor has no right to read every location import: the callback counts their own
    const res = await api.gql(
      `query ($id: Int!) { dataImportRead(id: $id, type: "location") { id } }`,
      { id: 1 },
      { as: contributor }
    );

    expect(res.errors).toHaveLength(1);
    expect(JSON.stringify(res.errors)).not.toContain("internal-detail-xyz");
    expect(res.errors?.[0]?.extensions?.code).not.toBe("UNAUTHENTICATED");
  });
});
