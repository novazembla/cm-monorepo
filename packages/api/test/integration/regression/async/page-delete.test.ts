/**
 * `pageDelete` waits for the database delete before it answers. The delete is held with
 * the interleaving helper; the order in which the delete finishes and the answer arrives
 * is recorded, so the test does not depend on timing.
 */
import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { startTestApi } from "../../../support/api";
import { testDb } from "../../../support/db";
import { apiPrisma, holdCall, type Hold } from "../../../support/interleave";
import { contentPage } from "../../content/helpers";

const DELETE = "mutation ($id: Int!) { pageDelete(id: $id) { result } }";

describe("pageDelete", () => {
  it("answers only after the page row is gone", async () => {
    const api = await startTestApi();
    const page = await contentPage({ title: "Impressum" });
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();
    // the delete runs inside a transaction (it marks the page's hero image DELETED first), so
    // the hold sits on the `page.delete` of the transaction's client
    let reachedDelete!: (hold: Hold) => void;
    const reachedHold = new Promise<Hold>((ok) => (reachedDelete = ok));
    const transaction = prisma.$transaction.bind(prisma) as (
      ...a: unknown[]
    ) => Promise<unknown>;
    const spy = vi.spyOn(prisma, "$transaction").mockImplementation(((
      body: unknown,
      ...rest: unknown[]
    ) =>
      typeof body !== "function"
        ? transaction(body, ...rest)
        : transaction(
            (tx: Prisma.TransactionClient) => {
              const h = holdCall(tx.page, "delete");
              reachedDelete(h);
              return body(tx);
            },
            ...rest
          )) as unknown as typeof prisma.$transaction);
    const order: string[] = [];

    const answer = api
      .gql<{ pageDelete: { result: boolean } }>(
        DELETE,
        { id: page.id },
        { as: editor }
      )
      .then((r) => {
        order.push("answered");
        return r;
      });
    const hold = await reachedHold;
    spy.mockRestore();
    const [args] = await hold.reached;
    expect(args).toMatchObject({ where: { id: page.id } });
    expect(
      await testDb().page.findUnique({ where: { id: page.id } })
    ).not.toBeNull();
    const deleted = hold.settled.then(() => order.push("deleted"));
    hold.release();
    const res = await answer;
    await deleted;

    expect(res.errors).toBeUndefined();
    expect(res.data?.pageDelete).toEqual({ result: true });
    expect(order).toEqual(["deleted", "answered"]);
    expect(
      await testDb().page.findUnique({ where: { id: page.id } })
    ).toBeNull();
  });
});
