/**
 * Round two – XLSX event export (processEventDataExportFile run()): status labels,
 * description cells and refused runs. Uses the round-one export helpers.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import {
  clearExportsDir,
  COL,
  createExport,
  readExportSheet,
  rowsById,
  runExport,
  text,
} from "../xlsx-export/helpers";
import { DataExportStatus, PublishStatus } from "./helpers";

async function exportRows(lang: "en" | "de") {
  const id = await createExport({ as: "editor", lang });
  const err = await runExport(id);
  if (err) throw new Error(`setup: export run failed: ${err}`);
  return rowsById((await readExportSheet(id)).sheet);
}

describe("XLSX export: labels and cells", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it('[BUG] KB-403 DELETED and SUGGESTION events get their own publish-state labels, not "Unknown" (EN and DE)', async () => {
    const f = getFactories();
    const deleted = await f.event({ status: PublishStatus.DELETED });
    const suggestion = await f.event({ status: PublishStatus.SUGGESTION });
    const published = await f.event({ status: PublishStatus.PUBLISHED });

    for (const lang of ["en", "de"] as const) {
      const byId = await exportRows(lang);
      const labels = {
        deleted: text(byId.get(deleted.id), COL.status),
        suggestion: text(byId.get(suggestion.id), COL.status),
        published: text(byId.get(published.id), COL.status),
      };
      expect(labels.deleted, `${lang} DELETED`).not.toMatch(
        /^(Unknown|Unbekannt|)$/
      );
      expect(labels.suggestion, `${lang} SUGGESTION`).not.toMatch(
        /^(Unknown|Unbekannt|)$/
      );
      expect(
        new Set(Object.values(labels)).size,
        `${lang} labels distinct`
      ).toBe(3);
    }
  });

  it("[BUG] KB-404 description, organiser and address cells end without trailing newlines", async () => {
    const ev = await getFactories().event({
      description: {
        de: "<p>Erster Absatz</p><p>Zweiter Absatz</p>",
        en: "<p>Only paragraph</p>",
      },
      organiser: "<p>Kulturverein e.V.<br/>Musterstraße 1</p>",
      address: "<p>Haus der Kultur</p><p>10115 Berlin</p>",
    });

    const row = (await exportRows("en")).get(ev.id);

    expect({
      descriptionDe: text(row, COL.descriptionDe),
      descriptionEn: text(row, COL.descriptionEn),
      organiser: text(row, COL.organiser),
      address: text(row, COL.address),
    }).toEqual({
      descriptionDe: "Erster Absatz\n\nZweiter Absatz",
      descriptionEn: "Only paragraph",
      organiser: "Kulturverein e.V.\nMusterstraße 1",
      address: "Haus der Kultur\n\n10115 Berlin",
    });
  });
});

describe("XLSX export: a refused run", () => {
  it("a run refused because the export is not in PROCESS leaves its log and errors untouched", async () => {
    await getFactories().event();
    const exp = await getFactories().dataExport({
      status: DataExportStatus.PROCESSED,
    });
    await testDb().dataExport.update({
      where: { id: exp.id },
      data: {
        log: ["Starting to process export.", "Export finished"],
        errors: [],
      },
    });

    const err = await runExport(exp.id);

    expect(err).not.toBeNull(); // the run is refused (CLI exit 1)
    const after = await testDb().dataExport.findUnique({
      where: { id: exp.id },
    });
    expect({ log: after?.log, errors: after?.errors }).toEqual({
      log: ["Starting to process export.", "Export finished"],
      errors: [],
    });
  });
});
