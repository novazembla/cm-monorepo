/**
 * Round two – XLSX event export (processEventDataExportFile run()): refused runs.
 * Uses the round-one export helpers. The status labels and the text cells are pinned in
 * `export-cells.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { runExport } from "../xlsx-export/helpers";
import { DataExportStatus } from "./helpers";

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
