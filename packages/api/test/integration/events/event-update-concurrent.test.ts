/**
 * Two partial updates of one event at the same time: the search text (`fullText`) is built from
 * the stored row and the sent columns, so the words of both updates must end up in it.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { apiPrisma, holdCall } from "../../support/interleave";
import { eventUpdateMutationGQL, updatePayload } from "./documents";
import { formStateOf } from "./helpers";

describe("concurrent partial updates of one event", () => {
  it("keep the words of both in fullText", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ title: "Oper" });
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();
    const form = await formStateOf(ev.id);
    const withoutMetaDesc = (({ metaDesc: _m, ...rest }) => rest)(
      updatePayload({ ...form, description: { de: "Alphawort", en: "" } })
    );
    const withoutDescription = (({ description: _d, ...rest }) => rest)(
      updatePayload({ ...form, metaDesc: { de: "Betawort", en: "" } })
    );

    // The first update is held when it asks for the slug check, after it has read the row. The second
    // one runs up to its write and waits there; then the first one is let go and writes first.
    const first = holdCall(prisma.event, "findMany");
    // the write of an event update runs in a transaction: the call that opens it is the point before the write
    const secondWrite = holdCall(prisma, "$transaction");

    const a = api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: withoutMetaDesc },
      { as: editor }
    );
    await first.reached;
    const b = api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: withoutDescription },
      { as: editor }
    );
    await secondWrite.reached;

    first.release();
    const resA = await a;
    secondWrite.release();
    const resB = await b;

    expect([resA.errors, resB.errors]).toEqual([undefined, undefined]);
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.description_de).toBe("Alphawort");
    expect(row?.metaDesc_de).toBe("Betawort");
    expect(row?.fullText ?? "").toContain("Alphawort");
    expect(row?.fullText ?? "").toContain("Betawort");
  });
});
