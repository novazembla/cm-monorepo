/**
 * WP3 – berlin.de sync: empty feeds, HTTP failures, unusable bodies, missing import owner,
 * per-event failures (plan Appendix C: BD-c24–c24b, c27–c29b, c31, c35; owner decisions Q2, Q5, Q6, Q20).
 *
 * How run() is observed (Q6/Q20): the CLI wrapper exits 0 when run() resolves and 1 when it
 * rejects, so "the CLI exits non-zero" is asserted as "run() rejects" – only in the [BUG] tests
 * (BD-11, BD-12). The normal tests of the same situations assert DB state only and accept either
 * outcome of run(), so they stay green once BD-11/BD-12 are fixed.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { refusedUrl, type FixtureResponse } from "../../support/fixture-server";
import {
  dropSection,
  patchEvent,
  pick,
  setEvents,
  variant,
} from "../../fixtures/berlin-de/variants";
import {
  asStrings,
  base,
  errorLogSize,
  eventFor,
  events,
  freezeAt,
  importOwner,
  importRows,
  role,
  seedMixedEvents,
  snapshot,
  sync,
  syncSettled,
  waitForErrorLog,
} from "./sync-helpers";

const BERLIN_ERROR = /^import\.berlin\.de: /;
const OWNER_ERROR =
  /import\.berlin\.de: .*Konnte die KartenpunktautorIn nicht bestimmen/;

const unusableBodies: { name: string; response: () => FixtureResponse }[] = [
  {
    name: "HTML error page",
    response: () => ({
      raw: "<!DOCTYPE html><html><body><h1>Wartungsarbeiten</h1></body></html>",
      contentType: "text/html; charset=utf-8",
    }),
  },
  { name: "null", response: () => ({ raw: "null" }) },
  {
    name: "JSON without events",
    response: () => ({ body: variant(base(), dropSection("events")) }),
  },
];

const totalFailures: {
  name: string;
  input: () => Promise<Parameters<typeof syncSettled>[0]>;
}[] = [
  {
    name: "HTTP 500 after retries",
    input: async () => ({
      response: { status: 500, body: { error: "server" } },
    }),
  },
  {
    name: "HTTP 404",
    input: async () => ({
      response: { status: 404, raw: "Not Found", contentType: "text/plain" },
    }),
  },
  {
    name: "connection refused",
    input: async () => ({ url: await refusedUrl() }),
  },
];

describe("berlin.de sync – failures (import owner present)", () => {
  let owner: { id: number };

  beforeEach(async () => {
    freezeAt("08:00");
    owner = await importOwner();
  });

  it("BD-c24 a 2xx feed with events: {} deletes every isImported event; taken-over and manual events are untouched; the run ends PROCESSED without error (Q2)", async () => {
    const seeded = await seedMixedEvents();
    const keep = (await events()).filter((e) =>
      [seeded.takenOver.id, seeded.manual.id].includes(e.id)
    );

    await sync(variant(base(), setEvents({})));

    const after = await events();
    expect(after.map((e) => e.id)).toEqual(
      [seeded.takenOver.id, seeded.manual.id].sort((a, b) => a - b)
    );
    expect(after).toEqual(keep);
    const rows = await importRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(DataImportStatus.PROCESSED);
    expect(asStrings(rows[0].errors)).toEqual([]);
  });

  it("[BUG] BD-10 a 2xx feed with events: [] (PHP's empty map) is treated like events: {} – imported events deleted, others untouched, PROCESSED", async () => {
    const seeded = await seedMixedEvents();
    const keep = (await events()).filter((e) =>
      [seeded.takenOver.id, seeded.manual.id].includes(e.id)
    );

    await sync(variant(base(), setEvents([])));

    const after = await events();
    expect(after.map((e) => e.id)).toEqual(
      [seeded.takenOver.id, seeded.manual.id].sort((a, b) => a - b)
    );
    expect(after).toEqual(keep);
    const rows = await importRows();
    expect(rows.map((r) => r.status)).toEqual([DataImportStatus.PROCESSED]);
    expect(asStrings(rows[0].errors)).toEqual([]);
  });

  it.each([500, 503])(
    "BD-c27 HTTP %i on every attempt: 4 requests (retries), DataImport ERROR with an import.berlin.de error, nothing created, changed or deleted",
    async (status) => {
      await seedMixedEvents();
      const before = await snapshot();

      const r = await syncSettled({
        response: { status, body: { error: "unavailable" } },
      });

      expect(r.requests).toHaveLength(4);
      const rows = await importRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        status: DataImportStatus.ERROR,
        ownerId: owner.id,
      });
      expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
        true
      );
      expect(await snapshot()).toEqual(before);
    }
  );

  it("BD-c27b HTTP 429 on every attempt is retried: 4 requests (three retries), then DataImport ERROR with an import.berlin.de error, nothing created, changed or deleted", async () => {
    await seedMixedEvents();
    const before = await snapshot();

    const r = await syncSettled({
      response: { status: 429, raw: "error", contentType: "text/plain" },
    });

    expect(r.requests).toHaveLength(4);
    const rows = await importRows();
    expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
    expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
      true
    );
    expect(await snapshot()).toEqual(before);
  });

  it.each([404, 403])(
    "BD-c27b HTTP %i: the fetch fails, DataImport ERROR, nothing created, changed or deleted (never treated as an empty feed)",
    async (status) => {
      await seedMixedEvents();
      const before = await snapshot();

      const r = await syncSettled({
        response: { status, raw: "error", contentType: "text/plain" },
      });

      expect(r.requests.length).toBeGreaterThanOrEqual(1);
      const rows = await importRows();
      expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
      expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
        true
      );
      expect(await snapshot()).toEqual(before);
    }
  );

  it.each(unusableBodies)(
    "BD-c27c 2xx with an unusable body ($name): no event created, changed or deleted, no term created (Q2)",
    async ({ response }) => {
      await seedMixedEvents();
      const before = await snapshot();

      await syncSettled({ response: response() });

      expect(await snapshot()).toEqual(before);
    }
  );

  it.each(unusableBodies)(
    "[BUG] BD-12 2xx with an unusable body ($name) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)",
    async ({ response }) => {
      const r = await syncSettled({ response: response() });

      const rows = await importRows();
      expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
      expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
        true
      );
      expect(r.outcome).toBe("rejected");
    }
  );

  it("BD-c28 connection refused: DataImport ERROR, events unchanged", async () => {
    await seedMixedEvents();
    const before = await snapshot();

    await syncSettled({ url: await refusedUrl() });

    const rows = await importRows();
    expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
    expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
      true
    );
    expect(await snapshot()).toEqual(before);
  });

  it.each(totalFailures)(
    "[BUG] BD-11 total failure ($name): DataImport ERROR and run() rejects (CLI exits non-zero)",
    async ({ input }) => {
      const r = await syncSettled(await input());

      const rows = await importRows();
      expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
      expect(asStrings(rows[0].errors).some((e) => BERLIN_ERROR.test(e))).toBe(
        true
      );
      expect(r.outcome).toBe("rejected");
    }
  );

  it("BD-c31 a per-event DB failure is recorded in errors, the loop continues and the run ends PROCESSED (Q5)", async () => {
    // feed order is by event_id (integer-like keys): the broken event sits between two good ones
    const [before, broken, after] = [
      role("free"),
      role("multiDate"),
      role("paid"),
    ].sort((a, b) => a - b);
    // Postgres rejects NUL characters in text columns: the create of this one event fails in the DB
    const feed = variant(
      base(),
      pick([before, broken, after]),
      patchEvent(broken, { event_titel_de: "Kaputt\u0000Titel" })
    );
    expect(Object.keys(feed.events)).toEqual(
      [before, broken, after].map(String)
    );

    await sync(feed);

    expect(await eventFor(broken)).toBeUndefined();
    expect(await eventFor(before)).toBeDefined();
    expect(await eventFor(after)).toBeDefined();
    const rows = await importRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(DataImportStatus.PROCESSED);
    expect(asStrings(rows[0].errors)).toHaveLength(1);
  });
});

describe("berlin.de sync – no import owner (Q20)", () => {
  beforeEach(() => {
    freezeAt("08:00");
  });

  it("[BUG] BD-11 without an ownsEventImports user nothing is written and run() rejects (CLI exits non-zero)", async () => {
    const r = await syncSettled(variant(base(), pick([role("paid")])));

    expect(await testDb().event.count()).toBe(0);
    expect(r.outcome).toBe("rejected");
  });

  it("BD-c29b without an ownsEventImports user the error is logged; nothing created, changed or deleted; no PROCESSING/PROCESSED DataImport", async () => {
    await seedMixedEvents();
    const before = await snapshot();
    const offset = errorLogSize();

    await syncSettled(variant(base(), pick([role("paid"), role("free")])));

    expect(await waitForErrorLog(offset, OWNER_ERROR)).toMatch(OWNER_ERROR);
    expect(await snapshot()).toEqual(before);
    const rows = await importRows();
    expect(
      rows.filter(
        (x) =>
          x.status === DataImportStatus.PROCESSING ||
          x.status === DataImportStatus.PROCESSED
      )
    ).toEqual([]);
  });
});
