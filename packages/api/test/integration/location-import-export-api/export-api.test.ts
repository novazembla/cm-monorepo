/**
 * Location exports over GraphQL (test plan locations round, Appendix B L-IO13–L-IO17).
 * The owner decided: exports are open to contributors too, limited to their own exports.
 */
import type { ImportExportData } from "../data-import-export/types";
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
import { LOCATION_EXPORT_META } from "./helpers";

const exportInput = (o: Record<string, unknown> = {}) => ({
  title: "Location export",
  lang: "de",
  type: "location",
  meta: LOCATION_EXPORT_META,
  ...o,
});

async function locationExportWithFile(status: number, ownerId: number) {
  const f = getFactories();
  const file = await f.file({
    path: "/srv/culturemap/public/exports/export-locations.xlsx",
    ownerId,
    status: FileStatus.OK,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const exp = await f.dataExport({ type: "location", status, ownerId });
  await testDb().dataExport.update({
    where: { id: exp.id },
    data: { file: { connect: { id: file.id } } },
  });
  return { exportId: exp.id, fileId: file.id };
}

describe("dataExportCreate type location", () => {
  it("an editor creates a location export with the Locations list meta: PROCESS, owner = caller, meta stored (L-IO13)", async () => {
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
      meta: LOCATION_EXPORT_META,
    });
    const row = await testDb().dataExport.findUnique({
      where: { id: res.data?.dataExportCreate?.id ?? -1 },
    });
    expect(row).toMatchObject({
      type: "location",
      lang: "de",
      status: DataExportStatus.PROCESS,
      ownerId: editor.user.id,
      meta: LOCATION_EXPORT_META,
    });
  });

  it("a contributor creates a location export: PROCESS, owner = caller (L-IO14)", async () => {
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
      type: "location",
      lang: "en",
      status: DataExportStatus.PROCESS,
      ownerId: contributor.user.id,
    });
  });
});

describe("dataExports / dataExportRead type location", () => {
  const seedExports = async () => {
    const f = getFactories();
    const { users } = getBaseline();
    const contributors1 = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSED,
      ownerId: users.contributor.id,
    });
    const contributors2 = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      ownerId: users.contributor.id,
    });
    const editors = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSED,
      ownerId: users.editor.id,
    });
    const admins = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSED,
      ownerId: users.administrator.id,
    });
    await f.dataExport({
      type: "location",
      status: DataExportStatus.DELETED,
      ownerId: users.contributor.id,
    });
    await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.contributor.id,
    });
    await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: users.editor.id,
    });
    return { contributors1, contributors2, editors, admins };
  };
  const ids = (res: { data?: ImportExportData | null }) =>
    res.data?.dataExports?.dataExports?.map((e) => e.id).sort();

  // totalCount is not asserted: it counts every export regardless of the filter (a known, separate bug)
  it("a contributor lists only own location exports, an editor those of all owners; no event or DELETED exports (L-IO15)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const editor = await api.loginAs("editor");
    const s = await seedExports();
    const vars = { where: { type: "location" }, pageIndex: 0, pageSize: 50 };

    const rContributor = await api.gql<ImportExportData>(
      dataExportsQueryGQL,
      vars,
      {
        as: contributor,
      }
    );
    const rEditor = await api.gql<ImportExportData>(dataExportsQueryGQL, vars, {
      as: editor,
    });

    expect(rContributor.errors).toBeUndefined();
    expect(ids(rContributor)).toEqual(
      [s.contributors1.id, s.contributors2.id].sort()
    );
    expect(rEditor.errors).toBeUndefined();
    expect(ids(rEditor)).toEqual(
      [s.contributors1.id, s.contributors2.id, s.editors.id, s.admins.id].sort()
    );
  });

  it("dataExportRead of a location export returns file.meta with URL, name, mime type and size, but no originalFilePath (L-IO16)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const { exportId, fileId } = await locationExportWithFile(
      DataExportStatus.PROCESSED,
      editor.user.id
    );

    const res = await api.gql<ImportExportData>(
      dataExportReadQueryGQL,
      { id: exportId, type: "location" },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataExportRead).toMatchObject({
      id: exportId,
      type: "location",
    });
    const file = res.data?.dataExportRead?.file;
    expect(file?.id).toBe(fileId);
    expect(Object.keys(file?.meta ?? {}).sort()).toEqual([
      "mimeType",
      "originalFileName",
      "originalFileUrl",
      "size",
    ]);
    expect(file?.meta).toMatchObject({
      originalFileName: "export-locations.xlsx",
      originalFileUrl: "http://localhost/export-locations.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    expect(JSON.stringify(res.data)).not.toContain("/srv/culturemap");
  });
});

describe("dataExportDelete type location", () => {
  it("dataExportDelete fails while PROCESSING; otherwise deletes the location export and its File becomes DELETED (L-IO17)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const busy = await getFactories().dataExport({
      type: "location",
      status: DataExportStatus.PROCESSING,
      ownerId: editor.user.id,
    });
    const done = await locationExportWithFile(
      DataExportStatus.PROCESSED,
      editor.user.id
    );

    const rBusy = await api.gql<ImportExportData>(
      dataExportDeleteMutationGQL,
      { id: busy.id, type: "location" },
      { as: editor }
    );
    expect(rBusy.errors?.length ?? 0).toBeGreaterThan(0);
    expect(rBusy.data?.dataExportDelete ?? null).toBeNull();
    expect(
      (await testDb().dataExport.findUnique({ where: { id: busy.id } }))?.status
    ).toBe(DataExportStatus.PROCESSING);

    const rDone = await api.gql<ImportExportData>(
      dataExportDeleteMutationGQL,
      { id: done.exportId, type: "location" },
      { as: editor }
    );
    expect(rDone.errors).toBeUndefined();
    expect(rDone.data?.dataExportDelete?.result).toBe(true);
    expect(
      await testDb().dataExport.findUnique({ where: { id: done.exportId } })
    ).toBeNull();
    // the file is marked for deletion without being awaited: check the end state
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
