/**
 * WP2 – dataExport GraphQL API (test plan Appendix B D14–D19, D23).
 * Q14: exports are allowed for contributors too, limited to their own exports/events.
 */
import type { ImportExportData } from "./types";
import { describe, expect, it } from "vitest";
import {
  dataExportCreateMutationGQL,
  dataExportDeleteMutationGQL,
  dataExportReadQueryGQL,
  dataExportsQueryGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataExportStatus, FileStatus } from "../../support/factories";
import { EXPORT_META } from "./helpers";

const exportInput = (o: Record<string, unknown> = {}) => ({
  title: "WP2 export",
  lang: "de",
  type: "event",
  meta: EXPORT_META,
  ...o,
});

async function exportWithFile(status: number, ownerId: number) {
  const f = getFactories();
  const file = await f.file({
    path: "/srv/culturemap/public/exports/export-wp2.xlsx",
    ownerId,
    status: FileStatus.OK,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const exp = await f.dataExport({ status, ownerId });
  await testDb().dataExport.update({
    where: { id: exp.id },
    data: { file: { connect: { id: file.id } } },
  });
  return { exportId: exp.id, fileId: file.id };
}

describe("dataExportCreate", () => {
  it("D14 editor creates an export with the Events list meta: PROCESS, type event, owner = caller, meta stored", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ImportExportData>(
      dataExportCreateMutationGQL,
      { data: exportInput() },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataExportCreate).toMatchObject({
      status: DataExportStatus.PROCESS,
      meta: EXPORT_META,
    });
    const row = await testDb().dataExport.findUnique({
      where: { id: res.data?.dataExportCreate?.id ?? -1 },
    });
    expect(row).toMatchObject({
      type: "event",
      lang: "de",
      status: DataExportStatus.PROCESS,
      ownerId: editor.user.id,
      meta: EXPORT_META,
    });
  });

  it("D15 a user-role caller is rejected with FORBIDDEN and nothing is written", async () => {
    const api = await startTestApi();
    const user = await api.loginAs("user");

    const res = await api.gql<ImportExportData>(
      dataExportCreateMutationGQL,
      { data: exportInput() },
      { as: user }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(await testDb().dataExport.count()).toBe(0);
  });

  it("D23 a contributor creates an export: PROCESS, owner = caller (Q14)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<ImportExportData>(
      dataExportCreateMutationGQL,
      { data: exportInput({ lang: "en" }) },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataExportCreate?.status).toBe(DataExportStatus.PROCESS);
    const row = await testDb().dataExport.findUnique({
      where: { id: res.data?.dataExportCreate?.id ?? -1 },
    });
    expect(row).toMatchObject({
      type: "event",
      status: DataExportStatus.PROCESS,
      ownerId: contributor.user.id,
    });
  });
});

describe("dataExports / dataExportRead", () => {
  it("IO-2 dataExports totalCount counts only the rows matching the filter (D16)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const { users } = getBaseline();
    const a = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.editor.id,
    });
    const b = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
      ownerId: users.contributor.id,
    });
    await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSED,
      ownerId: users.editor.id,
    });
    await f.dataExport({
      type: "event",
      status: DataExportStatus.DELETED,
      ownerId: users.editor.id,
    });

    const res = await api.gql<ImportExportData>(
      dataExportsQueryGQL,
      { where: { type: "event" }, pageIndex: 0, pageSize: 50 },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      res.data?.dataExports?.dataExports
        ?.map((e: { id: number }) => e.id)
        .sort()
    ).toEqual([a.id, b.id].sort());
    expect(res.data?.dataExports?.totalCount).toBe(2);
  });

  it("D17 a contributor lists only own exports", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const f = getFactories();
    const { users } = getBaseline();
    const own1 = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.contributor.id,
    });
    const own2 = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
      ownerId: users.contributor.id,
    });
    await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.editor.id,
    });
    await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.administrator.id,
    });

    const res = await api.gql<ImportExportData>(
      dataExportsQueryGQL,
      { where: { type: "event" }, pageIndex: 0, pageSize: 50 },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    // totalCount is asserted by the IO-2 test above
    expect(
      res.data?.dataExports?.dataExports
        ?.map((e: { id: number }) => e.id)
        .sort()
    ).toEqual([own1.id, own2.id].sort());
  });

  it("D18 dataExportRead returns file.meta with originalFileUrl, originalFileName, mimeType and size, but no originalFilePath", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const { exportId, fileId } = await exportWithFile(
      DataExportStatus.PROCESSED,
      editor.user.id
    );

    const res = await api.gql<ImportExportData>(
      dataExportReadQueryGQL,
      { id: exportId, type: "event" },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const file = res.data?.dataExportRead?.file;
    expect(file?.id).toBe(fileId);
    expect(Object.keys(file?.meta ?? {}).sort()).toEqual([
      "mimeType",
      "originalFileName",
      "originalFileUrl",
      "size",
    ]);
    expect(file?.meta).toMatchObject({
      originalFileName: "export-wp2.xlsx",
      originalFileUrl: "http://localhost/export-wp2.xlsx",
    });
    expect(JSON.stringify(res.data)).not.toContain("/srv/culturemap");
  });
});

describe("dataExportDelete", () => {
  it("D19 dataExportDelete fails while PROCESSING; otherwise deletes the export and the File eventually becomes DELETED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const busy = await getFactories().dataExport({
      status: DataExportStatus.PROCESSING,
      ownerId: editor.user.id,
    });
    const done = await exportWithFile(
      DataExportStatus.PROCESSED,
      editor.user.id
    );

    const rBusy = await api.gql<ImportExportData>(
      dataExportDeleteMutationGQL,
      { id: busy.id, type: "event" },
      { as: editor }
    );
    expect(rBusy.errors?.length ?? 0).toBeGreaterThan(0);
    expect(rBusy.data?.dataExportDelete ?? null).toBeNull();
    expect(
      (await testDb().dataExport.findUnique({ where: { id: busy.id } }))?.status
    ).toBe(DataExportStatus.PROCESSING);

    const rDone = await api.gql<ImportExportData>(
      dataExportDeleteMutationGQL,
      { id: done.exportId, type: "event" },
      { as: editor }
    );
    expect(rDone.errors).toBeUndefined();
    expect(rDone.data?.dataExportDelete?.result).toBe(true);
    expect(
      await testDb().dataExport.findUnique({ where: { id: done.exportId } })
    ).toBeNull();
    await expect
      .poll(
        async () =>
          (await testDb().file.findUnique({ where: { id: done.fileId } }))
            ?.status,
        { timeout: 5000 }
      )
      .toBe(FileStatus.DELETED);
  });
});
