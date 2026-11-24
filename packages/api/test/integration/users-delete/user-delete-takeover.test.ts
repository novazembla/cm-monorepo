/**
 * Deleting the user flagged `ownsContentOnDelete` (the content-takeover user): that user's content
 * must survive with an existing owner, whether the fix hands it to the deleting administrator or
 * refuses the delete.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";

const USER_DELETE =
  'mutation ($id: Int!) { userDelete(id: $id, scope: "backend") { result } }';

/** The row's owner id if the row still exists and its owner is an existing user, else null. */
async function existingOwner(
  row: { ownerId: number } | null
): Promise<number | null> {
  if (!row) return null;
  const owner = await testDb().user.findUnique({ where: { id: row.ownerId } });
  return owner ? owner.id : null;
}

describe("userDelete of the content-takeover user", () => {
  it("deleting the user flagged ownsContentOnDelete keeps that user's location, event and page, each with an existing owner", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const takeover = await f.user({
      role: "contributor",
      ownsContentOnDelete: true,
    });
    const location = await f.location({ ownerId: takeover.id });
    const event = await f.event({ ownerId: takeover.id });
    const page = await f.page({ ownerId: takeover.id });
    const admin = await api.loginAs("administrator");

    const before = {
      location: (
        await testDb().location.findUnique({ where: { id: location.id } })
      )?.ownerId,
      event: (await testDb().event.findUnique({ where: { id: event.id } }))
        ?.ownerId,
      page: (await testDb().page.findUnique({ where: { id: page.id } }))
        ?.ownerId,
    };
    expect(before).toEqual({
      location: takeover.id,
      event: takeover.id,
      page: takeover.id,
    });

    await api.gql(USER_DELETE, { id: takeover.id }, { as: admin }).then(
      () => "resolved",
      () => "rejected"
    );

    const after = {
      location: await existingOwner(
        await testDb().location.findUnique({ where: { id: location.id } })
      ),
      event: await existingOwner(
        await testDb().event.findUnique({ where: { id: event.id } })
      ),
      page: await existingOwner(
        await testDb().page.findUnique({ where: { id: page.id } })
      ),
    };
    expect(after).toEqual({
      location: expect.any(Number),
      event: expect.any(Number),
      page: expect.any(Number),
    });
  });

  it("deleting the flagged user hands the content to the deleting administrator", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const takeover = await f.user({
      role: "contributor",
      ownsContentOnDelete: true,
    });
    const location = await f.location({ ownerId: takeover.id });
    const admin = await api.loginAs("administrator");

    const res = await api.gql(USER_DELETE, { id: takeover.id }, { as: admin });

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().location.findUnique({ where: { id: location.id } }))
        ?.ownerId
    ).toBe(admin.user.id);
    expect(
      await testDb().user.findUnique({ where: { id: takeover.id } })
    ).toBeNull();
  });

  it("deleting another user still hands the content to the flagged user", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const takeover = await f.user({
      role: "contributor",
      ownsContentOnDelete: true,
    });
    const leaving = await f.user({ role: "contributor" });
    const location = await f.location({ ownerId: leaving.id });
    const admin = await api.loginAs("administrator");

    const res = await api.gql(USER_DELETE, { id: leaving.id }, { as: admin });

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().location.findUnique({ where: { id: location.id } }))
        ?.ownerId
    ).toBe(takeover.id);
  });
});
