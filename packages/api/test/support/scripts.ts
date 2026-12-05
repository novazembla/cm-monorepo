/**
 * Run a CLI script in-process through its exported `run()` (seams A1–A4),
 * with fresh module state per call (vi.resetModules + dynamic import), so the
 * scripts' module-level arrays/caches never leak between runs.
 *
 *   await runScript("processEventDataImportFile", ["--importId=7"]);
 *   await runScript("processEventDataExportFile", [`--exportId=${id}`]);
 *   await runScript("import.berlin.de.calendar", [], {
 *     config: { eventDataImportUrl: feed.url },   // updateApiConfig on the fresh config module, before the script loads
 *     env: { CALENDAR_UPDATE_ALL: "1" },           // set for the run, restored afterwards
 *   });
 *   await expect(runScript("processEventDataExportFile", [])).rejects.toThrow(/exportId/);
 *   await runScript("processLocationDataImportFile", [`--importId=${id}`], { config: geocoder.apiConfig });  // N5
 *   await runScript("generateSitemaps");      // N1 – writes <sandbox>/public/sitemap/
 *   await runScript("dbConvertImages");       // N3 – converts up to 10 UPLOADED images
 *   await runScript("settings.homepage.highlights.clear");   // homepage highlights clean-up (no argv)
 *   await runScript("dev-seed", ["--reset"]); // dev seed src/db/seed/dev/index.ts (empties the DB first)
 * generateSitemaps, dbConvertImages and the other job scripts reject when the run failed (the CLI exits 1).
 *
 * The promise settles like `run()`: it rejects when the CLI would exit 1
 * (the CLI wrapper exits 0 when run() resolves, 1 when it rejects).
 * Never spawns a process and never calls startApi().
 * The module registry is reset before AND after each run: config passed in `config` never
 * leaks into later imports of the test file.
 * Process listeners the fresh modules register (winston handleExceptions, the
 * scripts' unhandledRejection handler) are removed after each run, so repeated
 * runs do not pile up listeners.
 */
import { vi } from "vitest";
import type { ApiConfigOverwrite } from "../../src/config";

export type ScriptName =
  | "import.berlin.de.calendar"
  | "processEventDataImportFile"
  | "processEventDataExportFile"
  | "processLocationDataImportFile" // seam N5
  | "processLocationDataExportFile"
  | "generateSitemaps" // seam N1 (no argv)
  | "dbConvertImages" // seam N3 (no argv)
  | "settings.homepage.highlights.clear" // no argv
  | "dev-seed"; // dev seed src/db/seed/dev/index.ts, argv ["--reset", "--skip-image-conversion"?]

type ScriptModule = { run: (argv?: string[]) => Promise<unknown> };
// the scripts' run() signatures differ; the runner calls them with argv or none
const asScript = (loaded: Promise<unknown>) => loaded as Promise<ScriptModule>;

const loaders: Record<ScriptName, () => Promise<ScriptModule>> = {
  "import.berlin.de.calendar": () =>
    asScript(import("../../src/scripts/import.berlin.de.calendar")),
  processEventDataImportFile: () =>
    asScript(import("../../src/scripts/processEventDataImportFile")),
  processEventDataExportFile: () =>
    asScript(import("../../src/scripts/processEventDataExportFile")),
  processLocationDataImportFile: () =>
    asScript(import("../../src/scripts/processLocationDataImportFile")),
  processLocationDataExportFile: () =>
    asScript(import("../../src/scripts/processLocationDataExportFile")),
  generateSitemaps: () =>
    asScript(import("../../src/scripts/generateSitemaps")),
  dbConvertImages: () => asScript(import("../../src/scripts/dbConvertImages")),
  "settings.homepage.highlights.clear": () =>
    asScript(import("../../src/scripts/settings.homepage.highlights.clear")),
  "dev-seed": () => asScript(import("../../src/db/seed/dev/index")),
};

export interface RunScriptOptions {
  /** ApiConfigOverwrite applied with updateApiConfig before the script module is imported. */
  config?: Record<string, unknown>;
  /** process.env values for the duration of the run (undefined deletes). */
  env?: Record<string, string | undefined>;
}

export async function runScript(
  name: ScriptName,
  argv: string[] = [],
  opts: RunScriptOptions = {}
): Promise<unknown> {
  const loader = loaders[name];
  if (!loader) throw new Error(`runScript: unknown script "${name}"`);

  const watched = [
    "uncaughtException",
    "unhandledRejection",
    "rejectionHandled",
    "exit",
    "beforeExit",
  ] as const;
  const listenersBefore = new Map(
    watched.map((e) => [e, new Set(process.listeners(e))])
  );
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(opts.env ?? {})) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    vi.resetModules();
    if (opts.config) {
      const config = await import("../../src/config");
      config.updateApiConfig(opts.config as unknown as ApiConfigOverwrite);
    }
    const mod = await loader();
    if (typeof mod.run !== "function")
      throw new Error(
        `runScript: ${name} exports no run() (seam A2–A4 missing?)`
      );
    return name === "import.berlin.de.calendar" ||
      name === "generateSitemaps" ||
      name === "dbConvertImages" ||
      name === "settings.homepage.highlights.clear"
      ? await mod.run()
      : await mod.run(argv);
  } finally {
    // drop the run's module instances (incl. its config overrides) so a later import() in the
    // test does not pick up e.g. a db.url injected for this run
    vi.resetModules();
    for (const e of watched) {
      for (const l of process.listeners(e)) {
        if (!listenersBefore.get(e)?.has(l)) process.removeListener(e, l);
      }
    }
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}
