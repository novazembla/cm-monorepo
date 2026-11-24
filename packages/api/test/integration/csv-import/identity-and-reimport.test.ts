/**
 * WP4 – CSV event import: event identity (Event ID), re-import, ownership
 * (Appendix D: CSV-c19–c22, CSV-c27–c30; owner decisions Q8, Q9, Q14, Q19).
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  api,
  csvEventHash,
  DataImportStatus,
  eventByTitle,
  eventsInDb,
  importCsv,
  importRow,
  iso,
  PublishStatus,
  runImportSettled,
  seedImport,
} from "./helpers";

const eventSnapshot = async (id: number) => {
  const e = await testDb().event.findUnique({
    where: { id },
    include: { dates: { orderBy: { date: "asc" } } },
  });
  if (!e) throw new Error(`setup: event ${id} vanished`);
  return {
    title_de: e.title_de,
    title_en: e.title_en,
    slug_de: e.slug_de,
    slug_en: e.slug_en,
    status: e.status,
    ownerId: e.ownerId,
    dates: e.dates.map((d) => [iso(d.begin), iso(d.end)]),
  };
};

describe("CSV import: re-import of an existing Event ID", () => {
  it("CSV-c19 re-import of the same Event ID updates the same event and replaces its terms", async () => {
    const [konzert, theater, ausstellung] = getBaseline().eventType.terms.map(
      (t) => t.id
    );
    const editor = await (await api()).loginAs("editor");

    const first = await importCsv({ csv: "events-reimport-1.csv", as: editor });
    expect(first.status).toBe(DataImportStatus.PROCESSED);
    const original = await eventByTitle("Original Title");
    expect(original!.terms.map((t) => t.id)).toEqual([konzert, ausstellung]);

    const second = await importCsv({
      csv: "events-reimport-2.csv",
      as: editor,
    });
    expect(second.status).toBe(DataImportStatus.PROCESSED);

    const events = await eventsInDb();
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe(original!.id);
    expect(events[0].title_de).toBe("Geänderter Titel");
    expect(events[0].title_en).toBe("Changed Title");
    expect(events[0].terms.map((t) => t.id)).toEqual([theater]);
    expect(events[0].dates.map((d) => iso(d.begin))).toEqual([
      "2030-07-08T08:00:00.000Z",
    ]);
  });

  it("[BUG] CSV-6 re-import of an Event ID whose event an editor PUBLISHED updates the title but keeps slugs and status", async () => {
    const editor = await (await api()).loginAs("editor");
    await importCsv({ csv: "events-reimport-1.csv", as: editor });
    const ev = await eventByTitle("Original Title");
    // an editor publishes the imported event (DB write: eventUpdate without dates would drop them, Q17)
    await testDb().event.update({
      where: { id: ev!.id },
      data: { status: PublishStatus.PUBLISHED },
    });
    const before = await eventSnapshot(ev!.id);

    const second = await importCsv({
      csv: "events-reimport-2.csv",
      as: editor,
    });
    expect(second.status).toBe(DataImportStatus.PROCESSED);

    const after = await eventSnapshot(ev!.id);
    expect({
      title_en: after.title_en,
      slug_de: after.slug_de,
      slug_en: after.slug_en,
      status: after.status,
    }).toEqual({
      title_en: "Changed Title",
      slug_de: before.slug_de,
      slug_en: before.slug_en,
      status: PublishStatus.PUBLISHED,
    });
  });

  it("CSV-c29 an editor's import updates another owner's CSV event with the same Event ID and keeps its owner", async () => {
    const base = getBaseline();
    const foreign = await getFactories().event({
      title: { de: "Fremder Titel", en: "Foreign Title" },
      ownerId: base.users.administrator.id,
      status: PublishStatus.IMPORTED,
      importedEventHash: csvEventHash("csv-shared-1"),
      meta: { eventId: "csv-shared-1", eventLocationId: "" },
    });
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-existing-id.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const events = await eventsInDb();
    expect(events.map((e) => e.id)).toEqual([foreign.id]);
    expect(events[0].title_en).toBe("Title from CSV");
    expect(events[0].ownerId).toBe(base.users.administrator.id);
  });

  it("a contributor's import does not change another owner's PUBLISHED CSV event with the same Event ID", async () => {
    const base = getBaseline();
    const foreign = await getFactories().event({
      title: { de: "Veröffentlicht", en: "Published by editor" },
      slug: { de: "veroeffentlicht", en: "published-by-editor" },
      ownerId: base.users.editor.id,
      status: PublishStatus.PUBLISHED,
      importedEventHash: csvEventHash("csv-shared-1"),
      meta: { eventId: "csv-shared-1", eventLocationId: "" },
    });
    const before = await eventSnapshot(foreign.id);
    const { importId } = await seedImport({
      csv: "events-existing-id.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    const after = await eventSnapshot(foreign.id);
    expect({
      event: after,
      eventCount: await testDb().event.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({
      event: before,
      eventCount: 1,
      importStatus: DataImportStatus.ERROR,
    });
  });

  it("a contributor's import over the contributor's own CSV event with the same Event ID changes nothing and ends in ERROR (imports are for editors)", async () => {
    const base = getBaseline();
    const own = await getFactories().event({
      title: { de: "Eigene Veranstaltung", en: "Own event" },
      slug: { de: "eigene-veranstaltung", en: "own-event" },
      ownerId: base.users.contributor.id,
      status: PublishStatus.FORREVIEW,
      importedEventHash: csvEventHash("csv-shared-1"),
      meta: { eventId: "csv-shared-1", eventLocationId: "" },
    });
    const before = await eventSnapshot(own.id);
    const { importId } = await seedImport({
      csv: "events-existing-id.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    expect({
      event: await eventSnapshot(own.id),
      eventCount: await testDb().event.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({
      event: before,
      eventCount: 1,
      importStatus: DataImportStatus.ERROR,
    });
  });

  it("a contributor's import of a new Event ID creates no event and ends in ERROR (imports are for editors)", async () => {
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    expect({
      eventCount: await testDb().event.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({ eventCount: 0, importStatus: DataImportStatus.ERROR });
  });

  it("[BUG] CSV-8 rows sharing an Event ID become one event carrying the dates of all rows", async () => {
    const editor = await (await api()).loginAs("editor");

    await importCsv({ csv: "events-same-id-two-rows.csv", as: editor });

    const events = await eventsInDb();
    expect(
      events.map((e) => ({
        title: e.title_en,
        dates: e.dates.map((d) => iso(d.begin)),
        first: iso(e.firstEventDate),
        last: iso(e.lastEventDate),
      }))
    ).toEqual([
      {
        title: "Series",
        dates: ["2030-07-01T08:00:00.000Z", "2030-07-15T08:00:00.000Z"],
        first: "2030-07-01T08:00:00.000Z",
        last: "2030-07-15T08:00:00.000Z",
      },
    ]);
  });
});

describe("CSV import: rows that must not create events", () => {
  it("rows with an empty Event ID are rejected with one warning each; valid rows are imported", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-empty-event-id.csv",
      as: editor,
    });

    expect({
      titles: (await eventsInDb()).map((e) => e.title_en),
      warnings: result.warnings.length,
    }).toEqual({
      titles: ["Valid A", "Valid C"],
      warnings: 2,
    });
  });

  it("a row with an empty Event ID leaves an earlier import's event with the empty-ID hash unchanged", async () => {
    const base = getBaseline();
    const earlier = await getFactories().event({
      title: { de: "Frühere Veranstaltung", en: "Earlier Event" },
      ownerId: base.users.administrator.id,
      status: PublishStatus.PUBLISHED,
      dates: [{ day: "2030-05-20", begin: "19:00", end: "21:00" }],
      importedEventHash: csvEventHash(""),
      meta: { eventId: "", eventLocationId: "" },
    });
    const before = await eventSnapshot(earlier.id);
    const editor = await (await api()).loginAs("editor");

    await importCsv({ csv: "events-empty-event-id-single.csv", as: editor });

    const after = await eventSnapshot(earlier.id);
    expect({
      title_de: after.title_de,
      title_en: after.title_en,
      dates: after.dates,
      status: after.status,
      ownerId: after.ownerId,
    }).toEqual({
      title_de: before.title_de,
      title_en: before.title_en,
      dates: before.dates,
      status: before.status,
      ownerId: before.ownerId,
    });
  });

  it("[BUG] CSV-5 a row with an empty title in both languages is skipped with a warning", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-empty-title.csv",
      as: editor,
    });

    expect({
      events: (await eventsInDb()).map((e) => ({
        de: e.title_de,
        en: e.title_en,
      })),
      warnings: result.warnings.length,
    }).toEqual({
      events: [{ de: "Mit Titel", en: "With Title" }],
      warnings: 1,
    });
  });
});
