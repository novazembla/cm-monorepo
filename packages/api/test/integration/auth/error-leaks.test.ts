/**
 * What a client never sees: the text of an internal failure. The probes make a database call
 * fail with a recognisable message that does not mention Prisma, once inside a resolver and
 * once inside an authorize callback.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories } from "../../support/db";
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
    const editorId = getBaseline().users.editor.id;
    const event = await getFactories().event({ ownerId: editorId });
    const contributor = await api.loginAs("contributor");
    failCall(
      await apiModule<typeof import("../../../src/dao/event")>("dao/event"),
      "daoEventQueryCount",
      { error: new Error(INTERNAL) }
    );

    const res = await api.gql(
      `mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id } }`,
      {
        id: event.id,
        data: {
          title: { de: "x" },
          slug: { de: "x" },
          status: 1,
          address: "a",
          isFree: true,
          organiser: "o",
          ticketFee: "0",
          owner: { connect: { id: editorId } },
        },
      },
      { as: contributor }
    );

    expect(res.errors).toHaveLength(1);
    expect(JSON.stringify(res.errors)).not.toContain("internal-detail-xyz");
    expect(res.errors?.[0]?.extensions?.code).not.toBe("UNAUTHENTICATED");
  });
});
