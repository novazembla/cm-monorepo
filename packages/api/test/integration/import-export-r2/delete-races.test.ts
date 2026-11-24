/**
 * Round two – deleting imports and exports while other work is still in flight.
 *
 * File delete: the interleaving helper holds `daoFileSetToDelete` inside the delete
 * mutation; the test records the File row at the moment the mutation answers.
 *
 * Delete during a run: the import script uses its own PrismaClient, so the test holds it
 * from the database side. A transaction on a separate connection locks the event that
 * row 2 of the CSV updates; the test waits until Postgres shows the script waiting on that
 * lock (row 1 is done), so the run is in progress for as long as the test keeps the lock.
 */
import { describe, expect, it, vi } from "vitest";
import {
  dataExportDeleteMutationGQL,
  dataImportDeleteMutationGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import pg from "pg";
import { getFactories, sql, testDb, testDbUrl } from "../../support/db";
import { apiModule, holdCall } from "../../support/interleave";
import {
  csvEventHash,
  importRow,
  runImportSettled,
} from "../csv-import/helpers";
import {
  CSV_HEADER,
  csvRow,
  DataExportStatus,
  DataImportStatus,
  FALLBACK_MS,
  FileStatus,
  prepareImportFromText,
  settlesWithin,
} from "./helpers";

describe("deleting an import or export: the file delete", () => {
  it("[BUG] D12 dataImportDelete answers only after the import's file is marked DELETED", async () => {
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
      .gql(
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

  it("[BUG] D12 dataExportDelete answers only after the export's file is marked DELETED", async () => {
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
      .gql(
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

describe("deleting an import while its run is in progress", () => {
  it("[BUG] D14 dataImportDelete is refused while the import script is between two rows; the import stays", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const existing = await getFactories().event({
      title: "Locked event",
      importedEventHash: csvEventHash("r2-d14-b"),
    });
    const prepared = await prepareImportFromText({
      csv: [
        CSV_HEADER,
        csvRow({ id: "r2-d14-a", de: "Erste Zeile", type: "Konzert" }),
        csvRow({ id: "r2-d14-b", de: "Zweite Zeile", type: "Konzert" }),
      ].join("\n"),
      as: editor,
    });

    // a separate connection holds the row lock (the test's PrismaClient has no interactive transactions)
    const locker = new pg.Client({ connectionString: testDbUrl() });
    await locker.connect();
    await locker.query("BEGIN");
    await locker.query('SELECT id FROM "Event" WHERE id = $1 FOR UPDATE', [
      existing.id,
    ]);
    let unlocked = false;
    const unlock = async () => {
      if (unlocked) return;
      unlocked = true;
      await locker.query("COMMIT");
      await locker.end();
    };

    const run = runImportSettled(prepared.importId);
    try {
      // wait until the script is blocked on the locked event (row 2), whatever status the run shows
      await vi.waitFor(
        async () => {
          const [{ n }] = await sql<{ n: number }>(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
          );
          if (n < 1)
            throw new Error(
              "import script not yet waiting on the locked event"
            );
        },
        { timeout: 15_000, interval: 50 }
      );
      expect(
        await testDb().event.count({ where: { title_en: "Erste Zeile" } })
      ).toBe(1);
      const statusMidRun = (await importRow(prepared.importId))?.status;

      const delCall = api.gql(
        dataImportDeleteMutationGQL,
        { id: prepared.importId, type: "event" },
        { as: editor }
      );
      // a fix that makes the delete wait for the run (instead of refusing it) would block on the held row: bounded wait, then end the run
      if (!(await settlesWithin(delCall, FALLBACK_MS))) await unlock();
      const del = await delCall;

      expect({
        statusMidRun,
        deleteSucceeded: del.data?.dataImportDelete?.result === true,
        importStillThere: (await importRow(prepared.importId)) !== null,
      }).toMatchObject({ deleteSucceeded: false, importStillThere: true });
    } finally {
      await unlock();
      await run;
    }
  }, 30_000);
});
