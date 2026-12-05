/**
 * Round two – the housekeeping job starts import and export scripts. Two overlapping
 * runs of the job (a slow tick and the next one) must not start the same import or
 * export twice.
 *
 * `child_process` is mocked for the whole file (the job would otherwise really spawn
 * `node packages/api/dist/scripts/*.js` detached); a spawned script does nothing, so the
 * record stays as the job left it. The interleaving helper holds the first job run on
 * its lookup of the next import/export; the second run goes ahead meanwhile.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { getFactories } from "../../support/db";
import { apiModule, apiPrisma, holdCall } from "../../support/interleave";
import {
  DataExportStatus,
  DataImportStatus,
  FALLBACK_MS,
  settlesWithin,
} from "./helpers";

const spawned = vi.hoisted(() => [] as { cmd: string; args: string[] }[]);

const fakeSpawn = (cmd: string, args: string[]) => {
  spawned.push({ cmd, args });
  const child = new EventEmitter() as EventEmitter & {
    unref: () => void;
    pid: number;
  };
  child.unref = () => undefined;
  child.pid = 0;
  return child;
};

vi.mock("child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));
vi.mock("node:child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));

const housekeeping = () =>
  apiModule<typeof import("../../../src/cron-jobs/cronDbHouseKeeping")>(
    "cron-jobs/cronDbHouseKeeping"
  );

/** Starts two job runs, holds the first one's `findFirst` on `delegate`, lets the other finish, then releases. */
async function twoOverlappingRuns(delegate: object) {
  const cron = await housekeeping();
  const hold = holdCall(
    delegate as { findFirst: (...args: unknown[]) => unknown },
    "findFirst"
  );
  const first = cron.cronDbHouseKeepingRun();
  const second = cron.cronDbHouseKeepingRun();
  // today only the run that is not held can finish now; after a fix that serialises the job
  // runs, the second one may wait for the held one: the bounded wait ends and the hold is released
  await settlesWithin(Promise.race([first, second]), FALLBACK_MS);
  hold.release();
  await Promise.all([first, second]);
  await hold.settled;
}

describe("housekeeping: one script run per import/export", () => {
  it("two overlapping housekeeping runs start the import script for an import in PROCESS only once", async () => {
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });
    const prisma = await apiPrisma();
    spawned.length = 0;

    await twoOverlappingRuns(prisma.dataImport);

    const forImport = spawned.filter(
      (s) => s.args[1] === `--importId=${imp.id}`
    );
    expect(forImport).toHaveLength(1);
  }, 20_000);

  it("two overlapping housekeeping runs start the export script for an export in PROCESS only once", async () => {
    const exp = await getFactories().dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
    });
    const prisma = await apiPrisma();
    spawned.length = 0;

    await twoOverlappingRuns(prisma.dataExport);

    const forExport = spawned.filter(
      (s) => s.args[1] === `--exportId=${exp.id}`
    );
    expect(forExport).toHaveLength(1);
  }, 20_000);
});
