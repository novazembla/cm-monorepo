/**
 * WP4 – CSV event import: event-type terms and locations (Appendix D: CSV-c12–c18).
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  api,
  DataImportStatus,
  eventByTitle,
  eventsInDb,
  importCsv,
  PublishStatus,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

describe("CSV import: event-type terms", () => {
  it("CSV-c12 links existing event-type terms by their DE or EN name", async () => {
    const [konzert, theater, ausstellung] = getBaseline().eventType.terms.map(
      (t) => t.id
    );
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-terms-existing.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toEqual([]);
    expect(
      expectFound(
        await eventByTitle("German Name"),
        "event German Name"
      ).terms.map((t) => t.id)
    ).toEqual([konzert]);
    expect(
      expectFound(
        await eventByTitle("English Name"),
        "event English Name"
      ).terms.map((t) => t.id)
    ).toEqual([theater, ausstellung]);
    expect(await testDb().term.count()).toBe(3);
  });

  it("CSV-c13 a new event-type value creates a term in the event-type taxonomy, with a warning", async () => {
    const base = getBaseline();
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({ csv: "events-terms-new.csv", as: editor });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const created = await testDb().term.findMany({
      where: { name_de: "Lesung" },
    });
    expect(created).toHaveLength(1);
    expect(created[0].taxonomyId).toBe(base.eventType.taxonomyId);
    expect(
      expectFound(await eventByTitle("New Term"), "event New Term").terms.map(
        (t) => t.id
      )
    ).toEqual([created[0].id]);
    // text of the warning is not asserted here (the language of the text is pinned by KB-402 in `import-export-r2/csv-import.test.ts`)
    expect(result.warnings.filter((w) => w.includes("Lesung"))).toHaveLength(1);
  });

  it("CSV-3 the same new event-type value in two columns of one row creates one term", async () => {
    const editor = await (await api()).loginAs("editor");

    await importCsv({ csv: "events-terms-duplicate-new.csv", as: editor });

    const created = await testDb().term.findMany({
      where: { name_de: "Werkstatt" },
    });
    const ev = await eventByTitle("Duplicate Term");
    expect({
      termsCreated: created.length,
      termsOfEvent: ev?.terms.length,
    }).toEqual({
      termsCreated: 1,
      termsOfEvent: 1,
    });
  });
});

describe("CSV import: locations", () => {
  it("CSV-c16 links the Location whose eventLocationId matches", async () => {
    const loc = await getFactories().location({
      title: "Ort 4711",
      eventLocationId: 4711,
    });
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({ csv: "events-locations.csv", as: editor });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toEqual([]);
    const ev = expectFound(await eventByTitle("Known Location"), "ev");
    expect(ev.locations.map((l) => l.id)).toEqual([loc.id]);
    expect(ev.status).toBe(PublishStatus.IMPORTED);
    expect(ev.meta).toMatchObject({ eventLocationId: "4711" });
  });

  it("CSV-c17 an unknown eventLocationId gives a warning and status IMPORTEDWARNINGS", async () => {
    await getFactories().location({ eventLocationId: 4711 });
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-location-unknown.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(
      /Failed to retrieve location from Event Location ID 9999/
    );
    const ev = expectFound(await eventByTitle("Unknown Location"), "ev");
    expect(ev.status).toBe(PublishStatus.IMPORTEDWARNINGS);
    expect(ev.locations).toEqual([]);
  });

  it("CSV-2 a second row with the same unknown eventLocationId is also IMPORTEDWARNINGS", async () => {
    const editor = await (await api()).loginAs("editor");

    await importCsv({ csv: "events-location-unknown-twice.csv", as: editor });

    const statuses = Object.fromEntries(
      (await eventsInDb()).map((e) => [e.title_en, e.status])
    );
    expect(statuses).toEqual({
      "Unknown Location A": PublishStatus.IMPORTEDWARNINGS,
      "Unknown Location B": PublishStatus.IMPORTEDWARNINGS,
    });
  });
});
