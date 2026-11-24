/**
 * Round-two WP0 smoke for the interleaving helper on the real call sites WP1, WP3 and WP4
 * will use: login token delete, user-delete owner changes, import delete file delete (the housekeeping one is in interleave-housekeeping.test.ts). Each test only
 * shows that the hold/release or the n-th rejection takes effect at that call site.
 * They assert nothing about the bugs themselves.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus, FileStatus } from "../../support/factories";
import { startTestApi } from "../../support/api";
import {
  apiModule,
  apiPrisma,
  failCall,
  holdCall,
} from "../../support/interleave";

describe("R2 WP0 smoke: interleaving on real call sites", () => {
  it("KB-1 call site: the token delete inside login (serviceAuth -> dao/token) can be held and released", async () => {
    const api = await startTestApi();
    const tokenDao =
      await apiModule<typeof import("../../../src/dao/token")>("dao/token");
    const hold = holdCall(tokenDao, "daoTokenDeleteMany");
    let loggedIn = false;
    const login = api.loginAs("editor").then((s) => {
      loggedIn = true;
      return s;
    });
    const [where] = await hold.reached;
    expect(where).toMatchObject({ userId: getBaseline().users.editor.id });
    // the login awaits the delete: while it is held, the login has not answered
    expect(loggedIn).toBe(false);
    hold.release();
    await login;
    expect(loggedIn).toBe(true);
    await hold.settled;
    expect(hold.calls).toBe(1);
  });

  it("the same delete can also be held on the Prisma client delegate (direct prisma.x.y call sites)", async () => {
    const api = await startTestApi();
    const prisma = await apiPrisma();
    expect(prisma.token).toBe(prisma.token); // stable delegate object -> a spy sticks
    const hold = holdCall(prisma.token, "deleteMany");
    const login = api.loginAs("editor");
    await hold.reached;
    hold.release();
    await Promise.all([login, hold.settled]);
    expect(hold.calls).toBeGreaterThanOrEqual(1);
  });

  it("D11 call site: the 5th owner change of userDelete (daoPageChangeOwner via the dao barrel) can be made to reject", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const victim = await getFactories().user({ role: "contributor" });
    const pageDao =
      await apiModule<typeof import("../../../src/dao/page")>("dao/page");
    const tokenDao =
      await apiModule<typeof import("../../../src/dao/token")>("dao/token");
    const fail = failCall(pageDao, "daoPageChangeOwner", {
      call: 1,
      error: new Error("injected"),
    });
    const after = holdCall(tokenDao, "daoTokenDeleteMany"); // runs only after all nine owner changes
    const res = await api.gql(
      'mutation ($id: Int!) { userDelete(id: $id, scope: "backend") { result } }',
      { id: victim.id },
      { as: admin }
    );
    expect(fail.calls).toBe(1);
    expect(res.errors?.length).toBeGreaterThan(0);
    expect(after.calls).toBe(0);
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).not.toBeNull();
  });

  it("D12 call site: the file delete inside dataImportDelete (dao/file via the dao barrel) can be held", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const file = await getFactories().file({ path: "csv/smoke.csv" });
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.ASSIGN,
      fileId: file.id,
    });
    const fileDao =
      await apiModule<typeof import("../../../src/dao/file")>("dao/file");
    const hold = holdCall(fileDao, "daoFileSetToDelete");
    const res = api.gql(
      'mutation ($id: Int!) { dataImportDelete(id: $id, type: "event") { result } }',
      { id: imp.id },
      { as: editor }
    );
    const [, fileId] = await hold.reached; // (ability, file id)
    expect(fileId).toBe(file.id);
    expect(
      (await testDb().file.findUnique({ where: { id: file.id } }))?.status
    ).not.toBe(FileStatus.DELETED);
    hold.release();
    await res;
    await hold.settled;
    expect(
      (await testDb().file.findUnique({ where: { id: file.id } }))?.status
    ).toBe(FileStatus.DELETED);
  });
});
