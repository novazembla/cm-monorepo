/**
 * User delete (content handed to another owner) and user updates (search text).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { apiModule, failCall } from "../../support/interleave";
import { contentPage, contentTour } from "./helpers";

const USER_DELETE =
  'mutation ($id: Int!) { userDelete(id: $id, scope: "backend") { result } }';
const USERS_SEARCH = /* GraphQL */ `
  query users($where: JSON) {
    users(where: $where) { totalCount users { id } }
  }
`;

async function victimWithContent() {
  const f = getFactories();
  const victim = await f.user({ role: "contributor" });
  const location = await f.location({ ownerId: victim.id });
  const event = await f.event({ ownerId: victim.id });
  const tour = await contentTour({ ownerId: victim.id });
  const page = await contentPage({ ownerId: victim.id });
  return { victim, location, event, tour, page };
}

describe("userDelete: content handed over to another owner", () => {
  it("an administrator deletes a user; their content moves to the administrator", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const { victim, location, event, tour, page } = await victimWithContent();

    const res = await api.gql(USER_DELETE, { id: victim.id }, { as: admin });
    expect(res.errors).toBeUndefined();
    const adminId = getBaseline().users.administrator.id;
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).toBeNull();
    expect(
      (await testDb().location.findUnique({ where: { id: location.id } }))
        ?.ownerId
    ).toBe(adminId);
    expect(
      (await testDb().event.findUnique({ where: { id: event.id } }))?.ownerId
    ).toBe(adminId);
    expect(
      (await testDb().tour.findUnique({ where: { id: tour.id } }))?.ownerId
    ).toBe(adminId);
    expect(
      (await testDb().page.findUnique({ where: { id: page.id } }))?.ownerId
    ).toBe(adminId);
  });

  it("a failing owner change during userDelete changes nothing (all owners or none)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const { victim, location, event, tour, page } = await victimWithContent();
    const pageDao =
      await apiModule<typeof import("../../../src/dao/page")>("dao/page");
    const fail = failCall(pageDao, "daoPageChangeOwner", {
      call: 1,
      error: new Error("owner change failed"),
    });

    const res = await api.gql(USER_DELETE, { id: victim.id }, { as: admin });
    expect(fail.calls).toBe(1);
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).not.toBeNull();
    const owners = {
      location: (
        await testDb().location.findUnique({ where: { id: location.id } })
      )?.ownerId,
      event: (await testDb().event.findUnique({ where: { id: event.id } }))
        ?.ownerId,
      tour: (await testDb().tour.findUnique({ where: { id: tour.id } }))
        ?.ownerId,
      page: (await testDb().page.findUnique({ where: { id: page.id } }))
        ?.ownerId,
    };
    expect(owners).toEqual({
      location: victim.id,
      event: victim.id,
      tour: victim.id,
      page: victim.id,
    });
  });
});

describe("user updates and the admin search", () => {
  it("a user who changes their password is still found in the admin search by email and name", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({
      role: "contributor",
      firstName: "Hildegard",
      lastName: "Suchbar",
    });
    const session = await api.login(u.email, u.password);
    const admin = await api.loginAs("administrator");
    const search = async (word: string) =>
      (
        await api.gql<{ users?: { users?: { id: number }[] } | null }>(
          USERS_SEARCH,
          { where: { fullText: { contains: word, mode: "insensitive" } } },
          { as: admin }
        )
      ).data?.users?.users?.map((x: { id: number }) => x.id);
    expect(await search("Suchbar")).toEqual([u.id]);

    const res = await api.gql(
      'mutation ($id: Int!, $pw: String!) { userProfilePasswordUpdate(scope: "backend", id: $id, password: $pw) { id } }',
      { id: u.id, pw: "a-new-password-123" },
      { as: session }
    );
    expect(res.errors).toBeUndefined();
    expect({
      byName: await search("Suchbar"),
      byEmail: await search(u.email),
    }).toEqual({ byName: [u.id], byEmail: [u.id] });
  });
});
