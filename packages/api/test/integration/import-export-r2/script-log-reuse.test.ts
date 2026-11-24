/**
 * Round `fe-seed` – the processing scripts keep `log`, `errors` and `warnings` at module level,
 * so a second `run()` in the same process (same module instance) writes the first run's entries
 * into its own record as well. Each test imports one script module once, calls its `run()` for
 * two records of the same shape (no module reset between the two calls) and compares the logs.
 * Cron runs start a fresh process per run, so only in-process callers (seed, tests) see it.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { DataExportStatus } from "../../support/factories";
import { geocoderConfig } from "../../support/geocoder";
import { clearExportsDir } from "../xlsx-export/helpers";
import {
  hereStub,
  prepareImport as prepareLocationImport,
  seedLocationTaxonomies,
} from "../location-import/helpers";
import { startTestApi } from "../../support/api";
import { CSV_HEADER, csvRow, prepareImportFromText } from "./helpers";

type Run = (argv?: string[]) => Promise<unknown>;

/**
 * Imports `loader`'s module once (fresh registry, optional config and env) and calls its
 * `run()` once per argv, in order, without resetting the module in between. Process listeners
 * the module registers are removed afterwards, like `runScript` does.
 */
async function runInOneModule(
  loader: () => Promise<{ run: Run }>,
  argvs: string[][],
  opts: {
    config?: Record<string, unknown>;
    env?: Record<string, string>;
  } = {}
): Promise<void> {
  const watched = ["uncaughtException", "unhandledRejection", "exit"] as const;
  const before = new Map(
    watched.map((e) => [e, new Set(process.listeners(e as any))])
  );
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(opts.env ?? {})) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  try {
    vi.resetModules();
    if (opts.config) {
      const config = await import("../../../src/config");
      config.updateApiConfig(opts.config as any);
    }
    const mod = await loader();
    for (const argv of argvs) await mod.run(argv);
  } finally {
    vi.resetModules();
    for (const e of watched)
      for (const l of process.listeners(e as any))
        if (!before.get(e)!.has(l)) process.removeListener(e as any, l as any);
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** The run's first record must have logged something, or the comparison proves nothing. */
function requireLog(log: unknown[], what: string): void {
  if (log.length === 0) throw new Error(`setup: ${what} wrote no log entries`);
}

describe("processing scripts: a second in-process run", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("[BUG] KB-19101 a second in-process run of the event import writes only its own log entries", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const csv = (id: string) =>
      [CSV_HEADER, csvRow({ id, de: `Titel ${id}` })].join("\n");
    const a = await prepareImportFromText({ csv: csv("log-a"), as: editor });
    const b = await prepareImportFromText({ csv: csv("log-b"), as: editor });

    await runInOneModule(
      () => import("../../../src/scripts/processEventDataImportFile") as any,
      [[`--importId=${a.importId}`], [`--importId=${b.importId}`]]
    );

    const first = await testDb().dataImport.findUnique({
      where: { id: a.importId },
    });
    const second = await testDb().dataImport.findUnique({
      where: { id: b.importId },
    });
    requireLog(first?.log as unknown[], "the first event import");
    expect((second?.log as unknown[]).length).toBe(
      (first?.log as unknown[]).length
    );
  });

  it("[BUG] KB-19102 a second in-process run of the location import writes only its own log entries", async () => {
    const stub = await hereStub();
    await seedLocationTaxonomies();
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const a = await prepareLocationImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });
    const b = await prepareLocationImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    await runInOneModule(
      () => import("../../../src/scripts/processLocationDataImportFile") as any,
      [[`--importId=${a.importId}`], [`--importId=${b.importId}`]],
      {
        config: {
          ...geocoderConfig(stub),
          geoCodingProvider: { autocomplete: "here", import: "here" },
          geoCodingThrottle: 0,
        },
        env: { HERE_API_KEY: "stub-key" },
      }
    );

    const first = await testDb().dataImport.findUnique({
      where: { id: a.importId },
    });
    const second = await testDb().dataImport.findUnique({
      where: { id: b.importId },
    });
    requireLog(first?.log as unknown[], "the first location import");
    expect((second?.log as unknown[]).length).toBe(
      (first?.log as unknown[]).length
    );
  });

  it("[BUG] KB-19103 a second in-process run of the event export writes only its own log entries", async () => {
    const f = getFactories();
    await f.event({ title: "Export Log" });
    const mk = () =>
      f.dataExport({
        type: "event",
        status: DataExportStatus.PROCESS,
        meta: {},
      });
    const a = await mk();
    const b = await mk();

    await runInOneModule(
      () => import("../../../src/scripts/processEventDataExportFile") as any,
      [[`--exportId=${a.id}`], [`--exportId=${b.id}`]]
    );

    const first = await testDb().dataExport.findUnique({ where: { id: a.id } });
    const second = await testDb().dataExport.findUnique({
      where: { id: b.id },
    });
    requireLog(first?.log as unknown[], "the first event export");
    expect((second?.log as unknown[]).length).toBe(
      (first?.log as unknown[]).length
    );
  });

  it("[BUG] KB-19104 a second in-process run of the location export writes only its own log entries", async () => {
    await seedLocationTaxonomies();
    const f = getFactories();
    await f.location({ title: "Export Log" });
    const mk = () =>
      f.dataExport({
        type: "location",
        status: DataExportStatus.PROCESS,
        meta: {},
      });
    const a = await mk();
    const b = await mk();

    await runInOneModule(
      () => import("../../../src/scripts/processLocationDataExportFile") as any,
      [[`--exportId=${a.id}`], [`--exportId=${b.id}`]]
    );

    const first = await testDb().dataExport.findUnique({ where: { id: a.id } });
    const second = await testDb().dataExport.findUnique({
      where: { id: b.id },
    });
    requireLog(first?.log as unknown[], "the first location export");
    expect((second?.log as unknown[]).length).toBe(
      (first?.log as unknown[]).length
    );
  });
});
