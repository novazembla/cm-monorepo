/**
 * Round two – import/export permissions over GraphQL.
 *
 * The permission name is built from the `type` argument of the request (`<type>UpdateOwn`,
 * `<type>DeleteOwn`, …). The real types "event" and "location" grant the same rights to
 * every role, so the mismatch is shown with an import/export stored as type "user", which
 * an administrator can create (`userCreate`) and no editor permission covers.
 */
import type { ImportExportData } from "../data-import-export/types";
import { describe, expect, it } from "vitest";
import {
  dataExportDeleteMutationGQL,
  dataExportReadQueryGQL,
  dataImportDeleteMutationGQL,
  dataImportReadQueryGQL,
  dataImportUpdateMutationGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  createExportOfType,
  createImportOfType,
  DataImportStatus,
} from "./helpers";

describe("import/export permissions: the record's stored type", () => {
  it('an editor cannot read or delete an administrator\'s import stored as type "user" by sending type "event"', async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const editor = await api.loginAs("editor");
    const id = await createImportOfType("user", admin);
    expect(
      (await testDb().dataImport.findUnique({ where: { id } }))?.type
    ).toBe("user");

    const read = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id, type: "event" },
      { as: editor }
    );
    const del = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id, type: "event" },
      { as: editor }
    );

    expect({
      readReturnedImport: read.data?.dataImportRead?.id === id,
      deleteSucceeded: del.data?.dataImportDelete?.result === true,
      importStillThere:
        (await testDb().dataImport.count({ where: { id } })) === 1,
    }).toEqual({
      readReturnedImport: false,
      deleteSucceeded: false,
      importStillThere: true,
    });
  });

  it('an editor cannot read or delete an administrator\'s export stored as type "user" by sending type "event"', async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const editor = await api.loginAs("editor");
    const id = await createExportOfType("user", admin);
    expect(
      (await testDb().dataExport.findUnique({ where: { id } }))?.type
    ).toBe("user");

    const read = await api.gql<ImportExportData>(
      dataExportReadQueryGQL,
      { id, type: "event" },
      { as: editor }
    );
    const del = await api.gql<ImportExportData>(
      dataExportDeleteMutationGQL,
      { id, type: "event" },
      { as: editor }
    );

    expect({
      readReturnedExport: read.data?.dataExportRead?.id === id,
      deleteSucceeded: del.data?.dataExportDelete?.result === true,
      exportStillThere:
        (await testDb().dataExport.count({ where: { id } })) === 1,
    }).toEqual({
      readReturnedExport: false,
      deleteSucceeded: false,
      exportStillThere: true,
    });
  });

  it("dataImportUpdate cannot change the stored type of an import", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
    });

    await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: imp.id,
        data: {
          title: "renamed",
          type: "event",
          status: DataImportStatus.CREATED,
        },
      },
      { as: editor }
    );

    // the stored type decides which import script the housekeeping job starts
    expect(
      (await testDb().dataImport.findUnique({ where: { id: imp.id } }))?.type
    ).toBe("location");
  });

  it("dataImportUpdate refuses a different type as a whole (the title stays too) and accepts the stored type, as the admin form sends it", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
      title: "first",
    });

    const refused = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: imp.id,
        data: {
          title: "renamed",
          type: "event",
          status: DataImportStatus.CREATED,
        },
      },
      { as: editor }
    );
    expect([
      refused.errors?.[0]?.message,
      refused.errors?.[0]?.extensions?.code,
    ]).toEqual(["Invalid type input", "BAD_USER_INPUT"]);
    expect(
      (await testDb().dataImport.findUnique({ where: { id: imp.id } }))?.title
    ).toBe("first");

    const same = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: imp.id,
        data: {
          title: "renamed",
          type: "location",
          status: DataImportStatus.CREATED,
        },
      },
      { as: editor }
    );
    expect(same.errors).toBeUndefined();
    expect(
      await testDb().dataImport.findUnique({ where: { id: imp.id } })
    ).toMatchObject({ title: "renamed", type: "location" });
  });
});

describe("import permissions between editors", () => {
  it("an editor may update and delete another editor's import", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const otherEditor = await f.user({
      role: "editor",
      email: "editor-two@test.local",
    });
    const owner = getBaseline().users.editor;
    const toUpdate = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
      ownerId: owner.id,
    });
    const toDelete = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
      ownerId: owner.id,
    });
    const session = await api.login(otherEditor.email, otherEditor.password);

    const read = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: toUpdate.id, type: "event" },
      { as: session }
    );
    const upd = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: toUpdate.id,
        data: {
          title: "changed by second editor",
          type: "event",
          status: DataImportStatus.CREATED,
        },
      },
      { as: session }
    );
    const del = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id: toDelete.id, type: "event" },
      { as: session }
    );

    expect(read.errors).toBeUndefined();
    expect(read.data?.dataImportRead?.id).toBe(toUpdate.id);
    expect(upd.errors).toBeUndefined();
    expect(del.errors).toBeUndefined();
    expect(del.data?.dataImportDelete?.result).toBe(true);
    const updated = await testDb().dataImport.findUnique({
      where: { id: toUpdate.id },
    });
    expect({ title: updated?.title, ownerId: updated?.ownerId }).toEqual({
      title: "changed by second editor",
      ownerId: owner.id,
    });
    expect(
      await testDb().dataImport.count({ where: { id: toDelete.id } })
    ).toBe(0);
  });
});
