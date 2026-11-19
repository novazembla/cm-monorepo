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
import { mkdirSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { dataImportHeadersLocation } from "@culturemap/core";
import { getFactories, sql, testDb } from "../../support/db";
import { DataExportStatus, DataImportStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { runScript, type ScriptName } from "../../support/scripts";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";
import { sandboxPath } from "../../support/sandbox";
import { ago, days } from "../../support/time";
import { seedLocationTaxonomies } from "../location-import/helpers";

const spawned = vi.hoisted(() => [] as { cmd: string; args: string[]; child: any }[]);

const fakeSpawn = (cmd: string, args: string[]) => {
  const child: any = new EventEmitter();
  child.unref = () => undefined;
  child.pid = 0;
  spawned.push({ cmd, args, child });
  return child;
};

vi.mock("child_process", async (orig) => ({ ...(await orig<any>()), spawn: vi.fn(fakeSpawn) }));
vi.mock("node:child_process", async (orig) => ({ ...(await orig<any>()), spawn: vi.fn(fakeSpawn) }));

type Logging = typeof import("../../../src/services/serviceLogging");

const housekeeping = async () =>
  (await apiModule<typeof import("../../../src/cron-jobs/cronDbHouseKeeping")>("cron-jobs/cronDbHouseKeeping")).cronDbHouseKeepingRun();

/**
 * Emits the error Node emits when a child process cannot be started. Returns false when the
 * child has no `error` listener: in a real process that error would surface as an uncaught
 * exception instead of being handled by the cron.
 */
const emitSpawnError = (child: EventEmitter): boolean => {
  if (child.listenerCount("error") === 0) return false;
  child.emit("error", Object.assign(new Error("spawn node ENOENT"), { code: "ENOENT" }));
  return true;
};

afterEach(() => {
  spawned.length = 0;
  vi.restoreAllMocks();
});

describe("housekeeping: stale suggestion images", () => {
  it("[BUG] F27 the log reports the number of stale suggestion images removed", async () => {
    const logging = await apiModule<Logging>("services/serviceLogging");
    const f = getFactories();
    for (let i = 0; i < 2; i += 1) {
      const img = await f.image({ type: "suggestion" });
      await sql(`UPDATE "Image" SET "updatedAt" = $1 WHERE id = $2`, [ago(days(2)), img.id]);
    }
    const info = vi.spyOn(logging.logger, "info");
    vi.spyOn(logging.logger, "error").mockImplementation((() => logging.logger) as any); // missing files are logged

    await housekeeping();

    if ((await testDb().image.count({ where: { type: "suggestion" } })) !== 0) throw new Error("setup: stale suggestion images were not removed");
    const messages = info.mock.calls.map((c) => String(c[0]));
    expect(messages.find((m) => /stale suggestion image/.test(m))).toContain("Removed 2 stale suggestion image(s)");
  });
});

describe("housekeeping: starting import and export scripts", () => {
  it("[BUG] F27 an import whose script cannot be started is set to ERROR", async () => {
    const imp = await getFactories().dataImport({ type: "event", status: DataImportStatus.PROCESS });

    await housekeeping();

    expect(spawned).toHaveLength(1);
    emitSpawnError(spawned[0].child);
    await expect.poll(async () => (await testDb().dataImport.findUnique({ where: { id: imp.id } }))?.status).toBe(DataImportStatus.ERROR);
  });

  it("[BUG] F27 an export whose script cannot be started is set to ERROR", async () => {
    const exp = await getFactories().dataExport({ type: "event", status: DataExportStatus.PROCESS });

    await housekeeping();

    expect(spawned).toHaveLength(1);
    emitSpawnError(spawned[0].child);
    await expect.poll(async () => (await testDb().dataExport.findUnique({ where: { id: exp.id } }))?.status).toBe(DataExportStatus.ERROR);
  });

  it("starts the import and export scripts with the record id", async () => {
    const imp = await getFactories().dataImport({ type: "location", status: DataImportStatus.PROCESS });
    const exp = await getFactories().dataExport({ type: "event", status: DataExportStatus.PROCESS });

    await housekeeping();

    expect(spawned.map((s) => [basename(s.args[0]), s.args[1]])).toEqual([
      ["processLocationDataImportFile.js", `--importId=${imp.id}`],
      ["processEventDataExportFile.js", `--exportId=${exp.id}`],
    ]);
  });
});

describe("scripts started by housekeeping use the site config", () => {
  /** Runs the location import the way housekeeping starts it: the spawned script with its argv. */
  async function runSpawnedLocationImport(extraConfig: Record<string, unknown> = {}) {
    const f = getFactories();
    await seedLocationTaxonomies(); // a configured install maps the location taxonomies
    const keys = ["title-de", "title-en", "description-de", "description-en", "tax-type-1", "street1", "houseNumber", "postCode", "city"];
    const values = ["Neuer Ort", "New place", "Beschreibung", "Description", "", "Unter den Linden", "1", "10117", "Berlin"];
    const dir = sandboxPath("csv", "site-config");
    mkdirSync(dir, { recursive: true });
    const path = `${dir}/locations-${Date.now().toString(36)}.csv`;
    writeFileSync(path, `${["###", ...keys.map((k) => dataImportHeadersLocation[k].en)].join(";")}\n${["1", ...values].join(";")}\n`);
    const file = await f.file({ path });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
      fileId: file.id,
      mapping: keys.map((k) => ({ header: dataImportHeadersLocation[k].en, headerKey: k, row: "", match: k })),
    });

    await housekeeping();
    if (spawned.length !== 1) throw new Error(`setup: expected one spawned script, got ${spawned.length}`);
    const script = basename(spawned[0].args[0], ".js") as ScriptName;
    const argv = spawned[0].args.slice(1);

    const stubs = { here: await startGeocoderStub("here"), nominatim: await startGeocoderStub("nominatim"), komoot: await startGeocoderStub("komoot") };
    await runScript(script, argv, { config: { ...geocoderConfig(stubs.here, stubs.nominatim, stubs.komoot), geoCodingThrottle: 0, ...extraConfig } });
    const row = await testDb().dataImport.findUnique({ where: { id: imp.id } });
    if (row?.status !== DataImportStatus.PROCESSED) throw new Error(`setup: location import ended ${row?.status}: ${JSON.stringify(row?.errors)}`);
    return { here: stubs.here.requests.length, nominatim: stubs.nominatim.requests.length };
  }

  it("[BUG] F7 the location import started by housekeeping geocodes with the provider of the site config (here)", async () => {
    // apps/api/culturemap.js sets geoCodingProvider { autocomplete: "here", import: "here" }
    expect(await runSpawnedLocationImport()).toEqual({ here: 1, nominatim: 0 });
  });

  it("the location import geocodes with HERE when the provider is set in its own config", async () => {
    expect(await runSpawnedLocationImport({ geoCodingProvider: { autocomplete: "here", import: "here" } })).toEqual({ here: 1, nominatim: 0 });
  });
});

describe("other crons that start scripts", () => {
  const crons: [string, () => Promise<unknown>][] = [
    ["image conversion", async () => (await apiModule("cron-jobs/cronDbImageResize")).cronDbImageResize()],
    ["sitemap generation", async () => (await apiModule("cron-jobs/cronGenerateSitemaps")).cronGenerateSitemaps()],
    ["berlin.de calendar import", async () => (await apiModule("cron-jobs/cronImportCalendar")).cronImportCalendar()],
  ];

  for (const [name, run] of crons) {
    it(`[BUG] KB-504 the ${name} cron handles a script that cannot be started (error logged, not uncaught)`, async () => {
      const logging = await apiModule<Logging>("services/serviceLogging");
      const error = vi.spyOn(logging.logger, "error").mockImplementation((() => logging.logger) as any);

      await run();

      expect(spawned).toHaveLength(1);
      expect(emitSpawnError(spawned[0].child), "the child's error event has no listener").toBe(true);
      expect(error).toHaveBeenCalled();
    });
  }
});
