/**
 * WP3 helpers for the berlin.de sync suites (not a test file).
 *
 *   freezeAt("08:00");                         // Date only, recordedAt day, Berlin wall time
 *   const owner = await importOwner();         // editor with ownsEventImports
 *   await sync(feedObject);                    // fixture server + run(); rethrows if run() rejects
 *   const r = await syncSettled({ status: 500 });  // never throws: { outcome, error, requests }
 *   const before = await snapshot(); …; expect(await snapshot()).toEqual(before);
 *
 * The clock: plan Appendix C freezes `Date` at the recordedAt day 08:00 Berlin.
 * Several recorded events have `event_last_mod` later that day, so tests that
 * depend on the skip logic set `event_last_mod` explicitly (variants.setLastMod).
 */
import hash from "object-hash";
import { readFileSync, existsSync, statSync } from "node:fs";
import { testDb } from "../../support/db";
import { getFactories } from "../../support/db";
import {
  loadBerlinBase,
  loadBerlinIndex,
  loadBerlinMeta,
  startFixtureServer,
  type FixtureResponse,
} from "../../support/fixture-server";
import { runScript } from "../../support/scripts";
import { berlin, freezeDate, toBerlinDay } from "../../support/time";
import { sandboxPath } from "../../support/sandbox";
import type { BerlinFeed } from "../../fixtures/berlin-de/variants";

/** One termin of a feed event, as the berlin.de feed names its fields. */
export interface FeedTermin {
  tag_von: string;
  uhrzeit_von: string;
  [field: string]: unknown;
}

/** The parts of a feed event the sync tests read. */
export interface FeedEvent {
  event_id: number;
  event_veranstaltungsort_id: number;
  termine: Record<string, FeedTermin>;
}

/** The berlin.de event id the sync stored in an imported event's meta. */
export const feedEventId = (e: { meta: unknown }): number =>
  (e.meta as { event: { event_id: number } }).event.event_id;

/** The `lastUpdate` the sync stored in an imported event's meta. */
export const lastUpdateOf = (e: { meta: unknown }): string | undefined =>
  (e.meta as { lastUpdate?: string }).lastUpdate;

export const META = loadBerlinMeta() as { recordedAt: string };
/** Recorded day in Berlin, "YYYY-MM-DD". */
export const DAY: string = toBerlinDay(new Date(META.recordedAt));
/** Recorded day at a Berlin wall time ("HH:MM"). */
export const at = (time: string): Date => berlin(`${DAY} ${time}`);
export const freezeAt = (time = "08:00"): Date => {
  const d = at(time);
  freezeDate(d);
  return d;
};

const INDEX = loadBerlinIndex();
/** event_id of a recorded role (index.json). */
export const role = (name: string): number => {
  const v = INDEX[name];
  if (typeof v !== "number")
    throw new Error(`index.json: role ${name} is not a single event`);
  return v;
};

export const base = (): BerlinFeed => loadBerlinBase() as BerlinFeed;

/** importedEventHash exactly as the script computes it (`object-hash({ id: event_id })`). */
export const eventHash = (eventId: number | string): string =>
  hash({ id: eventId });

/** The default import owner (Appendix C setup). */
export const importOwner = (role: "editor" | "administrator" = "editor") =>
  getFactories().user({
    role,
    ownsEventImports: true,
    email: `import-${role}@test.local`,
  });

export interface SyncResult {
  outcome: "resolved" | "rejected";
  error?: unknown;
  requests: {
    method: string;
    path: string;
    headers: Record<string, unknown>;
  }[];
}

type FeedInput =
  | BerlinFeed
  | { response: FixtureResponse }
  | { sequence: FixtureResponse[] }
  | { url: string };

/** Run the sync once against `input`; never throws (outcome tells how run() settled). */
export async function syncSettled(
  input: FeedInput,
  env: Record<string, string | undefined> = {}
): Promise<SyncResult> {
  let url: string;
  let close = async (): Promise<void> => undefined;
  let requests: SyncResult["requests"] = [];
  if ("url" in input && typeof input.url === "string") {
    url = input.url;
  } else {
    const server =
      "sequence" in input
        ? await startFixtureServer((input.sequence as FixtureResponse[])[0])
        : await startFixtureServer(
            "response" in input
              ? (input.response as FixtureResponse)
              : { body: input }
          );
    if ("sequence" in input)
      server.respondSequence(input.sequence as FixtureResponse[]);
    url = server.url;
    requests = server.requests;
    close = () => server.close();
  }
  try {
    await runScript("import.berlin.de.calendar", [], {
      config: { eventDataImportUrl: url },
      env,
    });
    return { outcome: "resolved", requests };
  } catch (error) {
    return { outcome: "rejected", error, requests };
  } finally {
    await close();
  }
}

/** Run the sync once; rejects like run() does. */
export async function sync(
  input: FeedInput,
  env: Record<string, string | undefined> = {}
): Promise<SyncResult> {
  const r = await syncSettled(input, env);
  if (r.outcome === "rejected") throw r.error;
  return r;
}

/* ---------------------------------------------------------------- DB reads */

export async function events() {
  return testDb().event.findMany({
    orderBy: { id: "asc" },
    include: {
      dates: { orderBy: [{ date: "asc" }, { begin: "asc" }] },
      terms: { orderBy: { id: "asc" } },
      locations: { orderBy: { id: "asc" } },
    },
  });
}
export type DbEvent = Awaited<ReturnType<typeof events>>[number];

/** The DB event imported from berlin.de event `id` (matched on meta.event.event_id, type-insensitive). */
export async function eventFor(
  id: number | string
): Promise<DbEvent | undefined> {
  const all = await events();
  const hits = all.filter(
    (e) =>
      String(
        (e.meta as { event?: { event_id?: number } } | null)?.event?.event_id
      ) === String(id)
  );
  if (hits.length > 1)
    throw new Error(
      `more than one DB event for berlin.de id ${id}: ${hits.map((h) => h.id)}`
    );
  return hits[0];
}

export const importRows = () =>
  testDb().dataImport.findMany({ orderBy: { id: "asc" } });

export const asStrings = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String) : [];

/** Everything a failing run must not touch: events (with dates, terms, locations), terms, locations. */
export async function snapshot() {
  const db = testDb();
  return {
    events: await events(),
    terms: await db.term.findMany({ orderBy: { id: "asc" } }),
    locations: await db.location.findMany({ orderBy: { id: "asc" } }),
  };
}

/** Pre-seed: two events still managed by the import, one taken over, one manual. */
export async function seedMixedEvents() {
  const f = getFactories();
  const imported = [
    await f.event({
      title: "Importiert A",
      isImported: true,
      importedEventHash: eventHash(9000901),
    }),
    await f.event({
      title: "Importiert B",
      isImported: true,
      importedEventHash: eventHash(9000902),
    }),
  ];
  const takenOver = await f.event({
    title: "Übernommen",
    isImported: false,
    importedEventHash: eventHash(9000903),
  });
  const manual = await f.event({ title: "Manuell" });
  return { imported, takenOver, manual };
}

/* ---------------------------------------------------------------- logs */

export const errorLogPath = () => sandboxPath("logs", "error.log");

export const errorLogSize = (): number =>
  existsSync(errorLogPath()) ? statSync(errorLogPath()).size : 0;

/** Poll the part of logs/error.log written after `offset` until it matches (winston writes async). */
export async function waitForErrorLog(
  offset: number,
  re: RegExp,
  timeoutMs = 3000
): Promise<string> {
  // performance.now(): Date is frozen in these tests
  const until = performance.now() + timeoutMs;
  let text = "";
  for (;;) {
    text = existsSync(errorLogPath())
      ? readFileSync(errorLogPath()).subarray(offset).toString("utf8")
      : "";
    if (re.test(text) || performance.now() > until) return text;
    await new Promise((ok) => setTimeout(ok, 50));
  }
}
