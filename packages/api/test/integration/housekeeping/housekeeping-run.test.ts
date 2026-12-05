/**
 * Housekeeping cron (`cronDbHouseKeepingRun`, one run without the 30 s delay) and the crons
 * that only start a script. Gaps next to `jobs/housekeeping.test.ts`.
 *
 * `child_process` is mocked for the whole file: the crons would otherwise really spawn
 * `node packages/api/dist/scripts/*.js`. The fake records command, arguments and options.
 * Ages are written into the DB directly (`updatedAt` is set by the Prisma client to "now"),
 * always as the last setup step.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
  ImageStatus,
} from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { sandboxPath } from "../../support/sandbox";
import { ago, days } from "../../support/time";

const spawned = vi.hoisted(
  () => [] as { cmd: string; args: string[]; options: unknown }[]
);

const fakeSpawn = (cmd: string, args: string[], options: unknown) => {
  const child = new EventEmitter() as EventEmitter & {
    unref: () => void;
    pid: number;
  };
  child.unref = () => undefined;
  child.pid = 0;
  spawned.push({ cmd, args, options });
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

const housekeeping = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbHouseKeeping")>(
      "cron-jobs/cronDbHouseKeeping"
    )
  ).cronDbHouseKeepingRun();

const packageBaseDir = async () =>
  (
    await apiModule<typeof import("../../../src/config")>("config")
  ).getApiConfig().packageBaseDir;

/** detached, stdin and stdout dropped, stderr into a capture file (an fd), so an API restart does not end the script */
const DETACHED_NO_PIPES = {
  detached: true,
  stdio: ["ignore", "ignore", expect.any(Number)],
};

const hours = (n: number) => n * 60 * 60 * 1000;

const setUpdatedAt = (
  table: "DataImport" | "DataExport",
  id: number,
  at: Date
) => sql(`UPDATE "${table}" SET "updatedAt" = $1 WHERE id = $2`, [at, id]);

/** A real file in the sandbox, registered as a File row. */
async function storedFile(name: string, status: number = FileStatus.UPLOADED) {
  const dir = sandboxPath("housekeeping-files");
  mkdirSync(dir, { recursive: true });
  const path = `${dir}/${name}-${Date.now().toString(36)}.csv`;
  writeFileSync(path, "a;b\n1;2\n");
  const { id } = await getFactories().file({ path, status });
  return { id, path };
}

afterEach(() => {
  spawned.length = 0;
});

describe("housekeeping run: tokens, old imports and exports", () => {
  it("an expired token is deleted, a valid one is kept (L-H10)", async () => {
    const f = getFactories();
    const userId = getBaseline().users.contributor.id;
    const expired = await f.token({
      userId,
      type: "refresh",
      expires: ago(hours(1)),
    });
    const valid = await f.token({
      userId,
      type: "refresh",
      expires: new Date(Date.now() + hours(1)),
    });

    await housekeeping();

    expect(
      await testDb().token.findUnique({ where: { id: expired.id } })
    ).toBeNull();
    expect(
      await testDb().token.findUnique({ where: { id: valid.id } })
    ).not.toBeNull();
  });

  it("an import older than 60 days is deleted and its file set DELETED; one 59 days old is kept (L-H11)", async () => {
    const f = getFactories();
    const oldFile = await storedFile("old-import");
    const youngFile = await storedFile("young-import");
    const old = await f.dataImport({
      status: DataImportStatus.PROCESSED,
      fileId: oldFile.id,
    });
    const young = await f.dataImport({
      status: DataImportStatus.PROCESSED,
      fileId: youngFile.id,
    });
    await setUpdatedAt("DataImport", old.id, ago(days(61)));
    await setUpdatedAt("DataImport", young.id, ago(days(59)));

    await housekeeping();

    expect(
      await testDb().dataImport.findUnique({ where: { id: old.id } })
    ).toBeNull();
    expect(
      (await testDb().file.findUnique({ where: { id: oldFile.id } }))?.status
    ).toBe(FileStatus.DELETED);
    expect(
      await testDb().dataImport.findUnique({ where: { id: young.id } })
    ).not.toBeNull();
    expect(
      (await testDb().file.findUnique({ where: { id: youngFile.id } }))?.status
    ).toBe(FileStatus.UPLOADED);
    expect(spawned).toEqual([]);
  });

  it("an export older than 24 hours is deleted and its file set DELETED; one 23 hours old is kept (L-H12)", async () => {
    const f = getFactories();
    const oldFile = await storedFile("old-export");
    const youngFile = await storedFile("young-export");
    const old = await f.dataExport({ status: DataExportStatus.PROCESSED });
    const young = await f.dataExport({ status: DataExportStatus.PROCESSED });
    await testDb().dataExport.update({
      where: { id: old.id },
      data: { file: { connect: { id: oldFile.id } } },
    });
    await testDb().dataExport.update({
      where: { id: young.id },
      data: { file: { connect: { id: youngFile.id } } },
    });
    await setUpdatedAt("DataExport", old.id, ago(hours(25)));
    await setUpdatedAt("DataExport", young.id, ago(hours(23)));

    await housekeeping();

    expect(
      await testDb().dataExport.findUnique({ where: { id: old.id } })
    ).toBeNull();
    expect(
      (await testDb().file.findUnique({ where: { id: oldFile.id } }))?.status
    ).toBe(FileStatus.DELETED);
    expect(
      await testDb().dataExport.findUnique({ where: { id: young.id } })
    ).not.toBeNull();
    expect(
      (await testDb().file.findUnique({ where: { id: youngFile.id } }))?.status
    ).toBe(FileStatus.UPLOADED);
    expect(spawned).toEqual([]);
  });
});

describe("housekeeping run: deleted images and files", () => {
  it("a DELETED image loses its files and its row; a DELETED file loses its file on disk and its row (L-H13)", async () => {
    const img = await getFactories().image({ withFiles: true });
    await testDb().image.update({
      where: { id: img.id },
      data: { status: ImageStatus.DELETED },
    });
    const file = await storedFile("deleted", FileStatus.DELETED);
    if (!img.files.every((p) => existsSync(p)) || !existsSync(file.path))
      throw new Error("setup: files missing before the run");

    await housekeeping();

    expect(img.files.map((p) => existsSync(p))).toEqual(
      img.files.map(() => false)
    );
    expect(
      await testDb().image.findUnique({ where: { id: img.id } })
    ).toBeNull();
    expect(existsSync(file.path)).toBe(false);
    expect(
      await testDb().file.findUnique({ where: { id: file.id } })
    ).toBeNull();
  });
});

describe("housekeeping run: import and export queue", () => {
  it("of two imports waiting to be processed, the one waiting longest is started (L-H14)", async () => {
    const f = getFactories();
    const newer = await f.dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });
    const older = await f.dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });
    await setUpdatedAt("DataImport", newer.id, ago(hours(1)));
    await setUpdatedAt("DataImport", older.id, ago(hours(2)));

    await housekeeping();

    expect(spawned.map((s) => s.args[1])).toEqual([`--importId=${older.id}`]);
  });

  it("an import waiting to be processed with an unknown type starts no script (L-H15)", async () => {
    const imp = await getFactories().dataImport({
      status: DataImportStatus.PROCESS,
    });
    await testDb().dataImport.update({
      where: { id: imp.id },
      data: { type: "tour" },
    });

    await housekeeping();

    expect(spawned).toEqual([]);
  });

  it("an export waiting to be processed with an unknown type starts no script (L-H15)", async () => {
    const exp = await getFactories().dataExport({
      status: DataExportStatus.PROCESS,
    });
    await testDb().dataExport.update({
      where: { id: exp.id },
      data: { type: "tour" },
    });

    await housekeeping();

    expect(spawned).toEqual([]);
  });
});

describe("crons that start a script", () => {
  it("the berlin.de calendar cron starts node <packageBaseDir>/dist/scripts/import.berlin.de.calendar.js detached, without pipes (L-H16)", async () => {
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronImportCalendar")
    >("cron-jobs/cronImportCalendar");

    await cron.cronImportCalendar();

    expect(spawned).toEqual([
      {
        cmd: "node",
        args: [
          `${await packageBaseDir()}/dist/scripts/import.berlin.de.calendar.js`,
        ],
        options: DETACHED_NO_PIPES,
      },
    ]);
  });

  it("the sitemap cron starts node <packageBaseDir>/dist/scripts/generateSitemaps.js detached, without pipes (L-H17)", async () => {
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronGenerateSitemaps")
    >("cron-jobs/cronGenerateSitemaps");

    await cron.cronGenerateSitemaps();

    expect(spawned).toEqual([
      {
        cmd: "node",
        args: [`${await packageBaseDir()}/dist/scripts/generateSitemaps.js`],
        options: DETACHED_NO_PIPES,
      },
    ]);
  });

  it("the image conversion cron starts node <packageBaseDir>/dist/scripts/dbConvertImages.js detached, without pipes (L-H17)", async () => {
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbImageResize")
    >("cron-jobs/cronDbImageResize");

    await cron.cronDbImageResize();

    expect(spawned).toEqual([
      {
        cmd: "node",
        args: [`${await packageBaseDir()}/dist/scripts/dbConvertImages.js`],
        options: DETACHED_NO_PIPES,
      },
    ]);
  });
});
