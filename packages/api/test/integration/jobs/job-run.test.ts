/**
 * The job scripts share their run skeleton (`scripts/lib/jobRun.ts`, `scripts/lib/importRun.ts`):
 * one table per rule, one row per script. A row that is not listed has no copy of the rule.
 *
 * Setup problems throw plain Errors, never expect failures.
 */
import { existsSync, mkdtempSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dataImportDeleteMutationGQL } from "@culturemap/core";
import { startTestApi, type Session } from "../../support/api";
import {
  getBaseline,
  getFactories,
  sql,
  testDb,
  testDbUrl,
} from "../../support/db";
import { geocoderConfig } from "../../support/geocoder";
import { refusedUrl, startFixtureServer } from "../../support/fixture-server";
import { runScript } from "../../support/scripts";
import { listSandboxFiles, sandboxDir } from "../../support/sandbox";
import {
  dropSection,
  pick,
  setLastMod,
  variant,
} from "../../fixtures/berlin-de/variants";
import {
  at,
  base as berlinBase,
  freezeAt,
  importOwner,
  importRows,
  role,
  syncSettled,
} from "../berlin-de/sync-helpers";
import * as ev from "../csv-import/helpers";
import * as lo from "../location-import/helpers";
import * as xl from "../xlsx-export/helpers";
import * as le from "../location-export/helpers";
import {
  CSV_HEADER,
  csvRow,
  DataExportStatus,
  DataImportStatus,
  FALLBACK_MS,
  prepareImportFromText,
  settlesWithin,
} from "../import-export-r2/helpers";
import { expectFound } from "../../support/graphql-result";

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
    watched.map((e) => [e, new Set(process.listeners(e as "exit"))])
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
      config.updateApiConfig(
        opts.config as unknown as Parameters<typeof config.updateApiConfig>[0]
      );
    }
    const mod = await loader();
    for (const argv of argvs) await mod.run(argv);
  } finally {
    vi.resetModules();
    for (const e of watched)
      for (const l of process.listeners(e as "exit"))
        if (!expectFound(before.get(e), "before.get(e)").has(l))
          process.removeListener(e as "exit", l);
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

const importRowOf = (id: number) =>
  testDb().dataImport.findUnique({ where: { id } });
const exportRowOf = (id: number) =>
  testDb().dataExport.findUnique({ where: { id } });
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? (v as unknown[]).map(String) : [];

beforeEach(() => {
  xl.clearExportsDir();
});
afterAll(() => {
  xl.clearExportsDir();
});

// ---------------------------------------------------------------------------------------
// A1 – a second in-process run starts with empty log, warnings and errors
// ---------------------------------------------------------------------------------------

interface LogRow {
  label: string;
  /** Runs two records of the same shape in one module instance; returns their stored logs. */
  run: () => Promise<{ first: unknown[]; second: unknown[] }>;
}

const importLogs = async (a: number, b: number) => ({
  first: (await importRowOf(a))?.log as unknown[],
  second: (await importRowOf(b))?.log as unknown[],
});
const exportLogs = async (a: number, b: number) => ({
  first: (await exportRowOf(a))?.log as unknown[],
  second: (await exportRowOf(b))?.log as unknown[],
});

const LOG_ROWS: LogRow[] = [
  {
    label: "event import",
    run: async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const csv = (id: string) =>
        [CSV_HEADER, csvRow({ id, de: `Titel ${id}` })].join("\n");
      const a = await prepareImportFromText({ csv: csv("log-a"), as: editor });
      const b = await prepareImportFromText({ csv: csv("log-b"), as: editor });
      await runInOneModule(
        () =>
          import(
            "../../../src/scripts/processEventDataImportFile"
          ) as unknown as Promise<{ run: Run }>,
        [[`--importId=${a.importId}`], [`--importId=${b.importId}`]]
      );
      return importLogs(a.importId, b.importId);
    },
  },
  {
    label: "location import",
    run: async () => {
      const stub = await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const a = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      const b = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      await runInOneModule(
        () =>
          import(
            "../../../src/scripts/processLocationDataImportFile"
          ) as unknown as Promise<{ run: Run }>,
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
      return importLogs(a.importId, b.importId);
    },
  },
  {
    label: "event export",
    run: async () => {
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
        () =>
          import(
            "../../../src/scripts/processEventDataExportFile"
          ) as unknown as Promise<{ run: Run }>,
        [[`--exportId=${a.id}`], [`--exportId=${b.id}`]]
      );
      return exportLogs(a.id, b.id);
    },
  },
  {
    label: "location export",
    run: async () => {
      await lo.seedLocationTaxonomies();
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
        () =>
          import(
            "../../../src/scripts/processLocationDataExportFile"
          ) as unknown as Promise<{ run: Run }>,
        [[`--exportId=${a.id}`], [`--exportId=${b.id}`]]
      );
      return exportLogs(a.id, b.id);
    },
  },
  {
    label: "berlin.de sync",
    run: async () => {
      await importOwner();
      freezeAt("08:00");
      const feed = variant(
        berlinBase(),
        pick([role("paid")]),
        dropSection("kategorien"),
        dropSection("barrierefreiheit"),
        setLastMod("all", at("07:00"))
      );
      const server = await startFixtureServer({ body: feed });
      try {
        await runInOneModule(
          () =>
            import(
              "../../../src/scripts/import.berlin.de.calendar"
            ) as unknown as Promise<{ run: Run }>,
          [[], []],
          { config: { eventDataImportUrl: server.url } }
        );
      } finally {
        await server.close();
      }
      const rows = await importRows();
      return {
        first: (rows[0]?.log as unknown[]) ?? [],
        second: (rows[1]?.log as unknown[]) ?? [],
      };
    },
  },
];

describe("per-run state", () => {
  it.each(LOG_ROWS)(
    "a second in-process run of the $label writes only its own log entries",
    async (row) => {
      const { first, second } = await row.run();

      requireLog(first, `the first ${row.label}`);
      expect(second.length).toBe(first.length);
    }
  );
});

// ---------------------------------------------------------------------------------------
// A2, A3 – a run on an import that may not run is refused and writes nothing
// ---------------------------------------------------------------------------------------

interface RefusalRow {
  label: string;
  /** Seeds an import (not a fresh PROCESS one) and returns its id. */
  seed: (status: number) => Promise<number>;
  run: (importId: number) => Promise<{ ok: boolean; error?: unknown }>;
}

const REFUSAL_ROWS: RefusalRow[] = [
  {
    label: "event import",
    seed: async (status) =>
      (
        await ev.seedImport({
          csv: "events-en-basic.csv",
          ownerId: getBaseline().users.editor.id,
          status,
        })
      ).importId,
    run: (id) => ev.runImportSettled(id),
  },
  {
    label: "location import",
    seed: async (status) => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      return (
        await lo.seedImport({
          csv: "locations-en-basic.csv",
          ownerId: getBaseline().users.editor.id,
          status,
        })
      ).importId;
    },
    run: (id) => lo.runImportSettled(id),
  },
];

describe("refused run: status", () => {
  it.each(REFUSAL_ROWS)(
    "$label: a run on an import that is not in PROCESS leaves its status unchanged and rejects",
    async (row) => {
      const importId = await row.seed(DataImportStatus.PROCESSING);

      const res = await row.run(importId);

      expect({
        rejected: !res.ok,
        status: (await importRowOf(importId))?.status,
      }).toEqual({ rejected: true, status: DataImportStatus.PROCESSING });
    }
  );
});

describe("refused run: log", () => {
  it.each(
    REFUSAL_ROWS.map((r) =>
      r.label === "location import"
        ? { ...r, label: "location import (L-CSV15)" }
        : r
    )
  )(
    "$label: a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched",
    async (row) => {
      const importId = await row.seed(DataImportStatus.PROCESSED);
      await testDb().dataImport.update({
        where: { id: importId },
        data: {
          log: ["Import done: processed 3 rows"],
          warnings: ["an earlier warning"],
          errors: [],
        },
      });

      const res = await row.run(importId);
      if (res.ok) throw new Error("setup: the run was not refused");

      const after = await importRowOf(importId);
      expect({
        log: after?.log,
        warnings: after?.warnings,
        errors: after?.errors,
      }).toEqual({
        log: ["Import done: processed 3 rows"],
        warnings: ["an earlier warning"],
        errors: [],
      });
    }
  );
});

// ---------------------------------------------------------------------------------------
// A4 – a failed import ends in ERROR with a message and run() rejects
// ---------------------------------------------------------------------------------------

interface FailedImportRow {
  label: string;
  /** Seeds an import that fails inside the run. */
  seed: () => Promise<number>;
  run: (importId: number) => Promise<{ ok: boolean; error?: unknown }>;
  records: () => Promise<number>;
  error: RegExp;
}

const FAILED_IMPORT_ROWS: FailedImportRow[] = [
  {
    label: "event import, file missing on disk",
    seed: async () => {
      const editor = await (await ev.api()).loginAs("editor");
      const prepared = await ev.prepareImport({
        csv: "events-en-basic.csv",
        as: editor,
      });
      if (!prepared.filePath)
        throw new Error("setup: uploaded file has no originalFilePath");
      unlinkSync(prepared.filePath);
      return prepared.importId;
    },
    run: (id) => ev.runImportSettled(id),
    records: () => testDb().event.count(),
    error: /ENOENT|no such file/,
  },
  {
    label: "event import, empty mapping",
    seed: async () =>
      (
        await ev.seedImport({
          csv: "events-en-basic.csv",
          ownerId: getBaseline().users.editor.id,
          mapping: [],
        })
      ).importId,
    run: (id) => ev.runImportSettled(id),
    records: () => testDb().event.count(),
    error: /mapping could not be retrieved/,
  },
  {
    label: "location import, empty mapping",
    seed: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      return (
        await lo.seedImport({
          csv: "locations-en-basic.csv",
          ownerId: getBaseline().users.editor.id,
          mapping: [],
        })
      ).importId;
    },
    run: (id) => lo.runImportSettled(id),
    records: () => testDb().location.count(),
    error: /mapping could not be retrieved/,
  },
  {
    label: "location import, file missing on disk",
    seed: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const seeded = await lo.seedImport({
        csv: "locations-en-basic.csv",
        ownerId: getBaseline().users.editor.id,
      });
      unlinkSync(seeded.filePath);
      return seeded.importId;
    },
    run: (id) => lo.runImportSettled(id),
    records: () => testDb().location.count(),
    error: /ENOENT|no such file/,
  },
];

describe("failed import rejects", () => {
  it.each(FAILED_IMPORT_ROWS)(
    "$label: the import ends in ERROR with a message and run() rejects (CLI exit 1)",
    async (row) => {
      const importId = await row.seed();

      const outcome = await row.run(importId);

      const after = await importRowOf(importId);
      expect({
        status: after?.status,
        message: row.error.test(strings(after?.errors).join("\n")),
        records: await row.records(),
        rejected: !outcome.ok,
      }).toEqual({
        status: DataImportStatus.ERROR,
        message: true,
        records: 0,
        rejected: true,
      });
    }
  );
});

// ---------------------------------------------------------------------------------------
// a failed run of the other job scripts rejects (the CLI exits non-zero)
// ---------------------------------------------------------------------------------------

interface FailedRunRow {
  label: string;
  /** Makes the run fail; returns how run() settled and what the run left in the DB. */
  run: () => Promise<{ outcome: "resolved" | "rejected"; stored: unknown }>;
  /** What the failed run may have stored. */
  stored: unknown;
}

const deadDbUrl = async () =>
  `postgresql://cm:cm@${new URL(await refusedUrl()).host}/cm_test_dead`;

/** Runs a script against a refused database; the run cannot read anything. */
const settleOnDeadDb = async (
  name:
    | "settings.homepage.highlights.clear"
    | "generateSitemaps"
    | "dbConvertImages"
) => ({
  outcome: await runScript(name, [], {
    config: { db: { url: await deadDbUrl() } },
  }).then(
    () => "resolved" as const,
    () => "rejected" as const
  ),
  stored: null,
});

/** The berlin.de sync against a failing feed; the DataImport rows it wrote. */
const berlinFailure =
  (input: () => Promise<Parameters<typeof syncSettled>[0]>) => async () => {
    freezeAt("08:00");
    await importOwner();
    const r = await syncSettled(await input());
    return {
      outcome: r.outcome,
      stored: (await importRows()).map((row) => row.status),
    };
  };

const FAILED_RUN_ROWS: FailedRunRow[] = [
  {
    label: "berlin.de sync, HTTP 500 after retries",
    run: berlinFailure(async () => ({
      response: { status: 500, body: { error: "server" } },
    })),
    stored: [DataImportStatus.ERROR],
  },
  {
    label: "berlin.de sync, HTTP 404",
    run: berlinFailure(async () => ({
      response: { status: 404, raw: "Not Found", contentType: "text/plain" },
    })),
    stored: [DataImportStatus.ERROR],
  },
  {
    label: "berlin.de sync, connection refused",
    run: berlinFailure(async () => ({ url: await refusedUrl() })),
    stored: [DataImportStatus.ERROR],
  },
  {
    label: "berlin.de sync, no import owner",
    run: async () => {
      freezeAt("08:00");
      const r = await syncSettled({
        response: { body: variant(berlinBase(), pick([role("paid")])) },
      });
      return {
        outcome: r.outcome,
        stored: (await testDb().event.count()) + (await importRows()).length,
      };
    },
    stored: 0,
  },
  {
    label: "highlights script, setting unreadable",
    run: () => settleOnDeadDb("settings.homepage.highlights.clear"),
    stored: null,
  },
  {
    label: "sitemap generation, database unreadable",
    run: () => settleOnDeadDb("generateSitemaps"),
    stored: null,
  },
  {
    label: "image conversion, database unreadable",
    run: () => settleOnDeadDb("dbConvertImages"),
    stored: null,
  },
];

describe("failed run rejects", () => {
  it.each(FAILED_RUN_ROWS)(
    "$label: run() rejects (CLI exit 1) and the run leaves only what it is meant to",
    async (row) => {
      const res = await row.run();

      expect(res).toEqual({ outcome: "rejected", stored: row.stored });
    },
    30_000
  );
});

// ---------------------------------------------------------------------------------------
// A5 – an import stays PROCESSING while a later row is in progress
// ---------------------------------------------------------------------------------------

interface MidRunRow {
  label: string;
  type: "event" | "location";
  /** Starts a run that is held inside row 2; `release` lets it go, `finish` ends the run. */
  start: (editor: Session) => Promise<{
    importId: number;
    release: () => Promise<void>;
    finish: () => Promise<void>;
  }>;
}

const MID_RUN_ROWS: MidRunRow[] = [
  {
    label: "event import (row 2 held on a locked event)",
    type: "event",
    start: async (editor) => {
      const existing = await getFactories().event({
        title: "Locked event",
        importedEventHash: ev.csvEventHash("r2-d14-b"),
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

      const run = ev.runImportSettled(prepared.importId);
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
        if (
          (await testDb().event.count({
            where: { title_en: "Erste Zeile" },
          })) !== 1
        )
          throw new Error("setup: row 1 is not done while row 2 is held");
      } catch (err) {
        await unlock();
        await run;
        throw err;
      }
      return {
        importId: prepared.importId,
        release: unlock,
        finish: async () => {
          await unlock();
          await run;
        },
      };
    },
  },
  {
    label: "location import (row 2 held in geocoding, L-CSV14)",
    type: "location",
    start: async (editor) => {
      const here = await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const { importId } = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      const row1 = here.hold();
      const row2 = here.hold();
      const run = lo.runImport(importId).catch(() => undefined);
      const release = async () => {
        row1.release();
        row2.release();
      };
      try {
        await row1.reached;
        row1.release();
        await row2.reached;
        if ((await testDb().location.count()) !== 1)
          throw new Error("setup: row 1 is not done while row 2 is held");
      } catch (err) {
        await release();
        await run;
        throw err;
      }
      return {
        importId,
        release,
        finish: async () => {
          await release();
          await run;
        },
      };
    },
  },
];

describe("status during a run", () => {
  it.each(MID_RUN_ROWS)(
    "$label: while a later row is in progress the import is PROCESSING and dataImportDelete is refused; the import stays",
    async (row) => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const held = await row.start(editor);
      try {
        const statusMidRun = (await importRowOf(held.importId))?.status;
        const delCall = api.gql<{ dataImportDelete: { result: boolean } }>(
          dataImportDeleteMutationGQL,
          { id: held.importId, type: row.type },
          { as: editor }
        );
        // a fix that makes the delete wait for the run (instead of refusing it) would block on the held row: bounded wait, then end the run
        if (!(await settlesWithin(delCall, FALLBACK_MS))) await held.release();
        const del = await delCall;

        expect({
          statusMidRun,
          deleteSucceeded: del.data?.dataImportDelete?.result === true,
          importStillThere: (await importRowOf(held.importId)) !== null,
        }).toEqual({
          statusMidRun: DataImportStatus.PROCESSING,
          deleteSucceeded: false,
          importStillThere: true,
        });
      } finally {
        await held.finish();
      }
    },
    30_000
  );
});

// ---------------------------------------------------------------------------------------
// A6 – the export directory is created
// ---------------------------------------------------------------------------------------

interface DirRow {
  label: string;
  /** What the run is expected to create, for the title. */
  created: string;
  /** Seeds the job and runs it with `baseDir` as the base directory. */
  run: (baseDir: string) => Promise<{ err: unknown; status?: number }>;
  /** The status the record of the job ends in (none for a job without record). */
  status?: number;
  /** How many output files the run wrote below `baseDir`. */
  written: (baseDir: string) => number;
}

const filesIn = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).length : 0;

const DIR_ROWS: DirRow[] = [
  {
    label: "event export",
    created: "export directory is created",
    status: DataExportStatus.PROCESSED,
    written: (baseDir) => filesIn(join(baseDir, "public/exports")),
    run: async (baseDir) => {
      await getFactories().event();
      const id = await xl.createExport({ as: "editor" });
      const err = await xl.runExport(id, { config: { baseDir } });
      return { err, status: (await xl.exportRow(id))?.status };
    },
  },
  {
    label: "location export",
    created: "export directory is created",
    status: DataExportStatus.PROCESSED,
    written: (baseDir) => filesIn(join(baseDir, "public/exports")),
    run: async (baseDir) => {
      await le.locationTaxonomies();
      const f = getFactories();
      await f.location({ title: "Exported place" });
      const exp = await f.dataExport({
        type: "location",
        status: DataExportStatus.PROCESS,
        meta: {},
      });
      const err = await le.runLocationExport(exp.id, { config: { baseDir } });
      return { err, status: (await le.exportRow(exp.id))?.status };
    },
  },
  {
    label: "sitemap generation",
    created: "sitemap directory is created",
    written: (baseDir) =>
      existsSync(join(baseDir, "public/sitemap/sitemap_index.xml")) ? 1 : 0,
    run: async (baseDir) => {
      const err = await runScript("generateSitemaps", [], {
        config: { baseDir },
      }).then(
        () => null,
        (e: unknown) => e
      );
      return { err };
    },
  },
];

describe("output directory", () => {
  it.each(DIR_ROWS)(
    "$label succeeds when <baseDir>/public does not exist ($created)",
    async (row) => {
      const baseDir = mkdtempSync(join(sandboxDir(), "no-public-"));

      const res = await row.run(baseDir);

      expect({
        err: res.err,
        status: res.status,
        written: row.written(baseDir),
      }).toEqual({ err: null, status: row.status, written: 1 });
    }
  );
});

// ---------------------------------------------------------------------------------------
// A7 – a missing, partial or invalid taxMapping fails the run once, up front
// ---------------------------------------------------------------------------------------

/** Mentions the missing or invalid location mapping (setting key, mapping key or taxonomy name). */
const NAMES_MAPPING =
  /taxMapping|typeOfInstitution|targetAudience|typeOfOrganisation|type of institution|einrichtungsart|taxonomy mapping|taxonomie-zuordnung/i;
/** Mentions the unmapped type-of-institution key (mapping key or taxonomy name). */
const NAMES_TYPE_KEY = /typeOfInstitution|type of institution|einrichtungsart/i;
/** Mentions the unmapped type-of-agency key (mapping key or taxonomy name). */
const NAMES_AGENCY_KEY =
  /typeOfOrganisation|type of (?:agency|organi[sz]ation)|trägerart|traegerart/i;
/** Mentions the missing event-type mapping. */
const NAMES_EVENT_KEY = /event.?type|veranstaltungsart|taxMapping/i;
/** An absolute file path of the server (POSIX or Windows), e.g. a source file in a stack or Prisma message. */
const ABSOLUTE_PATH =
  /(?:^|[\s("'`])(?:\/(?:[\w.@-]+\/)+[\w.@-]+|[A-Za-z]:\\(?:[\w.@-]+\\)+[\w.@-]+)/m;

interface MappingRow {
  label: string;
  /** Sets the case up, runs the script once and says where the outcome is stored. */
  run: () => Promise<{
    kind: "import" | "export";
    id: number;
    /** What the run must not have written. */
    written: () => Promise<number>;
  }>;
  names: RegExp[];
  /** Keys that are mapped correctly and must not be named. */
  notNamed?: RegExp[];
}

/** Mentions the correctly mapped target-audience key. */
const NAMES_AUDIENCE_KEY = /targetAudience|target audience|angebote für/i;

/** `taxMapping` as after a settings reset of the location keys: only the event-type mapping is left. */
const onlyEventTypeMapping = () =>
  getFactories().setting({
    key: "taxMapping",
    json: { eventType: String(getBaseline().eventType.taxonomyId) },
  });

const MAPPING_ROWS: MappingRow[] = [
  {
    label: "event import, no taxMapping, a row with a new event type",
    names: [NAMES_EVENT_KEY],
    run: async () => {
      await testDb().setting.deleteMany({ where: { key: "taxMapping" } });
      const editor = await (await ev.api()).loginAs("editor");
      const prepared = await ev.prepareImport({
        csv: "events-terms-new.csv",
        as: editor,
      });
      await ev.runImportSettled(prepared.importId);
      return {
        kind: "import",
        id: prepared.importId,
        written: async () =>
          (await testDb().event.count()) +
          (await testDb().term.count({ where: { name_de: "Lesung" } })),
      };
    },
  },
  {
    label: "event import, no taxMapping, rows with and without an event type",
    names: [NAMES_EVENT_KEY],
    run: async () => {
      await testDb().setting.deleteMany({ where: { key: "taxMapping" } });
      const editor = await (await startTestApi()).loginAs("editor");
      const prepared = await prepareImportFromText({
        csv: [
          CSV_HEADER,
          csvRow({ id: "r2-f18-a", de: "Ohne Art" }),
          csvRow({ id: "r2-f18-b", de: "Mit Art eins", type: "Konzert" }),
          csvRow({ id: "r2-f18-c", de: "Mit Art zwei", type: "Theater" }),
        ].join("\n"),
        as: editor,
      });
      await ev.runImportSettled(prepared.importId);
      return {
        kind: "import",
        id: prepared.importId,
        written: () => testDb().event.count(),
      };
    },
  },
  {
    label: "location import, location keys missing",
    names: [NAMES_MAPPING],
    run: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      await onlyEventTypeMapping();
      const editor = await (await lo.api()).loginAs("editor");
      const { importId } = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      await lo.runImportSettled(importId);
      return {
        kind: "import",
        id: importId,
        written: () => testDb().location.count(),
      };
    },
  },
  {
    label: "location import, only part of the location keys",
    names: [NAMES_TYPE_KEY, NAMES_AGENCY_KEY],
    notNamed: [NAMES_AUDIENCE_KEY],
    run: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const mapping = (
        await testDb().setting.findFirst({ where: { key: "taxMapping" } })
      )?.value as { json?: Record<string, string> } | null;
      if (!mapping?.json?.targetAudience || !mapping.json.eventType)
        throw new Error("setup: taxMapping not seeded");
      await getFactories().setting({
        key: "taxMapping",
        json: {
          eventType: mapping.json.eventType,
          targetAudience: mapping.json.targetAudience,
        },
      });
      const editor = await (await lo.api()).loginAs("editor");
      const { importId } = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      await lo.runImportSettled(importId);
      return {
        kind: "import",
        id: importId,
        written: () => testDb().location.count(),
      };
    },
  },
  {
    label: "location import, non-numeric value",
    names: [NAMES_MAPPING],
    run: async () => {
      await lo.hereStub();
      const seeded = await lo.seedLocationTaxonomies();
      if (!seeded.type.Museum) throw new Error("setup: no type taxonomy");
      const mapping = (
        await testDb().setting.findFirst({ where: { key: "taxMapping" } })
      )?.value as { json?: Record<string, string> } | null;
      if (!mapping?.json?.targetAudience)
        throw new Error("setup: taxMapping not seeded");
      await getFactories().setting({
        key: "taxMapping",
        json: { ...mapping.json, typeOfInstitution: "abc" },
      });
      const editor = await (await lo.api()).loginAs("editor");
      const { importId } = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      await lo.runImportSettled(importId);
      return {
        kind: "import",
        id: importId,
        written: () => testDb().location.count(),
      };
    },
  },
  ...[
    ["a number above the largest id", "3000000000"],
    ["a taxonomy that does not exist", "999999"],
  ].map(([what, value]) => ({
    label: `location import, ${what}`,
    names: [NAMES_TYPE_KEY],
    notNamed: [NAMES_AUDIENCE_KEY],
    run: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const mapping = (
        await testDb().setting.findFirst({ where: { key: "taxMapping" } })
      )?.value as { json?: Record<string, string> } | null;
      if (!mapping?.json?.targetAudience)
        throw new Error("setup: taxMapping not seeded");
      await getFactories().setting({
        key: "taxMapping",
        json: { ...mapping.json, typeOfInstitution: value },
      });
      const editor = await (await lo.api()).loginAs("editor");
      const { importId } = await lo.prepareImport({
        csv: "locations-en-basic.csv",
        as: editor,
      });
      await lo.runImportSettled(importId);
      return {
        kind: "import" as const,
        id: importId,
        written: () => testDb().location.count(),
      };
    },
  })),
  {
    label: "location export, location keys missing",
    names: [NAMES_MAPPING],
    run: async () => {
      const f = getFactories();
      const { type, audience, agency } = await le.locationTaxonomies();
      await f.location({
        title: "Haus mit Begriffen",
        terms: [type.terms[0].id, audience.terms[0].id, agency.terms[0].id],
      });
      await onlyEventTypeMapping();
      const id = await le.createLocationExport({ as: "editor" });
      await le.runLocationExport(id);
      return {
        kind: "export",
        id,
        written: async () =>
          listSandboxFiles("public/exports").length +
          ((await exportRowOf(id))?.fileId ? 1 : 0),
      };
    },
  },
  {
    label: "location export, only part of the location keys",
    names: [NAMES_TYPE_KEY, NAMES_AGENCY_KEY],
    notNamed: [NAMES_AUDIENCE_KEY],
    run: async () => {
      const f = getFactories();
      const { type, audience, agency } = await le.locationTaxonomies();
      await f.location({
        title: "Haus mit Begriffen",
        terms: [type.terms[0].id, audience.terms[0].id, agency.terms[0].id],
      });
      await f.setting({
        key: "taxMapping",
        json: {
          eventType: String(getBaseline().eventType.taxonomyId),
          targetAudience: String(audience.id),
        },
      });
      const id = await le.createLocationExport({ as: "editor" });
      await le.runLocationExport(id);
      return {
        kind: "export",
        id,
        written: async () =>
          listSandboxFiles("public/exports").length +
          ((await exportRowOf(id))?.fileId ? 1 : 0),
      };
    },
  },
  {
    label: "event export, eventType missing",
    names: [NAMES_EVENT_KEY],
    run: async () => {
      await getFactories().event({ title: "Jazz" });
      await testDb().setting.deleteMany({ where: { key: "taxMapping" } });
      const id = await xl.createExport({ as: "editor" });
      await xl.runExport(id);
      return {
        kind: "export",
        id,
        written: async () =>
          listSandboxFiles("public/exports").length +
          ((await exportRowOf(id))?.fileId ? 1 : 0),
      };
    },
  },
  {
    label: "berlin.de sync, eventType missing",
    names: [NAMES_EVENT_KEY],
    run: async () => {
      freezeAt("08:00");
      await importOwner();
      await testDb().setting.deleteMany({ where: { key: "taxMapping" } });
      await syncSettled({
        response: {
          body: variant(berlinBase(), pick([role("paid"), role("free")])),
        },
      });
      const rows = await importRows();
      return {
        kind: "import",
        id: rows[rows.length - 1]?.id ?? 0,
        written: async () =>
          (await testDb().event.count()) +
          (await testDb().term.count({
            where: { slug_de: { startsWith: "ecat-" } },
          })),
      };
    },
  },
];

describe("taxMapping checked up front", () => {
  it.each(MAPPING_ROWS)(
    "$label: the run fails once, up front, with one message naming the mapping; nothing is written",
    async (row) => {
      const ran = await row.run();

      const stored =
        ran.kind === "import"
          ? await importRowOf(ran.id)
          : await exportRowOf(ran.id);
      const errors = strings(stored?.errors);
      const text = errors.join("\n");
      expect({
        status: stored?.status,
        errorCount: errors.length,
        named: row.names.every((re) => re.test(text)),
        namesOther: (row.notNamed ?? []).some((re) => re.test(text)),
        serverPath: text.match(ABSOLUTE_PATH)?.[0]?.trim() ?? null,
        written: await ran.written(),
      }).toEqual({
        status:
          ran.kind === "import"
            ? DataImportStatus.ERROR
            : DataExportStatus.ERROR,
        errorCount: 1,
        named: true,
        namesOther: false,
        serverPath: null,
        written: 0,
      });
    }
  );
});
