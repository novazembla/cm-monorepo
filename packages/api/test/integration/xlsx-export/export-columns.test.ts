/**
 * WP5 – XLSX event export: column contents (plan Appendix E: XLS-c8–c15,
 * c19, c20).
 *
 * This suite and `COL` in ./helpers.ts pin the column layout of the event
 * export. The code that defines it: the header row in `doChores` and
 * `eventToArray` in packages/api/src/scripts/processEventDataExportFile.ts.
 * One worksheet "Export", one header row in the export's language, then one
 * row per event: id, publish state, last update, title DE/EN, event location
 * id, location id and title DE/EN, description DE/EN, organiser, event
 * location (address), dates (localised and ISO), free entry, ten event-type
 * columns, featured image URL. The labels a status gets are what XLS-c8
 * asserts.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dataImportHeadersEvent } from "@culturemap/core";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  COL,
  cell,
  clearExportsDir,
  createExport,
  readExportSheet,
  rowsById,
  runExport,
  text,
} from "./helpers";

/** Runs one export for the editor (sees all events) and returns its rows keyed by event id. */
async function exportRows(lang: "en" | "de" = "en") {
  const id = await createExport({ as: "editor", lang });
  const err = await runExport(id);
  if (err) throw new Error(`export run failed: ${err}`);
  const { sheet } = await readExportSheet(id);
  return { sheet, byId: rowsById(sheet) };
}

const eventTypeCols = (row: unknown[] | undefined) =>
  Array.from({ length: 10 }, (_, i) => text(row, COL.eventType1 + i));

describe("XLSX event export: columns", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("XLS-c8 publish state labels for every status (EN and DE, 03 §4.2)", async () => {
    const f = getFactories();
    // IMPORTED / IMPORTEDWARNINGS are covered by "[BUG] XLS-3".
    const cases = [
      { status: PublishStatus.AUTODRAFT, en: "Draft", de: "Entwurf" },
      { status: PublishStatus.DRAFT, en: "Draft", de: "Entwurf" },
      {
        status: PublishStatus.FORREVIEW,
        en: "For review",
        de: "Zur Kontrolle",
      },
      { status: PublishStatus.REJECTED, en: "Rejected", de: "Zurückgewiesen" },
      { status: PublishStatus.PUBLISHED, en: "Published", de: "Publiziert" },
      { status: PublishStatus.TRASHED, en: "Trashed", de: "Gelöscht" },
      { status: PublishStatus.DELETED, en: "Unknown", de: "Unbekannt" },
      { status: PublishStatus.SUGGESTION, en: "Unknown", de: "Unbekannt" },
    ];
    const created = [];
    for (const c of cases)
      created.push({ ...c, id: (await f.event({ status: c.status })).id });

    const en = await exportRows("en");
    const de = await exportRows("de");

    expect(created.map((c) => text(en.byId.get(c.id), COL.status))).toEqual(
      cases.map((c) => c.en)
    );
    expect(created.map((c) => text(de.byId.get(c.id), COL.status))).toEqual(
      cases.map((c) => c.de)
    );
  });

  it('[BUG] XLS-3 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" and "Imported with warnings"', async () => {
    const f = getFactories();
    const imported = await f.event({ status: PublishStatus.IMPORTED });
    const warnings = await f.event({ status: PublishStatus.IMPORTEDWARNINGS });

    const { byId } = await exportRows("en");

    expect([
      text(byId.get(imported.id), COL.status),
      text(byId.get(warnings.id), COL.status),
    ]).toEqual(["Imported", "Imported with warnings"]);
  });

  it("XLS-c10 Event Type 1–10 hold only terms of the eventType taxonomy (taxMapping), in term order", async () => {
    const f = getFactories();
    // Map eventType to a taxonomy with 11 terms; the baseline "Veranstaltungsart" terms are then not eventType terms.
    const kategorie = await f.taxonomy({
      name: "Kategorie",
      nameEn: "Category",
      terms: Array.from({ length: 11 }, (_, i) => ({
        name: `Kat ${i + 1}`,
        nameEn: `Cat ${i + 1}`,
      })),
    });
    const other = await f.taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      terms: [{ name: "Kinder", nameEn: "Children" }],
    });
    await testDb().setting.updateMany({
      where: { scope: "settings", key: "taxMapping" },
      data: { value: { json: { eventType: String(kategorie.id) } } },
    });
    const baselineTerm = getBaseline().eventType.terms[0];

    const mixed = await f.event({
      termIds: [
        baselineTerm.id,
        ...kategorie.terms.map((t) => t.id),
        other.terms[0].id,
      ],
    });
    const noEventType = await f.event({
      termIds: [baselineTerm.id, other.terms[0].id],
    });

    const en = await exportRows("en");
    const de = await exportRows("de");

    expect(eventTypeCols(en.byId.get(mixed.id))).toEqual(
      Array.from({ length: 10 }, (_, i) => `Cat ${i + 1}`)
    );
    expect(eventTypeCols(de.byId.get(mixed.id))).toEqual(
      Array.from({ length: 10 }, (_, i) => `Kat ${i + 1}`)
    );
    expect(eventTypeCols(en.byId.get(noEventType.id))).toEqual(
      Array(10).fill("")
    );
    // nothing beyond column 27
    expect(en.sheet.data.every((r) => r.length <= 27)).toBe(true);
  });

  describe("dates (two dates, given out of order: summer first, winter second)", () => {
    const spec = [
      { day: "2030-07-01", begin: "19:30", end: "22:00" },
      { day: "2030-01-15", begin: "10:00", end: "12:00" },
    ];

    it("XLS-c11 Dates (ISO) is `begin.toISOString() - end.toISOString()` per date, joined by `,\\n`, by date", async () => {
      const ev = await getFactories().event({ dates: spec });

      const { byId } = await exportRows("en");

      expect(text(byId.get(ev.id), COL.datesIso)).toBe(
        "2030-01-15T09:00:00.000Z - 2030-01-15T11:00:00.000Z,\n2030-07-01T17:30:00.000Z - 2030-07-01T20:00:00.000Z"
      );
    });

    it("XLS-c12 Dates shows Berlin wall time in the export language (toLocaleString pattern)", async () => {
      const ev = await getFactories().event({ dates: spec });

      const en = await exportRows("en");
      const de = await exportRows("de");

      // ICU-tolerant: optional comma after the date, any space incl. U+202F before AM/PM, optional leading zeros.
      const S = "[\\s\\u202f]";
      const enDate = (m: number, d: number, t: string, ap: string) =>
        `0?${m}/0?${d}/2030,?${S}0?${t}${S}${ap}`;
      const deDate = (d: number, m: number, t: string) =>
        `0?${d}\\.0?${m}\\.2030,?${S}${t}`;
      const enRe = new RegExp(
        `^${enDate(1, 15, "10:00:00", "AM")} - ${enDate(1, 15, "12:00:00", "PM")},\\n` +
          `${enDate(7, 1, "7:30:00", "PM")} - ${enDate(7, 1, "10:00:00", "PM")}$`
      );
      const deRe = new RegExp(
        `^${deDate(15, 1, "10:00:00")} - ${deDate(15, 1, "12:00:00")},\\n${deDate(1, 7, "19:30:00")} - ${deDate(1, 7, "22:00:00")}$`
      );
      expect(text(en.byId.get(ev.id), COL.dates)).toMatch(enRe);
      expect(text(de.byId.get(ev.id), COL.dates)).toMatch(deRe);
    });
  });

  it("XLS-c13 description, organiser and address: HTML becomes text, <br> -> \\n, </p> -> \\n\\n", async () => {
    const ev = await getFactories().event({
      description: {
        de: "<p>Erste Zeile<br>Zweite Zeile</p><p>Zweiter <strong>Absatz</strong></p>",
        en: "<p>First</p><p>Second &amp; more</p>",
      },
      organiser: "<p>Kulturverein e.V.<br/>Musterstraße 1</p>",
      address: "<p>Haus der Kultur</p><p>10115 Berlin</p>",
    });

    const { byId } = await exportRows("en");
    const row = byId.get(ev.id);

    // Trailing separators after the last paragraph are not part of the contract (compared trimmed at the end).
    const val = (col: number) => text(row, col).trimEnd();
    expect(val(COL.descriptionDe)).toBe(
      "Erste Zeile\nZweite Zeile\n\nZweiter Absatz"
    );
    expect(val(COL.descriptionEn)).toBe("First\n\nSecond & more");
    expect(val(COL.organiser)).toBe("Kulturverein e.V.\nMusterstraße 1");
    expect(val(COL.address)).toBe("Haus der Kultur\n\n10115 Berlin");
  });

  it("XLS-c14 berlin.de event: Event Location ID = meta.event.event_veranstaltungsort_id; first location in columns 7–9", async () => {
    const f = getFactories();
    const loc = await f.location({
      title: "Philharmonie",
      eventLocationId: 36866,
    });
    const ev = await f.event({
      isImported: true,
      importedEventHash: "berlin-de-hash",
      locationIds: [loc.id],
      meta: { event: { event_id: 123456, event_veranstaltungsort_id: 36866 } },
    });

    const { byId } = await exportRows("en");
    const row = byId.get(ev.id);

    expect(text(row, COL.eventLocationId)).toBe("36866");
    expect([
      cell(row, COL.locationId),
      text(row, COL.locationTitleDe),
      text(row, COL.locationTitleEn),
    ]).toEqual([loc.id, "Philharmonie", "Philharmonie"]);
  });

  it("XLS-c15 Featured image = heroImage.meta.originalFileUrl (empty without hero image)", async () => {
    const f = getFactories();
    const withHero = await f.event({ heroImage: true });
    const without = await f.event();
    const ev = await testDb().event.findUnique({
      where: { id: withHero.id },
      include: { heroImage: true },
    });
    const url = (
      ev?.heroImage?.meta as { originalFileUrl?: string } | undefined
    )?.originalFileUrl;
    expect(url).toMatch(/^http/);

    const { byId } = await exportRows("en");

    expect(text(byId.get(withHero.id), COL.featuredImage)).toBe(url);
    expect(text(byId.get(without.id), COL.featuredImage)).toBe("");
  });

  it('[BUG] XLS-4 column 6 header equals the CSV import label (EN "Event Location ID", DE "Veranstaltungsort ID")', async () => {
    await getFactories().event();

    const en = await exportRows("en");
    const de = await exportRows("de");

    expect({
      en: en.sheet.header[COL.eventLocationId - 1],
      de: de.sheet.header[COL.eventLocationId - 1],
    }).toEqual({
      en: dataImportHeadersEvent.eventLocationId.en, // "Event Location ID"
      de: dataImportHeadersEvent.eventLocationId.de, // "Veranstaltungsort ID"
    });
  });

  it('[BUG] XLS-5 CSV-imported event: Event Location ID = meta.eventLocationId ("123"), empty when unset', async () => {
    const f = getFactories();
    // meta shape written by processEventDataImportFile.ts (meta: { eventId, eventLocationId })
    const without = await f.event({
      isImported: true,
      importedEventHash: "csv-hash-2",
      meta: { eventId: "E-2", eventLocationId: "" },
    });
    const withId = await f.event({
      isImported: true,
      importedEventHash: "csv-hash-1",
      meta: { eventId: "E-1", eventLocationId: "123" },
    });

    const { byId } = await exportRows("en");

    expect({
      without: text(byId.get(without.id), COL.eventLocationId),
      with: text(byId.get(withId.id), COL.eventLocationId),
    }).toEqual({ without: "", with: "123" });
  });
});
