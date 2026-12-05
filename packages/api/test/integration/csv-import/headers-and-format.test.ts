/**
 * WP4 – CSV event import: headers, file format, messages (Appendix D: CSV-c1–c6, CSV-c26).
 */
import { describe, expect, it } from "vitest";
import { eventsQueryGQL } from "@culturemap/core";
import { getBaseline, testDb } from "../../support/db";
import {
  api,
  DataImportStatus,
  eventByTitle,
  eventsInDb,
  importCsv,
  iso,
  prepareImport,
  PublishStatus,
  readImport,
  runImport,
  seedImport,
} from "./helpers";
import { expectData, expectFound } from "../../support/graphql-result";

interface EventsPage {
  events: { totalCount: number; events: { status: number }[] };
}

/** Shared expectations of the EN and the DE fixture (same three events). */
async function expectBasicThreeEvents(ownerId: number) {
  const base = getBaseline();
  const [konzert, theater, ausstellung] = base.eventType.terms.map((t) => t.id);
  const events = await eventsInDb();
  expect(events).toHaveLength(3);

  for (const e of events) {
    expect(e.status).toBe(PublishStatus.IMPORTED);
    expect(e.ownerId).toBe(ownerId);
  }

  const jazz = expectFound(
    events.find((e) => e.title_de === "Jazzabend"),
    "Jazzabend"
  );
  expect(jazz).toBeTruthy();
  expect(jazz.title_en).toBe("Jazz Night");
  expect(jazz.meta).toMatchObject({ eventId: "csv-e1" });
  expect(jazz.isFree).toBe(true);
  expect(jazz.terms.map((t) => t.id)).toEqual([konzert]);
  expect(jazz.description_de).toBe(
    "<p>Ein Abend mit Jazz.<br>Zweite Zeile</p>"
  );
  expect(jazz.description_en).toBe("<p>An evening of jazz.</p>");
  expect(jazz.address).toBe("<p>Teststraße 1<br>10115 Berlin</p>");
  expect(jazz.organiser).toBe("<p>Kulturverein Test</p>");
  expect(jazz.dates.map((d) => [iso(d.begin), iso(d.end)])).toEqual([
    ["2030-06-01T16:00:00.000Z", "2030-06-01T19:00:00.000Z"],
  ]);
  expect(iso(jazz.firstEventDate)).toBe("2030-06-01T16:00:00.000Z");
  expect(iso(jazz.lastEventDate)).toBe("2030-06-01T16:00:00.000Z");

  const probe = expectFound(
    events.find((e) => e.title_de === "Theaterprobe"),
    "Theaterprobe"
  );
  expect(probe.isFree).toBe(false);
  expect(probe.terms.map((t) => t.id)).toEqual([theater, ausstellung]);
  expect(probe.description_de).toBe("<p>Absatz eins</p><p>Absatz zwei</p>");

  const licht = expectFound(
    events.find((e) => e.title_de === "Lichtausstellung"),
    "Lichtausstellung"
  );
  // missing EN title is filled from DE
  expect(licht.title_en).toBe("Lichtausstellung");
  expect(licht.isFree).toBe(false);
  expect(licht.terms.map((t) => t.id)).toEqual([ausstellung]);
  expect(licht.dates.map((d) => iso(d.begin))).toEqual([
    "2030-06-03T08:00:00.000Z",
  ]);

  // no new terms were created
  expect(await testDb().term.count()).toBe(3);
}

describe("CSV import: headers and format", () => {
  it("CSV-c1 imports 3 rows with EN headers: IMPORTED events owned by the import owner, import PROCESSED", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    const result = await importCsv({ csv: "events-en-basic.csv", as: editor });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.log.join("\n")).toMatch(/processed 3 rows/);
    await expectBasicThreeEvents(editor.user.id);

    // the events are visible through the API as well
    const res = await a.gql<EventsPage>(
      eventsQueryGQL,
      { where: {}, orderBy: { id: "asc" }, pageIndex: 0, pageSize: 10 },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(expectData<EventsPage>(res).events.totalCount).toBe(3);
    expect(
      expectData<EventsPage>(res).events.events.map(
        (e: { status: number }) => e.status
      )
    ).toEqual([7, 7, 7]);
  });

  it("CSV-c2 DE headers in mixed case with surrounding spaces and a UTF-8 BOM give the same result", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    const result = await importCsv({
      csv: "events-de-bom-mixed-case.csv",
      as: editor,
    });

    expect(result.mapping.map((m) => m.headerKey)).toEqual([
      "eventId",
      "title-de",
      "title-en",
      "description-de",
      "description-en",
      "address",
      "organiser",
      "isFree",
      "tax-event-type-1",
      "tax-event-type-2",
      "dates",
    ]);
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.log.join("\n")).toMatch(/processed 3 rows/);
    await expectBasicThreeEvents(editor.user.id);
  });

  it("CSV-c3 unknown and empty headers become unknown-<n> keys and their values are ignored", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    const result = await importCsv({
      csv: "events-unknown-headers.csv",
      as: editor,
    });

    expect(
      result.mapping.filter((m) => m.headerKey.startsWith("unknown-"))
    ).toEqual([
      {
        header: "Internal Note",
        headerKey: "unknown-1",
        row: "SECRET-NOTE-VALUE",
        match: "unknown-1",
      },
      {
        header: "",
        headerKey: "unknown-2",
        row: "EMPTY-HEADER-VALUE",
        match: "unknown-2",
      },
    ]);
    expect(result.status).toBe(DataImportStatus.PROCESSED);

    const events = await eventsInDb();
    expect(events).toHaveLength(1);
    expect(events[0].title_en).toBe("Unknown Columns");
    const stored = JSON.stringify(events[0]);
    expect(stored).not.toContain("SECRET-NOTE-VALUE");
    expect(stored).not.toContain("EMPTY-HEADER-VALUE");
  });

  it("CSV-c4 reads a value from the column the user reassigned in the mapping", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    const result = await importCsv({
      csv: "events-remapped-columns.csv",
      as: editor,
      remap: (mapping) =>
        mapping.map((m) => {
          if (m.headerKey === "address") return { ...m, match: "organiser" };
          if (m.headerKey === "organiser") return { ...m, match: "address" };
          if (m.header === "Kurztext Englisch")
            return { ...m, match: "description-en" };
          return m;
        }),
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const ev = expectFound(await eventByTitle("Remapped"), "ev");
    expect(ev).not.toBeNull();
    expect(ev.address).toBe("<p>COLUMN-ORGANISER</p>");
    expect(ev.organiser).toBe("<p>COLUMN-ADDRESS</p>");
    expect(ev.description_en).toBe("<p>COLUMN-SHORT-EN</p>");
  });

  it("CSV-c5 a file with fewer than 6 columns ends the import in ERROR with an error message", async () => {
    // The upload's initial parse rejects such a file, so the import is seeded directly.
    const base = getBaseline();
    const a = await api();
    const editor = await a.loginAs("editor");
    const { importId } = await seedImport({
      csv: "events-too-few-columns.csv",
      ownerId: base.users.editor.id,
    });

    await runImport(importId).catch(() => undefined);

    const read = await readImport(importId, editor);
    expect(read.status).toBe(DataImportStatus.ERROR);
    expect(read.errors.join("\n")).toMatch(
      /did not contain the minimum number of columns/
    );
  });

  it("CSV-c6 a row with a wrong column count is skipped with a warning; the other rows are imported", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    // the broken row is row 7, behind the 5 rows the upload's initial parse reads
    const result = await importCsv({
      csv: "events-invalid-row.csv",
      as: editor,
    });

    const titles = (await eventsInDb()).map((e) => e.title_en);
    expect(titles).toEqual([
      "Row 1",
      "Row 2",
      "Row 3",
      "Row 4",
      "Row 5",
      "Row 6",
      "Row 8",
    ]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/^Invalid row .*Row 7 broken/);
    expect(result.status).toBe(DataImportStatus.PROCESSED);
  });

  it("CSV-c26 writes log and warning texts in German when the import language is de", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");

    const prepared = await prepareImport({
      csv: "events-de-messages.csv",
      as: editor,
      lang: "de",
    });
    await runImport(prepared.importId);
    const read = await readImport(prepared.importId, editor);

    expect(read.status).toBe(DataImportStatus.PROCESSED);
    expect(read.log[0]).toBe("Beginne DataImport ...");
    expect(read.log).toContain("Importierung beendet: 2 Zeilen bearbeitet");
    expect(
      read.log.filter((l) => /Veranstaltung mit der ID \d+ erstellt$/.test(l))
    ).toHaveLength(2);
    expect(read.warnings).toEqual([
      "Konnte Kartenpunkt nicht mittels Veranstaltungsort ID 9999 identifizieren",
    ]);
    expect(read.log.join("\n")).not.toMatch(
      /Starting to process|Import done|Created new event/
    );
  });
});
