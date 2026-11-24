/**
 * Synthetic proof that the export scripts load their data in batches instead of all at
 * once (one query for every row with all its relations ran the API host out of memory).
 *
 * Setup: 1,234 rows inserted with SQL, titles repeating every 7 rows (so equal sort
 * keys cross the batch boundaries), batch size 500 (`EXPORT_BATCH_SIZE`).
 *
 * Proof of batching: when the run saves "Wrote 500 of 1234 items", a trigger changes
 * the title of the LAST row in export order. A run that loads its rows batch by batch
 * reads that row after the change and writes the new title; a run that loaded every
 * row up front writes the old one. The file must still contain every row exactly once,
 * in the requested order (title, then id for equal titles).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getBaseline, sql } from "../../support/db";
import { DataExportStatus } from "../../support/factories";
import {
  exportWrites,
  installExportAudit,
  removeExportAudit,
  resetExportAudit,
} from "./export-audit";
import * as locationExport from "../location-export/helpers";
import * as eventExport from "../xlsx-export/helpers";

const ROWS = 1234;
const BATCH = 500;
const CHANGED = "Changed after the first batch";

// the last row in export order: the highest title group, highest id
const changeLastRow = (table: "Location" | "Event") =>
  `UPDATE "${table}" SET title_en = '${CHANGED}' WHERE id = (SELECT id FROM "${table}" ORDER BY title_en DESC, id DESC LIMIT 1)`;

const exportOrder = async (table: "Location" | "Event") =>
  (
    await sql<{ id: number }>(
      `SELECT id FROM "${table}" ORDER BY title_en ASC, id ASC`
    )
  ).map((r) => r.id);

async function expectBatchedRun(o: {
  table: "Location" | "Event";
  run: (id: number) => Promise<string | null>;
  create: () => Promise<number>;
  read: (id: number) => Promise<{ sheet: { data: unknown[][] } }>;
  col: { id: number; titleEn: number };
}) {
  const expectedOrder = await exportOrder(o.table);
  expect(expectedOrder.length, "setup: synthetic rows").toBeGreaterThanOrEqual(
    ROWS
  );
  const lastId = expectedOrder.at(-1);
  const id = await o.create();

  expect(await o.run(id)).toBeNull();

  const writes = await exportWrites(id);
  expect(writes.at(-1)?.status, "the run finished").toBe(
    DataExportStatus.PROCESSED
  );

  const { sheet } = await o.read(id);
  const ids = sheet.data.map((r) => Number(r[o.col.id - 1]));
  expect(ids, "every row once, in the requested order").toEqual(expectedOrder);

  const last = sheet.data.find((r) => Number(r[o.col.id - 1]) === lastId);
  expect(
    String(last?.[o.col.titleEn - 1]),
    "the last row was loaded after the first batch was written"
  ).toBe(CHANGED);

  // every write stores the whole log so far: the last one holds every progress line once
  const progress = (writes.at(-1)?.log ?? []).filter((l) =>
    /^Wrote \d+ of/.test(l)
  );
  expect(progress).toEqual([
    `Wrote 500 of ${expectedOrder.length} items`,
    `Wrote 1000 of ${expectedOrder.length} items`,
    `Wrote ${expectedOrder.length} of ${expectedOrder.length} items`,
  ]);
}

const titles = (n: string) => `'Title ' || lpad((${n} % 7)::text, 2, '0')`;

describe("export runs load their data in batches", () => {
  beforeAll(() => installExportAudit());
  afterAll(() => removeExportAudit());
  beforeEach(() => resetExportAudit());

  it("the location export loads 1,234 locations in batches of 500 and writes all of them in order", async () => {
    await installExportAudit({
      logText: "Wrote 500 of",
      sql: changeLastRow("Location"),
    });
    await locationExport.locationTaxonomies();
    locationExport.clearExportsDir();
    const ownerId = getBaseline().users.editor.id;
    await sql(
      `INSERT INTO "Location" (status, "ownerId", title_de, title_en, slug_de, slug_en)
       SELECT 4, $1, 'Ort ' || g, ${titles(
         "g"
       )}, 'ort-' || g, 'place-' || g FROM generate_series(1, ${ROWS}) g`,
      [ownerId]
    );

    await expectBatchedRun({
      table: "Location",
      run: (id) =>
        locationExport.runLocationExport(id, {
          env: { EXPORT_BATCH_SIZE: String(BATCH) },
        }),
      create: () =>
        locationExport.createLocationExport({
          as: "editor",
          meta: { pageIndex: 0, pageSize: 50, orderBy: { title_en: "asc" } },
        }),
      read: locationExport.readExportSheet,
      col: { id: locationExport.COL.id, titleEn: locationExport.COL.titleEn },
    });
  }, 120_000);

  it("the event export loads 1,234 events in batches of 500 and writes all of them in order", async () => {
    await installExportAudit({
      logText: "Wrote 500 of",
      sql: changeLastRow("Event"),
    });
    eventExport.clearExportsDir();
    const ownerId = getBaseline().users.editor.id;
    await sql(
      `INSERT INTO "Event" (status, "ownerId", title_de, title_en, slug_de, slug_en)
       SELECT 4, $1, 'Veranstaltung ' || g, ${titles(
         "g"
       )}, 'veranstaltung-' || g, 'event-' || g FROM generate_series(1, ${ROWS}) g`,
      [ownerId]
    );
    await sql(
      `INSERT INTO "EventDate" ("eventId", date, begin, "end")
       SELECT id, '2030-05-01', '2030-05-01 08:00', '2030-05-01 16:00' FROM "Event"`
    );

    await expectBatchedRun({
      table: "Event",
      run: (id) =>
        eventExport.runExport(id, {
          env: { EXPORT_BATCH_SIZE: String(BATCH) },
        }),
      create: () =>
        eventExport.createExport({
          as: "editor",
          meta: { pageIndex: 0, pageSize: 50, orderBy: { title_en: "asc" } },
        }),
      read: eventExport.readExportSheet,
      col: { id: eventExport.COL.id, titleEn: eventExport.COL.titleEn },
    });
  }, 120_000);
});

describe("export runs in batches keep the export's filter for every batch", () => {
  beforeAll(() => installExportAudit());
  afterAll(() => removeExportAudit());
  beforeEach(() => resetExportAudit());

  // after the first batch is written, the last row (highest id) is set to DRAFT: it no
  // longer matches the export's filter `status = PUBLISHED` when its batch is read
  const unpublishLastRow = (table: "Location" | "Event") =>
    `UPDATE "${table}" SET status = 1 WHERE id = (SELECT max(id) FROM "${table}")`;
  const meta = {
    pageIndex: 0,
    pageSize: 50,
    where: { status: 4 },
    orderBy: { id: "asc" },
  };

  it("a location that leaves the filter while the export runs is not written", async () => {
    await installExportAudit({
      logText: "Wrote 2 of",
      sql: unpublishLastRow("Location"),
    });
    await locationExport.locationTaxonomies();
    locationExport.clearExportsDir();
    await sql(
      `INSERT INTO "Location" (status, "ownerId", title_en) SELECT 4, $1, 'Place ' || g FROM generate_series(1, 5) g`,
      [getBaseline().users.editor.id]
    );
    const ids = (
      await sql<{ id: number }>(
        `SELECT id FROM "Location" WHERE status = 4 ORDER BY id`
      )
    ).map((r) => r.id);
    const id = await locationExport.createLocationExport({
      as: "editor",
      meta,
    });

    expect(
      await locationExport.runLocationExport(id, {
        env: { EXPORT_BATCH_SIZE: "2" },
      })
    ).toBeNull();

    const { sheet } = await locationExport.readExportSheet(id);
    expect(sheet.data.map((r) => Number(r[locationExport.COL.id - 1]))).toEqual(
      ids.slice(0, -1)
    );
  });

  it("an event that leaves the filter while the export runs is not written", async () => {
    await installExportAudit({
      logText: "Wrote 2 of",
      sql: unpublishLastRow("Event"),
    });
    eventExport.clearExportsDir();
    await sql(
      `INSERT INTO "Event" (status, "ownerId", title_en) SELECT 4, $1, 'Event ' || g FROM generate_series(1, 5) g`,
      [getBaseline().users.editor.id]
    );
    const ids = (
      await sql<{ id: number }>(
        `SELECT id FROM "Event" WHERE status = 4 ORDER BY id`
      )
    ).map((r) => r.id);
    const id = await eventExport.createExport({ as: "editor", meta });

    expect(
      await eventExport.runExport(id, { env: { EXPORT_BATCH_SIZE: "2" } })
    ).toBeNull();

    const { sheet } = await eventExport.readExportSheet(id);
    expect(sheet.data.map((r) => Number(r[eventExport.COL.id - 1]))).toEqual(
      ids.slice(0, -1)
    );
  });
});
