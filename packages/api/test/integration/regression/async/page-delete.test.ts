/**
 * `pageDelete` waits for the database delete before it answers. The delete is held with
 * the interleaving helper; the order in which the delete finishes and the answer arrives
 * is recorded, so the test does not depend on timing.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { testDb } from "../../../support/db";
import { apiPrisma, holdCall } from "../../../support/interleave";
import { contentPage } from "../../content/helpers";

const DELETE = "mutation ($id: Int!) { pageDelete(id: $id) { result } }";

describe("pageDelete", () => {
  it("answers only after the page row is gone", async () => {
    const api = await startTestApi();
    const page = await contentPage({ title: "Impressum" });
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();
    const hold = holdCall(prisma.page, "delete");
    const order: string[] = [];

    const answer = api
      .gql(DELETE, { id: page.id }, { as: editor })
      .then((r) => {
        order.push("answered");
        return r;
      });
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
