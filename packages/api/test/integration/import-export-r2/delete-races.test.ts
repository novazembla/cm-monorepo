/**
 * Round two – deleting imports and exports while other work is still in flight.
 * (A delete while the import script runs is pinned in `jobs/job-run.test.ts`.)
 *
 * File delete: the interleaving helper holds `daoFileSetToDelete` inside the delete
 * mutation; the test records the File row at the moment the mutation answers.
 */
import type { ImportExportData } from "../data-import-export/types";
import { describe, expect, it } from "vitest";
import {
  dataExportDeleteMutationGQL,
  dataImportDeleteMutationGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { apiModule, holdCall } from "../../support/interleave";
import {
  DataExportStatus,
  DataImportStatus,
  FALLBACK_MS,
  FileStatus,
  settlesWithin,
} from "./helpers";

describe("deleting an import or export: the file delete", () => {
  it("D12 dataImportDelete answers only after the import's file is marked DELETED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({ path: "csv/r2-d12-import.csv" });
    const imp = await f.dataImport({
      type: "event",
      status: DataImportStatus.PROCESSED,
      fileId: file.id,
    });
    const fileDao =
      await apiModule<typeof import("../../../src/dao/file")>("dao/file");
    const hold = holdCall(fileDao, "daoFileSetToDelete");

    let fileStatusWhenAnswered: number | undefined;
    const res = api
      .gql<ImportExportData>(
        dataImportDeleteMutationGQL,
        { id: imp.id, type: "event" },
        { as: editor }
      )
      .then(async (r) => {
        fileStatusWhenAnswered = (
          await testDb().file.findUnique({ where: { id: file.id } })
        )?.status;
        return r;
      });
    const [, heldId] = await hold.reached; // (ability, file id)
    expect(heldId).toBe(file.id);
    // after a fix the mutation waits for the held delete: the bounded wait then ends and the hold is released
    await settlesWithin(res, FALLBACK_MS);
    hold.release();
    const answer = await res;
    await hold.settled;

    expect(answer.data?.dataImportDelete?.result).toBe(true);
    expect(fileStatusWhenAnswered).toBe(FileStatus.DELETED);
  });

  it("D12 dataExportDelete answers only after the export's file is marked DELETED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({ path: "public/exports/r2-d12-export.xlsx" });
    const exp = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
    });
    await testDb().dataExport.update({
      where: { id: exp.id },
      data: { fileId: file.id },
    });
    const fileDao =
      await apiModule<typeof import("../../../src/dao/file")>("dao/file");
    const hold = holdCall(fileDao, "daoFileSetToDelete");

    let fileStatusWhenAnswered: number | undefined;
    const res = api
      .gql<ImportExportData>(
        dataExportDeleteMutationGQL,
        { id: exp.id, type: "event" },
        { as: editor }
      )
      .then(async (r) => {
        fileStatusWhenAnswered = (
          await testDb().file.findUnique({ where: { id: file.id } })
        )?.status;
        return r;
      });
    const [, heldId] = await hold.reached; // (ability, file id)
    expect(heldId).toBe(file.id);
    // after a fix the mutation waits for the held delete: the bounded wait then ends and the hold is released
    await settlesWithin(res, FALLBACK_MS);
    hold.release();
    const answer = await res;
    await hold.settled;

    expect(answer.data?.dataExportDelete?.result).toBe(true);
    expect(fileStatusWhenAnswered).toBe(FileStatus.DELETED);
  });
});
