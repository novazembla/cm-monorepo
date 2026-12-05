/**
 * WP2 – `POST /import` (multipart CSV upload, routes/import.ts), test plan
 * Appendix B D6–D9, D20–D22, D24, D25.
 *
 * Every case except D20–D22/D25 sends the editor's session the way the SPA does
 * (Bearer token + refresh cookie, `withCredentials`; `api.rest.importCsv({ as })`).
 * Q12: `/import` requires login. Q14: imports for editors and above.
 * Q24: the File owner comes from the session; `connectWith` only to the caller's own records.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus, FileStatus } from "../../support/factories";
import {
  CSV_DE_VALID,
  CSV_DE_VALID_MAPPING,
  CSV_EN_MISSING_REQUIRED,
  CSV_TOO_FEW_COLUMNS,
  csvFilesInSandbox,
  importState,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";
import type { ImportUploadBody } from "./types";

/** An editor's import in ASSIGN with an uploaded file, a mapping and a log (target of the D21/D22/D25 attacks). */
async function editorsAssignedImport() {
  const f = getFactories();
  const { editor } = getBaseline().users;
  const file = await f.file({
    path: "/tmp/wp2-editors-upload.csv",
    ownerId: editor.id,
    status: FileStatus.UPLOADED,
  });
  const imp = await f.dataImport({
    status: DataImportStatus.ASSIGN,
    ownerId: editor.id,
    fileId: file.id,
    lang: "en",
    mapping: [
      {
        header: "Event ID",
        headerKey: "eventId",
        row: "editor-1",
        match: "eventId",
      },
    ],
  });
  await testDb().dataImport.update({
    where: { id: imp.id },
    data: { log: ["Parsed first 1 rows"] },
  });
  return { importId: imp.id, fileId: file.id };
}

describe("POST /import with the editor's session", () => {
  it("D6 a valid event CSV with German headers creates the File, sets the import to ASSIGN and maps every header except ###", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "de",
    });

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: CSV_DE_VALID,
      filename: "veranstaltungen.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.initialParseResult?.errors).toEqual([]);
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

    const state = await importState(imp.id);
    expect(state).toMatchObject({
      status: DataImportStatus.ASSIGN,
      fileId: expectFound(body.file, "uploaded file").id,
      errors: [],
      warnings: [],
    });
    expect(state?.mapping).toEqual(
      CSV_DE_VALID_MAPPING.map((m) => ({ ...m, match: m.headerKey }))
    );
    expect(
      (expectFound(state, "import state").mapping as { header: string }[]).some(
        (m) => m.header === "###"
      )
    ).toBe(false);
  });

  it("D7 missing required header groups are listed as warnings; the import still moves to ASSIGN", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: CSV_EN_MISSING_REQUIRED,
      filename: "events.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const body = res.json<ImportUploadBody>();
    expect(body.file?.id).toEqual(expect.any(Number));
    const expectedWarnings = [
      'Required column "Description (DE)" or "Description (EN)" not found in CSV.',
      'Required column "Dates (ISO)" not found in CSV.',
    ];
    expect(body.initialParseResult?.warnings).toEqual(
      expect.arrayContaining(expectedWarnings)
    );
    expect(body.initialParseResult?.missingRequiredHeadersCounter).toBe(2);
    const state = await importState(imp.id);
    expect(state?.status).toBe(DataImportStatus.ASSIGN);
    expect(state?.warnings).toEqual(expect.arrayContaining(expectedWarnings));
    expect(
      (
        expectFound(state, "import state").mapping as { headerKey: string }[]
      ).map((m) => m.headerKey)
    ).toEqual([
      "eventId",
      "title-de",
      "title-en",
      "organiser",
      "tax-event-type-1",
    ]);
  });

  it("D8 too few columns: file null, errors returned, the uploaded file is removed from csv/, the import stays CREATED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const before = csvFilesInSandbox();

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: CSV_TOO_FEW_COLUMNS,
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
    expect(await importState(imp.id)).toMatchObject({
      status: DataImportStatus.CREATED,
      fileId: null,
      mapping: [],
    });
  });

  it("POST /import without connectWith answers HTTP 400, not 500 (D9)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.rest.upload("/import", {
      file: { content: CSV_DE_VALID, filename: "orphan.csv", type: "text/csv" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(400);
    expect(await testDb().file.count()).toBe(0);
  });

  it("the File owner comes from the session, not from the form ownerId (D24)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const { administrator } = getBaseline().users;
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "de",
    });

    const res = await api.rest.importCsv({
      importId: imp.id,
      ownerId: administrator.id,
      content: CSV_DE_VALID,
      filename: "owner.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    const fileId = res.json<ImportUploadBody>().file?.id;
    expect(fileId).toEqual(expect.any(Number));
    expect(
      (await testDb().file.findUnique({ where: { id: fileId } }))?.ownerId
    ).toBe(editor.user.id);
  });
});

describe("POST /import access control (SEC-3, Q12, Q14, Q24)", () => {
  it("an anonymous upload with a valid CSV and ownerId is rejected with 401/403; no File row, nothing in csv/ (D20)", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.id,
      lang: "de",
    });
    const before = csvFilesInSandbox();

    const res = await api.rest.importCsv({
      importId: imp.id,
      ownerId: editor.id,
      content: CSV_DE_VALID,
      filename: "anon.csv",
    });

    expect([401, 403]).toContain(res.status);
    expect(await testDb().file.count()).toBe(0);
    expect(csvFilesInSandbox()).toEqual(before);
    expect(await importState(imp.id)).toMatchObject({
      status: DataImportStatus.CREATED,
      fileId: null,
    });
  });

  it("an anonymous upload cannot attach a CSV to an editor's import in ASSIGN; mapping, log, status and file stay unchanged (D21)", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const target = await editorsAssignedImport();
    const before = await importState(target.importId);

    const res = await api.rest.importCsv({
      importId: target.importId,
      ownerId: editor.id,
      content: CSV_DE_VALID,
      filename: "anon-attach.csv",
    });

    expect([401, 403]).toContain(res.status);
    expect(await importState(target.importId)).toEqual(before);
    expect(await testDb().file.count()).toBe(1);
  });

  it("a contributor session cannot upload into an editor's import; the import stays unchanged (D22)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const target = await editorsAssignedImport();
    const before = await importState(target.importId);

    const res = await api.rest.importCsv({
      importId: target.importId,
      content: CSV_DE_VALID,
      filename: "contributor.csv",
      as: contributor,
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await importState(target.importId)).toEqual(before);
    expect(await testDb().file.count()).toBe(1);
  });

  it("a second editor cannot attach a CSV to the first editor's import via connectWith; the import stays unchanged (D25)", async () => {
    const api = await startTestApi();
    const second = await getFactories().user({ role: "editor" });
    const session = await api.login(second.email, second.password);
    const target = await editorsAssignedImport();
    const before = await importState(target.importId);

    const res = await api.rest.importCsv({
      importId: target.importId,
      content: CSV_DE_VALID,
      filename: "second-editor.csv",
      as: session,
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await importState(target.importId)).toEqual(before);
    expect(await testDb().file.count()).toBe(1);
  });
});

describe("POST /import with a large CSV", () => {
  it("a valid CSV of about 1.1 MiB with CR-only line ends is stored", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const header =
      "Event ID;Title (EN);Description (EN);Dates (ISO);Organiser;Event type";
    const row = `e-1;Title;${"d".repeat(100)};2030-01-01;Org;Concert`;
    const content = [header, ...Array.from({ length: 10_000 }, () => row)].join(
      "\r"
    );
    expect(content.length).toBeGreaterThan(1024 * 1024);

    const res = await api.rest.importCsv({
      importId: imp.id,
      content,
      filename: "cr.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    expect(res.json<ImportUploadBody>().file).not.toBeNull();
  });
});
