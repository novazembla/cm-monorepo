/**
 * `POST /import` for location imports (routes/import.ts, initial CSV parse with the location
 * header definitions), test plan locations round Appendix B L-IO5–L-IO9.
 *
 * Every upload sends the editor's session the way the SPA does (Bearer token + refresh cookie,
 * `ownerId` and `connectWith` form fields; `api.rest.importCsv({ as })`). The access rules of the
 * route do not depend on the import type; they are covered by the event import upload suite.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { DataImportStatus, FileStatus } from "../../support/factories";
import {
  LOC_CSV_BAD_ROW,
  LOC_CSV_DE_BOM_MIXED_CASE,
  LOC_CSV_DE_BOM_MIXED_CASE_MAPPING,
  LOC_CSV_EN_NO_STREET,
  LOC_CSV_EN_VALID,
  LOC_CSV_EN_VALID_MAPPING,
  LOC_CSV_TOO_FEW_COLUMNS,
  csvFilesInSandbox,
  importState,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";
import type { ImportUploadBody } from "../data-import-export/types";

async function editorWithLocationImport(lang: "de" | "en") {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  const imp = await getFactories().dataImport({
    type: "location",
    status: DataImportStatus.CREATED,
    ownerId: editor.user.id,
    lang,
  });
  return { api, editor, importId: imp.id };
}

describe("POST /import with a location import", () => {
  it("a valid location CSV with English headers creates the File, sets the import to ASSIGN and maps every header except ### (L-IO5)", async () => {
    const { api, editor, importId } = await editorWithLocationImport("en");

    const res = await api.rest.importCsv({
      importId,
      content: LOC_CSV_EN_VALID,
      filename: "locations.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.initialParseResult?.errors).toEqual([]);
    expect(body.initialParseResult?.warnings).toEqual([]);
    expect(body.file?.id).toEqual(expect.any(Number));

    const file = await testDb().file.findUnique({
      where: { id: expectFound(body.file, "uploaded file").id },
    });
    expect(file).toMatchObject({
      ownerId: editor.user.id,
      status: FileStatus.UPLOADED,
    });
    expect(
      (file?.meta as { originalFilePath?: string } | null)?.originalFilePath
    ).toMatch(/\/csv\/\d{4}\/\d{1,2}\/[^/]+\.csv$/);

    const state = await importState(importId);
    expect(state).toMatchObject({
      status: DataImportStatus.ASSIGN,
      fileId: expectFound(body.file, "uploaded file").id,
      errors: [],
      warnings: [],
    });
    expect(state?.mapping).toEqual(
      LOC_CSV_EN_VALID_MAPPING.map((m) => ({ ...m, match: m.headerKey }))
    );
  });

  it("German headers in mixed case after a byte order mark map to the same keys; the import moves to ASSIGN (L-IO6)", async () => {
    const { api, editor, importId } = await editorWithLocationImport("de");

    const res = await api.rest.importCsv({
      importId,
      content: LOC_CSV_DE_BOM_MIXED_CASE,
      filename: "einrichtungen.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.initialParseResult?.errors).toEqual([]);
    expect(body.initialParseResult?.unknownHeadersCounter).toBe(0);
    expect(body.file?.id).toEqual(expect.any(Number));

    const state = await importState(importId);
    expect(state).toMatchObject({
      status: DataImportStatus.ASSIGN,
      fileId: expectFound(body.file, "uploaded file").id,
      warnings: [],
    });
    expect(state?.mapping).toEqual(
      LOC_CSV_DE_BOM_MIXED_CASE_MAPPING.map((m) => ({
        ...m,
        match: m.headerKey,
      }))
    );
  });

  it("a missing required group (Street (1)) is listed as a warning; the import still moves to ASSIGN (L-IO7)", async () => {
    const { api, editor, importId } = await editorWithLocationImport("en");

    const res = await api.rest.importCsv({
      importId,
      content: LOC_CSV_EN_NO_STREET,
      filename: "no-street.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.file?.id).toEqual(expect.any(Number));
    expect(body.initialParseResult?.errors).toEqual([]);
    const expectedWarnings = ['Required column "Street (1)" not found in CSV.'];
    expect(body.initialParseResult?.warnings).toEqual(expectedWarnings);
    expect(body.initialParseResult?.missingRequiredHeadersCounter).toBe(1);

    const state = await importState(importId);
    expect(state?.status).toBe(DataImportStatus.ASSIGN);
    expect(state?.warnings).toEqual(expectedWarnings);
    expect(
      (
        expectFound(state, "import state").mapping as { headerKey: string }[]
      ).map((m) => m.headerKey)
    ).toEqual([
      "title-de",
      "description-de",
      "tax-type-1",
      "street2",
      "houseNumber",
      "postCode",
      "city",
      "website",
    ]);
  });

  it("fewer than 8 columns: file null, an error, the uploaded file is removed from csv/, the import stays CREATED (L-IO8)", async () => {
    const { api, editor, importId } = await editorWithLocationImport("en");
    const before = csvFilesInSandbox();

    const res = await api.rest.importCsv({
      importId,
      content: LOC_CSV_TOO_FEW_COLUMNS,
      filename: "short.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.file).toBeNull();
    expect(body.initialParseResult?.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          "The uploaded CSV did not contain the minimum number of columns"
        ),
      ])
    );
    expect(csvFilesInSandbox()).toEqual(before);
    expect(await testDb().file.count()).toBe(0);
    expect(await importState(importId)).toMatchObject({
      status: DataImportStatus.CREATED,
      fileId: null,
      mapping: [],
      warnings: [],
    });
  });

  it("a wrong column count in one of the first 5 data rows is rejected like too few columns (L-IO9)", async () => {
    const { api, editor, importId } = await editorWithLocationImport("en");
    const before = csvFilesInSandbox();

    const res = await api.rest.importCsv({
      importId,
      content: LOC_CSV_BAD_ROW,
      filename: "bad-row.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.file).toBeNull();
    expect(body.initialParseResult?.errors).toEqual([
      expect.stringMatching(/^Invalid row .*Theater Süd/),
    ]);
    expect(csvFilesInSandbox()).toEqual(before);
    expect(await testDb().file.count()).toBe(0);
    expect(await importState(importId)).toMatchObject({
      status: DataImportStatus.CREATED,
      fileId: null,
      mapping: [],
      warnings: [],
    });
  });
});
