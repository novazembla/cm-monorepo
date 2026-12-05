/**
 * Housekeeping cron (`cronDbHouseKeepingRun`, one run without the 30 s delay) and the
 * other crons that start scripts as child processes. `child_process` is mocked for the
 * whole file: the crons would otherwise really spawn `node packages/api/dist/scripts/*.js`.
 * The fake child is an EventEmitter, so a test can emit the `error` event Node emits when
 * a process cannot be started (asynchronously, after `spawn` returned).
 *
 * The clock is not moved here: the housekeeping run deletes imports older than 60 days and
 * exports older than 1 day (by `updatedAt`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { dataImportHeadersLocation } from "@culturemap/core";
import { getFactories, sql, testDb } from "../../support/db";
import { DataExportStatus, DataImportStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { runScript, type ScriptName } from "../../support/scripts";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";
import { REPO_ROOT } from "../../support/paths";
import { sandboxDir, sandboxPath } from "../../support/sandbox";
import { ago, days } from "../../support/time";
import { seedLocationTaxonomies } from "../location-import/helpers";

type SpawnOptions = { stdio?: unknown; detached?: boolean } | undefined;
type FakeChild = EventEmitter & {
  unref: ReturnType<typeof vi.fn>;
  pid: number;
};

const spawned = vi.hoisted(
  () =>
    [] as {
      cmd: string;
      args: string[];
      options: SpawnOptions;
      child: FakeChild;
    }[]
);
/** What the next fake child writes to its stderr while `spawn` runs (into the fd the cron handed over). */
const childStderr = vi.hoisted(() => ({ text: "" }));

const fakeSpawn = (cmd: string, args: string[], options: SpawnOptions) => {
  const child = new EventEmitter() as FakeChild;
  child.unref = vi.fn();
  child.pid = 0;
  const stderr = Array.isArray(options?.stdio) ? options.stdio[2] : undefined;
  if (childStderr.text && typeof stderr === "number")
    writeSync(stderr, childStderr.text);
  spawned.push({ cmd, args, options, child });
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

type Logging = typeof import("../../../src/services/serviceLogging");

const housekeeping = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbHouseKeeping")>(
      "cron-jobs/cronDbHouseKeeping"
    )
  ).cronDbHouseKeepingRun();

/**
 * Emits the error Node emits when a child process cannot be started. Returns false when the
 * child has no `error` listener: in a real process that error would surface as an uncaught
 * exception instead of being handled by the cron.
 */
const emitSpawnError = (child: EventEmitter): boolean => {
  if (child.listenerCount("error") === 0) return false;
  child.emit(
    "error",
    Object.assign(new Error("spawn node ENOENT"), { code: "ENOENT" })
  );
  return true;
};

afterEach(() => {
  spawned.length = 0;
  childStderr.text = "";
  vi.restoreAllMocks();
});

describe("housekeeping: stale suggestion images", () => {
  it("the log reports the number of stale suggestion images removed", async () => {
    const logging = await apiModule<Logging>("services/serviceLogging");
    const f = getFactories();
    for (let i = 0; i < 2; i += 1) {
      const img = await f.image({ type: "suggestion" });
      await sql(`UPDATE "Image" SET "updatedAt" = $1 WHERE id = $2`, [
        ago(days(2)),
        img.id,
      ]);
    }
    const info = vi.spyOn(logging.logger, "info");
    vi.spyOn(logging.logger, "error").mockImplementation(
      (() => logging.logger) as unknown as typeof logging.logger.error
    ); // missing files are logged

    await housekeeping();

    if ((await testDb().image.count({ where: { type: "suggestion" } })) !== 0)
      throw new Error("setup: stale suggestion images were not removed");
    const messages = info.mock.calls.map((c) => String(c[0]));
    expect(messages.find((m) => /stale suggestion image/.test(m))).toContain(
      "Removed 2 stale suggestion image(s)"
    );
  });
});

describe("housekeeping: starting import and export scripts", () => {
  it("an import whose script cannot be started is set to ERROR", async () => {
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });

    await housekeeping();

    expect(spawned).toHaveLength(1);
    emitSpawnError(spawned[0].child);
    await expect
      .poll(
        async () =>
          (await testDb().dataImport.findUnique({ where: { id: imp.id } }))
            ?.status
      )
      .toBe(DataImportStatus.ERROR);
  });

  it("an export whose script cannot be started is set to ERROR", async () => {
    const exp = await getFactories().dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
    });

    await housekeeping();

    expect(spawned).toHaveLength(1);
    emitSpawnError(spawned[0].child);
    await expect
      .poll(
        async () =>
          (await testDb().dataExport.findUnique({ where: { id: exp.id } }))
            ?.status
      )
      .toBe(DataExportStatus.ERROR);
  });

  it("starts the import and export scripts with the record id", async () => {
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
    });
    const exp = await getFactories().dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
    });

    await housekeeping();

    expect(spawned.map((s) => [basename(s.args[0]), s.args[1]])).toEqual([
      ["processLocationDataImportFile.js", `--importId=${imp.id}`],
      ["processEventDataExportFile.js", `--exportId=${exp.id}`],
    ]);
  });
});

describe("housekeeping: export and import runs that end badly", () => {
  const exportStatus = async (id: number) =>
    (await testDb().dataExport.findUnique({ where: { id } }))?.status;
  const exportErrors = async (id: number) =>
    (await testDb().dataExport.findUnique({ where: { id } }))
      ?.errors as string[];

  /** housekeeping starts the export script; the test then lets the run reach `status` and end the child */
  async function exportRunEnding(
    type: "location" | "event",
    status: number,
    end: [number | null, NodeJS.Signals | null]
  ) {
    const exp = await getFactories().dataExport({
      type,
      status: DataExportStatus.PROCESS,
    });
    await housekeeping();
    expect(spawned).toHaveLength(1);
    await sql(`UPDATE "DataExport" SET status = $1 WHERE id = $2`, [
      status,
      exp.id,
    ]);
    spawned[0].child.emit("exit", ...end);
    spawned[0].child.emit("close", ...end);
    return exp.id;
  }

  for (const type of ["location", "event"] as const) {
    it(`a ${type} export whose script is killed while PROCESSING is set to ERROR`, async () => {
      const id = await exportRunEnding(type, DataExportStatus.PROCESSING, [
        null,
        "SIGKILL",
      ]);
      await expect.poll(() => exportStatus(id)).toBe(DataExportStatus.ERROR);
      expect((await exportErrors(id)).join(" ")).toMatch(/SIGKILL/);
    });

    it(`a ${type} export whose script dies before it starts processing (still PROCESS) is set to ERROR`, async () => {
      const id = await exportRunEnding(type, DataExportStatus.PROCESS, [
        1,
        null,
      ]);
      await expect.poll(() => exportStatus(id)).toBe(DataExportStatus.ERROR);
    });

    it(`a ${type} export that its script finished keeps its status when the script exits`, async () => {
      const id = await exportRunEnding(type, DataExportStatus.PROCESSED, [
        0,
        null,
      ]);
      await new Promise((r) => setTimeout(r, 200));
      expect(await exportStatus(id)).toBe(DataExportStatus.PROCESSED);
    });
  }

  it("an import whose script is killed while PROCESSING is set to ERROR", async () => {
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });
    await housekeeping();
    expect(spawned).toHaveLength(1);
    await sql(`UPDATE "DataImport" SET status = $1 WHERE id = $2`, [
      DataImportStatus.PROCESSING,
      imp.id,
    ]);
    spawned[0].child.emit("exit", null, "SIGKILL");
    spawned[0].child.emit("close", null, "SIGKILL");
    await expect
      .poll(
        async () =>
          (await testDb().dataImport.findUnique({ where: { id: imp.id } }))
            ?.status
      )
      .toBe(DataImportStatus.ERROR);
  });

  it("what the export script writes to stderr ends up in the error log with the exit code", async () => {
    const logging = await apiModule<Logging>("services/serviceLogging");
    const error = vi
      .spyOn(logging.logger, "error")
      .mockImplementation(
        (() => logging.logger) as unknown as typeof logging.logger.error
      );
    childStderr.text =
      "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n";

    await exportRunEnding("location", DataExportStatus.PROCESSING, [134, null]);

    await expect
      .poll(() => error.mock.calls.map((c) => String(c[0])).join("\n"))
      .toMatch(/JavaScript heap out of memory/);
    expect(error.mock.calls.map((c) => String(c[0])).join("\n")).toMatch(/134/);
  });

  it("the export script is not tied to the API process by pipes and does not keep it alive (an API restart does not kill it)", async () => {
    await getFactories().dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
    });
    await housekeeping();
    expect(spawned).toHaveLength(1);
    const stdio = spawned[0].options?.stdio;
    expect(
      Array.isArray(stdio),
      "stdio is set explicitly (the default is three pipes)"
    ).toBe(true);
    expect(stdio).not.toContain("pipe");
    expect(spawned[0].options?.detached).toBe(true);
    expect(spawned[0].child.unref).toHaveBeenCalled();
  });

  for (const type of ["location", "event"] as const) {
    it(`a ${type} export that has made no progress for over 30 minutes while PROCESSING is set to ERROR; a recent one is left alone`, async () => {
      const f = getFactories();
      const stale = await f.dataExport({
        type,
        status: DataExportStatus.PROCESSING,
      });
      const fresh = await f.dataExport({
        type,
        status: DataExportStatus.PROCESSING,
      });
      // in SQL: a JS Date sent by pg into the zone-less column is shifted by the process time zone
      const setAge = (id: number, minutes: number) =>
        sql(
          `UPDATE "DataExport" SET "updatedAt" = (now() AT TIME ZONE 'UTC') - make_interval(mins => $1) WHERE id = $2`,
          [minutes, id]
        );
      await setAge(stale.id, 31);
      await setAge(fresh.id, 5);

      await housekeeping();

      expect(await exportStatus(stale.id)).toBe(DataExportStatus.ERROR);
      expect(await exportStatus(fresh.id)).toBe(DataExportStatus.PROCESSING);
    });
  }
});

/**
 * A base directory with the site config where a job process looks for it
 * (`<baseDir>/apps/api/culturemap.js`): a copy of the site config of the tests.
 */
function baseDirWithSiteConfig() {
  const dir = mkdtempSync(join(sandboxDir(), "site-config-"));
  mkdirSync(join(dir, "apps/api"), { recursive: true });
  writeFileSync(join(dir, "apps/api/package.json"), '{"type":"module"}');
  copyFileSync(
    resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js"),
    join(dir, "apps/api/culturemap.js")
  );
  return dir;
}

describe("scripts started by housekeeping use the site config", () => {
  /** Runs the location import the way housekeeping starts it: the spawned script with its argv. */
  async function runSpawnedLocationImport(
    extraConfig: Record<string, unknown> = {}
  ) {
    const f = getFactories();
    await seedLocationTaxonomies(); // a configured install maps the location taxonomies
    const keys = [
      "title-de",
      "title-en",
      "description-de",
      "description-en",
      "tax-type-1",
      "street1",
      "houseNumber",
      "postCode",
      "city",
    ];
    const values = [
      "Neuer Ort",
      "New place",
      "Beschreibung",
      "Description",
      "",
      "Unter den Linden",
      "1",
      "10117",
      "Berlin",
    ];
    const dir = sandboxPath("csv", "site-config");
    mkdirSync(dir, { recursive: true });
    const path = `${dir}/locations-${Date.now().toString(36)}.csv`;
    writeFileSync(
      path,
      `${["###", ...keys.map((k) => dataImportHeadersLocation[k].en)].join(";")}\n${["1", ...values].join(";")}\n`
    );
    const file = await f.file({ path });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
      fileId: file.id,
      mapping: keys.map((k) => ({
        header: dataImportHeadersLocation[k].en,
        headerKey: k,
        row: "",
        match: k,
      })),
    });

    await housekeeping();
    if (spawned.length !== 1)
      throw new Error(
        `setup: expected one spawned script, got ${spawned.length}`
      );
    const script = basename(spawned[0].args[0], ".js") as ScriptName;
    const argv = spawned[0].args.slice(1);

    const stubs = {
      here: await startGeocoderStub("here"),
      nominatim: await startGeocoderStub("nominatim"),
      komoot: await startGeocoderStub("komoot"),
    };
    await runScript(script, argv, {
      config: {
        ...geocoderConfig(stubs.here, stubs.nominatim, stubs.komoot),
        geoCodingThrottle: 0,
        ...extraConfig,
      },
    });
    const row = await testDb().dataImport.findUnique({ where: { id: imp.id } });
    if (row?.status !== DataImportStatus.PROCESSED)
      throw new Error(
        `setup: location import ended ${row?.status}: ${JSON.stringify(row?.errors)}`
      );
    return {
      here: stubs.here.requests.length,
      nominatim: stubs.nominatim.requests.length,
    };
  }

  it("the location import started by housekeeping geocodes with the provider of the site config (here)", async () => {
    // the site config sets geoCodingProvider { autocomplete: "here", import: "here" }
    expect(
      await runSpawnedLocationImport({ baseDir: baseDirWithSiteConfig() })
    ).toEqual({ here: 1, nominatim: 0 });
  });

  it("the location import geocodes with HERE when the provider is set in its own config", async () => {
    expect(
      await runSpawnedLocationImport({
        geoCodingProvider: { autocomplete: "here", import: "here" },
      })
    ).toEqual({ here: 1, nominatim: 0 });
  });
});

describe("other crons that start scripts", () => {
  const crons: [string, () => Promise<unknown>][] = [
    [
      "image conversion",
      async () =>
        (
          await apiModule<
            typeof import("../../../src/cron-jobs/cronDbImageResize")
          >("cron-jobs/cronDbImageResize")
        ).cronDbImageResize(),
    ],
    [
      "sitemap generation",
      async () =>
        (
          await apiModule<
            typeof import("../../../src/cron-jobs/cronGenerateSitemaps")
          >("cron-jobs/cronGenerateSitemaps")
        ).cronGenerateSitemaps(),
    ],
    [
      "berlin.de calendar import",
      async () =>
        (
          await apiModule<
            typeof import("../../../src/cron-jobs/cronImportCalendar")
          >("cron-jobs/cronImportCalendar")
        ).cronImportCalendar(),
    ],
  ];

  for (const [name, run] of crons) {
    it(`the ${name} cron handles a script that cannot be started (error logged, not uncaught)`, async () => {
      const logging = await apiModule<Logging>("services/serviceLogging");
      const error = vi
        .spyOn(logging.logger, "error")
        .mockImplementation(
          (() => logging.logger) as unknown as typeof logging.logger.error
        );

      await run();

      expect(spawned).toHaveLength(1);
      expect(
        emitSpawnError(spawned[0].child),
        "the child's error event has no listener"
      ).toBe(true);
      expect(error).toHaveBeenCalled();
    });
  }
});
