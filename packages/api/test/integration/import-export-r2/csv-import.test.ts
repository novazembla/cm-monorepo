/**
 * Round two – CSV event import (processEventDataImportFile run()): message language.
 * CSV content is inline (helpers.ts). The refused run, the missing taxMapping and the
 * re-import are pinned in `jobs/job-run.test.ts` and `reimport.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { readImport, runImportSettled } from "../csv-import/helpers";
import {
  CSV_HEADER,
  csvRow,
  DataImportStatus,
  prepareImportFromText,
} from "./helpers";

describe("CSV import: message language", () => {
  it("KB-402 an English import reports a new event-type term in English, not in German", async () => {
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
