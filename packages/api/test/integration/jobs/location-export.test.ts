/**
 * Location XLSX export (`src/scripts/processLocationDataExportFile.ts`) run in-process via
 * `runScript("processLocationDataExportFile", ["--exportId=<id>"])`. The DataExport row comes
 * from the factories (owner = baseline editor, `meta: {}` = all locations). The script writes
 * `<baseDir>/public/exports/export-<nanoid>.xlsx` (baseDir = the sandbox cwd unless overridden).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getFactories, testDb } from "../../support/db";
import { DataExportStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxDir } from "../../support/sandbox";
import { locationTaxonomies } from "../location-export/helpers";

/** Runs the export; returns null when the CLI would exit 0, the error when it would exit 1. */
const runExport = async (
  exportId: number,
  config?: Record<string, unknown>
) => {
  try {
    await runScript(
      "processLocationDataExportFile",
      [`--exportId=${exportId}`],
      config ? { config } : {}
    );
    return null;
  } catch (err) {
    return err;
  }
};

// a configured install: `taxMapping` names the location taxonomies the export reads
beforeEach(async () => {
  await locationTaxonomies();
});

const exportRow = (id: number) =>
  testDb().dataExport.findUnique({ where: { id }, include: { file: true } });

describe("location export: run status", () => {
  it("exports the locations of an export in PROCESS (control)", async () => {
    const f = getFactories();
    await f.location({ title: "Exported place" });
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      meta: {},
    });

    const err = await runExport(exp.id);

    const row = await exportRow(exp.id);
    expect({ err, status: row?.status }).toEqual({
      err: null,
      status: DataExportStatus.PROCESSED,
    });
    expect(existsSync((row?.file?.meta as any)?.originalFilePath ?? "")).toBe(
      true
    );
  });

  it("a run on an export that is not in PROCESS leaves its status unchanged", async () => {
    const f = getFactories();
    await f.location({ title: "Exported place" });
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSING,
      meta: {},
    });

    const err = await runExport(exp.id);

    if (err === null)
      throw new Error("setup: the run on a non-PROCESS export was not refused");
    expect((await exportRow(exp.id))?.status).toBe(DataExportStatus.PROCESSING);
  });
});

describe("location export: export directory", () => {
  it("[BUG] KB-506 the export succeeds when <baseDir>/public does not exist (export directory is created)", async () => {
    const f = getFactories();
    await f.location({ title: "Exported place" });
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      meta: {},
    });
    const baseDir = mkdtempSync(join(sandboxDir(), "loc-export-no-public-"));

    const err = await runExport(exp.id, { baseDir });

    const row = await exportRow(exp.id);
    expect({
      err: err === null ? null : String(err),
      status: row?.status,
    }).toEqual({ err: null, status: DataExportStatus.PROCESSED });
    expect(
      existsSync(join(baseDir, "public/exports"))
        ? readdirSync(join(baseDir, "public/exports"))
        : []
    ).toHaveLength(1);
  });
});
