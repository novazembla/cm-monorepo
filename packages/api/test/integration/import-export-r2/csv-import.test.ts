/**
 * Round two – CSV event import (processEventDataImportFile run()): set-up failures,
 * message language, re-import and refused runs. CSV content is inline (helpers.ts).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  importRow,
  readImport,
  runImportSettled,
  seedImport,
} from "../csv-import/helpers";
import {
  CSV_HEADER,
  csvRow,
  DataImportStatus,
  prepareImportFromText,
} from "./helpers";

describe("CSV import without taxMapping.eventType", () => {
  it("[BUG] F18 the import fails once, before any row runs, with one message naming the missing event-type mapping", async () => {
    await testDb().setting.deleteMany({ where: { key: "taxMapping" } });
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const prepared = await prepareImportFromText({
      csv: [
        CSV_HEADER,
        csvRow({ id: "r2-f18-a", de: "Ohne Art" }),
        csvRow({ id: "r2-f18-b", de: "Mit Art eins", type: "Konzert" }),
        csvRow({ id: "r2-f18-c", de: "Mit Art zwei", type: "Theater" }),
      ].join("\n"),
      as: editor,
    });

    await runImportSettled(prepared.importId);

    const read = await readImport(prepared.importId, editor);
    expect({
      status: read.status,
      errorCount: read.errors.length,
      namesMapping: /event.?type|veranstaltungsart|taxMapping/i.test(
        read.errors.join("\n")
      ),
      events: await testDb().event.count(),
    }).toEqual({
      status: DataImportStatus.ERROR,
      errorCount: 1,
      namesMapping: true,
      events: 0,
    });
  });
});

describe("CSV import: message language", () => {
  it("[BUG] KB-402 an English import reports a new event-type term in English, not in German", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const prepared = await prepareImportFromText({
      csv: [
        CSV_HEADER,
        csvRow({
          id: "r2-q7-a",
          de: "Lesung heute",
          en: "Reading today",
          type: "Lesung",
        }),
      ].join("\n"),
      as: editor,
      lang: "en",
    });

    await runImportSettled(prepared.importId);

    const read = await readImport(prepared.importId, editor);
    expect(read.status).toBe(DataImportStatus.PROCESSED);
    expect(read.log.join("\n")).toContain("Created new term Lesung"); // the log line already follows the language
    expect(read.warnings).toHaveLength(1);
    expect(read.warnings[0]).toContain("Lesung");
    expect(read.warnings[0]).not.toMatch(/Fehlende englische Übersetzung/);
  });

  it("a German import reports a new event-type term in German", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const prepared = await prepareImportFromText({
      csv: [
        CSV_HEADER,
        csvRow({
          id: "r2-q7-b",
          de: "Lesung morgen",
          en: "Reading tomorrow",
          type: "Lesung",
        }),
      ].join("\n"),
      as: editor,
      lang: "de",
    });

    await runImportSettled(prepared.importId);

    const read = await readImport(prepared.importId, editor);
    expect(read.warnings).toEqual([
      "Fehlende englische Übersetzung, nutze deutschen Namen: Lesung",
    ]);
    expect(read.log.join("\n")).toContain("Neuer Begriff erstellt Lesung");
  });
});

describe("CSV re-import", () => {
  it("[BUG] CSV-6 re-import of an Event ID keeps a term an editor added to the event by hand", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const audience = await getFactories().taxonomy({
      name: "Zielgruppe",
      nameEn: "Audience",
      terms: ["Familien"],
    });
    const csv = [
      CSV_HEADER,
      csvRow({
        id: "r2-q9-a",
        de: "Familienkonzert",
        en: "Family concert",
        type: "Konzert",
      }),
    ].join("\n");
    await runImportSettled(
      (await prepareImportFromText({ csv, as: editor })).importId
    );
    const ev = await testDb().event.findFirst({
      where: { title_en: "Family concert" },
    });
    if (!ev) throw new Error("setup: first import created no event");
    await testDb().event.update({
      where: { id: ev.id },
      data: { terms: { connect: { id: audience.terms[0].id } } },
    });

    const second = await prepareImportFromText({ csv, as: editor });
    await runImportSettled(second.importId);

    expect((await importRow(second.importId))?.status).toBe(
      DataImportStatus.PROCESSED
    );
    const after = await testDb().event.findUnique({
      where: { id: ev.id },
      include: { terms: { orderBy: { id: "asc" } } },
    });
    const konzert = getBaseline().eventType.terms[0].id;
    expect(after!.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [konzert, audience.terms[0].id].sort((a, b) => a - b)
    );
  });
});

describe("CSV import: a refused run", () => {
  it("[BUG] KB-405 a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched", async () => {
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.editor.id,
      status: DataImportStatus.PROCESSED,
    });
    await testDb().dataImport.update({
      where: { id: importId },
      data: {
        log: ["Import done: processed 3 rows"],
        warnings: ["an earlier warning"],
        errors: [],
      },
    });

    await runImportSettled(importId);

    const after = await importRow(importId);
    expect({
      log: after?.log,
      warnings: after?.warnings,
      errors: after?.errors,
    }).toEqual({
      log: ["Import done: processed 3 rows"],
      warnings: ["an earlier warning"],
      errors: [],
    });
  });
});
