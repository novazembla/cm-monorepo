/**
 * Targets:
 * - packages/api/src/schema/user.ts › Query (`users`, `adminUsers`)
 * - packages/api/src/dao/user.ts › daoUserQuery, daoUserQueryCount
 *
 * The administrator list `users` (paging, order, full-text search, output filter) and the
 * public-ish list `adminUsers` (who may call it, which fields, order, the page limit).
 *
 * Own file: the users used for the search are created through `userCreate`, which sends a
 * verification mail, so the first startTestApi of the file passes the Mailpit config.
 */
import { expectData } from "../../support/graphql-result";
import type { OneData, UsersData } from "./types";
import { beforeAll, describe, expect, it } from "vitest";
import { defineSystemAbility } from "@culturemap/core";
import { startTestApi, type Session } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { apiModule, apiPrisma } from "../../support/interleave";
import { startMailCapture } from "../../support/mail";
import {
  ADMIN_USERS,
  USERS_LIST,
  USER_CREATE,
  createInput,
  isDenied,
  isRefused,
} from "./documents";

beforeAll(async () => {
  const mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

const createViaApi = async (admin: Session, o: Record<string, unknown>) => {
  const api = await startTestApi();
  const res = await api.gql(
    USER_CREATE,
    { scope: "backend", data: createInput(o) },
    { as: admin }
  );
  const resData =
    expectData<OneData<"userCreate", { id: number; email: string }>>(res);
  expect(res.errors).toBeUndefined();
  return resData.userCreate as { id: number; email: string };
};

describe("users (administrator list)", () => {
  it("editor, contributor and user are refused; the administrator gets the rows (U-B2)", async () => {
    const api = await startTestApi();
    for (const role of ["editor", "contributor", "user"] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(USERS_LIST, {}, { as: s });
      expect(isDenied(res, "users")).toBe(true);
    }
    const admin = await api.loginAs("administrator");
    const res = await api.gql(USERS_LIST, {}, { as: admin });
    const resData = expectData<UsersData>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.users.totalCount).toBe(4);
    expect(
      resData.users.users.map((u: { email: string }) => u.email).sort()
    ).toEqual([
      "administrator@test.local",
      "contributor@test.local",
      "editor@test.local",
      "user@test.local",
    ]);
  });

  it("an anonymous caller is refused (U-B2)", async () => {
    const api = await startTestApi();
    const res = await api.gql(USERS_LIST, {});
    expect(isRefused(res, "users")).toBe(true);
  });

  it("totalCount, paging and orderBy follow the arguments (U-B3)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const f = getFactories();
    for (const [firstName, lastName] of [
      ["Cora", "Zimt"],
      ["Bert", "Yacht"],
      ["Anke", "Xenon"],
    ]) {
      await f.user({ role: "user", firstName, lastName });
    }
    const all = await api.gql(
      USERS_LIST,
      { orderBy: [{ id: "asc" }] },
      { as: admin }
    );
    const allData = expectData<UsersData>(all);
    expect(allData.users.totalCount).toBe(7);
    const ids = allData.users.users.map((u: { id: number }) => u.id);
    expect(ids).toEqual([...ids].sort((a: number, b: number) => a - b));

    const page1 = await api.gql(
      USERS_LIST,
      { pageIndex: 0, pageSize: 3, orderBy: [{ id: "asc" }] },
      { as: admin }
    );
    const page1Data = expectData<UsersData>(page1);
    const page2 = await api.gql(
      USERS_LIST,
      { pageIndex: 1, pageSize: 3, orderBy: [{ id: "asc" }] },
      { as: admin }
    );
    const page2Data = expectData<UsersData>(page2);
    const page3 = await api.gql(
      USERS_LIST,
      { pageIndex: 2, pageSize: 3, orderBy: [{ id: "asc" }] },
      { as: admin }
    );
    const page3Data = expectData<UsersData>(page3);
    expect(page1Data.users.totalCount).toBe(7);
    expect(page1Data.users.users.map((u: { id: number }) => u.id)).toEqual(
      ids.slice(0, 3)
    );
    expect(page2Data.users.users.map((u: { id: number }) => u.id)).toEqual(
      ids.slice(3, 6)
    );
    expect(page3Data.users.users.map((u: { id: number }) => u.id)).toEqual(
      ids.slice(6)
    );

    const byName = await api.gql(
      USERS_LIST,
      {
        orderBy: [{ firstName: "desc" }],
        where: { role: "user", id: { gt: 4 } },
      },
      { as: admin }
    );
    const byNameData = expectData<UsersData>(byName);
    expect(
      byNameData.users.users.map((u: { firstName: string }) => u.firstName)
    ).toEqual(["Cora", "Bert", "Anke"]);
    expect(byNameData.users.totalCount).toBe(3);
  });

  it("a page beyond the end is empty but keeps the total (U-B3)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USERS_LIST,
      { pageIndex: 5, pageSize: 10 },
      { as: admin }
    );
    const resData = expectData<UsersData>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.users).toEqual({ totalCount: 4, users: [] });
  });

  it("where.fullText finds a user created through userCreate by first name, last name and e-mail (U-B3)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const a = await createViaApi(admin, {
      firstName: "Hildegard",
      lastName: "Quandt",
      email: "hilde.quandt@example.test",
    });
    const b = await createViaApi(admin, {
      firstName: "Ottokar",
      lastName: "Brandt",
      email: "otto.brandt@example.test",
    });
    const search = async (word: string) =>
      expectData<UsersData>(
        await api.gql(
          USERS_LIST,
          { where: { fullText: { contains: word, mode: "insensitive" } } },
          { as: admin }
        )
      ).users.users.map((u: { id: number }) => u.id);
    expect(await search("hildegard")).toEqual([a.id]);
    expect(await search("QUANDT")).toEqual([a.id]);
    expect(await search("otto.brandt@")).toEqual([b.id]);
    expect((await search("brandt")).sort()).toEqual([b.id]);
    expect(await search("nobody-has-this-name")).toEqual([]);
  });

  it("the rows carry neither the password hash nor the search text (U-B4)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(USERS_LIST, {}, { as: admin });
    const raw = JSON.stringify(res.data);
    expect(raw).not.toContain("password");
    expect(raw).not.toContain("fullText");
    expect(raw).not.toContain("$2");

    const userDao =
      await apiModule<typeof import("../../../src/dao/user")>("dao/user");
    const rows = await userDao.daoUser.query(defineSystemAbility(), {
      orderBy: [{ id: "asc" }],
    });
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(Object.keys(row)).not.toContain("password");
      expect(Object.keys(row)).not.toContain("fullText");
      expect(row).toMatchObject({
        email: expect.any(String),
        role: expect.any(String),
      });
    }
    // the stored rows do have both, so the filter is what removes them
    const stored = await testDb().user.findUnique({
      where: { id: getBaseline().users.editor.id },
    });
    expect(stored?.password).toMatch(/^\$2/);
    expect(stored?.fullText).toContain("editor@test.local");
  });

  it("an administrator's filter on the stored token text gives the same answer for a matching and a non-matching prefix (U-B8)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const editor = getBaseline().users.editor;
    const stored = await getFactories().token({
      userId: editor.id,
      type: "refresh",
      token: "oracle-secret-0123456789abcdef",
    });
    const count = async (prefix: string) => {
      const res = await api.gql(
        USERS_LIST,
        { where: { tokens: { some: { token: { startsWith: prefix } } } } },
        { as: admin }
      );
      return res.errors?.length
        ? "rejected"
        : expectData<UsersData>(res).users.totalCount;
    };
    const matching = await count(stored.token.slice(0, 14));
    const other = await count("zzzzzzzzzzzzzz");
    expect(matching).toEqual(other);
  });

  it("an administrator's filter on the stored password hash gives the same answer for a matching and a non-matching prefix (U-B8)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const count = async (prefix: string) => {
      const res = await api.gql(
        USERS_LIST,
        { where: { password: { startsWith: prefix } } },
        { as: admin }
      );
      return res.errors?.length
        ? "rejected"
        : expectData<UsersData>(res).users.totalCount;
    };
    const matching = await count("$2");
    const other = await count("$zz");
    expect(matching).toEqual(other);
  });
});

describe("adminUsers (list of staff names)", () => {
  it("an anonymous caller is refused (U-B5)", async () => {
    const api = await startTestApi();
    const res = await api.gql(ADMIN_USERS, { roles: ["editor"] });
    expect(isRefused(res, "adminUsers")).toBe(true);
  });

  it("an editor gets only id and names, ordered by first then last name; banned users are listed (U-B5)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const zora = await f.user({
      role: "editor",
      firstName: "Zora",
      lastName: "Alpha",
    });
    const annaZ = await f.user({
      role: "contributor",
      firstName: "Anna",
      lastName: "Zeta",
    });
    const annaB = await f.user({
      role: "editor",
      firstName: "Anna",
      lastName: "Beta",
      userBanned: true,
    });
    const plain = await f.user({
      role: "user",
      firstName: "Anna",
      lastName: "Aaa",
    });
    const wanted = [annaB.id, annaZ.id, zora.id];

    for (const role of ["editor"] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        ADMIN_USERS,
        { roles: ["editor", "contributor"] },
        { as: s }
      );
      const resData = expectData<{
        adminUsers: { id: number; firstName: string; lastName: string }[];
      }>(res);
      expect(res.errors).toBeUndefined();
      const rows = resData.adminUsers;
      for (const row of rows)
        expect(Object.keys(row).sort()).toEqual([
          "firstName",
          "id",
          "lastName",
        ]);
      expect(rows.map((r) => r.id).filter((id) => wanted.includes(id))).toEqual(
        wanted
      );
      expect(rows.map((r) => r.id)).not.toContain(plain.id);
      const names = rows.map((r) => `${r.firstName} ${r.lastName}`);
      expect(names).toEqual(
        [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      );
    }
  });

  it("a contributor gets only their own row (id and names), whatever roles are asked for (U-B5)", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "contributor",
      firstName: "Other",
      lastName: "Contributor",
    });
    const s = await api.loginAs("contributor");
    const res = await api.gql(
      ADMIN_USERS,
      { roles: ["administrator", "editor", "contributor"] },
      { as: s }
    );
    const resData = expectData<{ adminUsers: unknown[] }>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.adminUsers).toEqual([
      {
        id: s.user.id,
        firstName: expect.any(String),
        lastName: expect.any(String),
      },
    ]);
  });

  it("a user with the plain role user is refused (U-B6)", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("user");
    const res = await api.gql(
      ADMIN_USERS,
      { roles: ["administrator", "editor", "contributor"] },
      { as: s }
    );
    expect(isRefused(res, "adminUsers")).toBe(true);
  });

  it("with 501 staff users the list holds all of them plus the baseline users (U-B7)", async () => {
    const api = await startTestApi();
    const prisma = await apiPrisma();
    const rows = Array.from({ length: 501 }, (_, i) => ({
      email: `bulk${i}@example.test`,
      password: "not-a-real-hash",
      firstName: `Bulk${String(i).padStart(3, "0")}`,
      lastName: "Staff",
      role: "editor",
      emailVerified: true,
      acceptedTerms: true,
      fullText: ` Bulk${i} Staff bulk${i}@example.test`,
    }));
    await prisma.user.createMany({ data: rows });
    const s = await api.loginAs("editor");
    const res = await api.gql(
      ADMIN_USERS,
      { roles: ["administrator", "editor", "contributor"] },
      { as: s }
    );
    const resData = expectData<{ adminUsers: unknown[] }>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.adminUsers).toHaveLength(501 + 3);
  });
});
