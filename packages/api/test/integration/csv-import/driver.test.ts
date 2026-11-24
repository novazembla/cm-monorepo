/**
 * WP4 – CSV event import: script driver (argv, status guard, missing file / mapping)
 * (Appendix D: CSV-c23–c25).
 */
import { unlinkSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getBaseline, testDb } from "../../support/db";
import { runScript } from "../../support/scripts";
import {
  api,
  DataImportStatus,
  importRow,
  prepareImport,
  readImport,
  runImport,
  runImportSettled,
  seedImport,
} from "./helpers";

describe("CSV import: script driver", () => {
  it("CSV-c23 run() without --importId rejects and writes nothing", async () => {
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.editor.id,
    });
    const before = await importRow(importId);

    await expect(runScript("processEventDataImportFile", [])).rejects.toThrow(
      /importId/
    );

    const after = await importRow(importId);
    expect(after).toEqual(before);
    expect(after?.status).toBe(DataImportStatus.PROCESS);
    expect(await testDb().event.count()).toBe(0);
  });

  it.each([
    ["CREATED", DataImportStatus.CREATED],
    ["ASSIGN", DataImportStatus.ASSIGN],
    ["PROCESSING", DataImportStatus.PROCESSING],
    ["PROCESSED", DataImportStatus.PROCESSED],
  ])(
    "CSV-c24 run() rejects an import in status %s and imports nothing",
    async (_name, status) => {
      const base = getBaseline();
      const { importId } = await seedImport({
        csv: "events-en-basic.csv",
        ownerId: base.users.editor.id,
        status,
      });

      await expect(runImport(importId)).rejects.toThrow();

      expect(await testDb().event.count()).toBe(0);
    }
  );

  it("[BUG] CSV-4 run() on an import that is not in PROCESS leaves its status unchanged", async () => {
    // e.g. a second housekeeping spawn while the first run is still PROCESSING (doc 03 §1.2)
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.editor.id,
      status: DataImportStatus.PROCESSING,
    });

    await runImportSettled(importId);

    expect((await importRow(importId))?.status).toBe(
      DataImportStatus.PROCESSING
    );
  });

  it("[BUG] KB-4 a file missing on disk ends the import in ERROR with a message and run() rejects (CLI exit 1)", async () => {
    const editor = await (await api()).loginAs("editor");
    const prepared = await prepareImport({
      csv: "events-en-basic.csv",
      as: editor,
    });
    if (!prepared.filePath)
      throw new Error("setup: uploaded file has no originalFilePath");
    unlinkSync(prepared.filePath);

    const outcome = await runImportSettled(prepared.importId);

    const read = await readImport(prepared.importId, editor);
    expect(read.status).toBe(DataImportStatus.ERROR);
    expect(read.errors.join("\n")).toMatch(/ENOENT|no such file/);
    expect(await testDb().event.count()).toBe(0);
    expect(outcome.ok).toBe(false);
  });

  it("CSV-c25 an import without an uploaded file ends in ERROR with a message and run() rejects (CLI exit 1)", async () => {
    const base = getBaseline();
    const editor = await (await api()).loginAs("editor");
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.editor.id,
      withFile: false,
    });

    const outcome = await runImportSettled(importId);

    const read = await readImport(importId, editor);
    expect(read.status).toBe(DataImportStatus.ERROR);
    expect(read.errors.join("\n")).toMatch(
      new RegExp(`No file uploaded for import id ${importId}`)
    );
    expect(await testDb().event.count()).toBe(0);
    expect(outcome.ok).toBe(false);
  });

  it("[BUG] KB-4 an empty mapping ends the import in ERROR with a message and run() rejects (CLI exit 1)", async () => {
    const base = getBaseline();
    const editor = await (await api()).loginAs("editor");
    const { importId } = await seedImport({
      csv: "events-en-basic.csv",
      ownerId: base.users.editor.id,
      mapping: [],
    });

    const outcome = await runImportSettled(importId);

    const read = await readImport(importId, editor);
    expect(read.status).toBe(DataImportStatus.ERROR);
    expect(read.errors.join("\n")).toMatch(/mapping could not be retrieved/);
    expect(await testDb().event.count()).toBe(0);
    expect(outcome.ok).toBe(false);
  });
});
