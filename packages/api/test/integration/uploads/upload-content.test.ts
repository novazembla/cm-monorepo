/**
 * REST upload routes: the content check on the stored file (file-type plus the DOCX entry and CSV
 * text checks), the extension and type the server chooses, cleanup on every refusal, wrong field
 * names, size limits read per request, and the import route's answers for a file that is no CSV.
 */
import type { ImportUploadBody } from "../data-import-export/types";
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { apiModule } from "../../support/interleave";
import { sandboxPath } from "../../support/sandbox";
import { listStoredFiles, upload } from "../../support/uploads";
import { makeDocx } from "../../unit/uploads/zip";

const newFiles = (before: string[]) =>
  listStoredFiles().filter((f) => !before.includes(f));
const OLE = Buffer.from([
  0xd0,
  0xcf,
  0x11,
  0xe0,
  0xa1,
  0xb1,
  0x1a,
  0xe1,
  ...new Array(512).fill(0),
]);

const suggestionOwner = () =>
  getFactories().user({ role: "editor", ownsSubmittedSuggestions: true });

describe("an accepted upload stays on disk where its row says", () => {
  it("every route keeps the stored file named after the sniffed type, and nothing is left as .upload", async () => {
    const api = await startTestApi();
    await suggestionOwner();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const csv = sandboxPath("keep.csv");
    writeFileSync(
      csv,
      "Event ID;Title (EN);Description (EN);Dates (ISO);Organiser;Event type\n1;A;B;2030-01-01;O;T\n"
    );

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      as: editor,
    });
    await upload(api, "/profileImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      as: editor,
    });
    await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
    });
    await upload(api, "/file", {
      file: {
        content: "%PDF-1.4 x",
        filename: "a.pdf",
        type: "application/pdf",
      },
      as: editor,
    });
    await api.rest.importCsv({ importId: imp.id, csvPath: csv, as: editor });

    const files = listStoredFiles();
    expect(files.filter((f) => f.endsWith(".jpg"))).toHaveLength(3);
    expect(files.filter((f) => f.endsWith(".pdf"))).toHaveLength(1);
    expect(
      files.filter((f) => f.endsWith(".csv") && f.startsWith("csv/"))
    ).toHaveLength(1);
    expect(files.filter((f) => f.endsWith(".upload"))).toEqual([]);
    for (const row of [
      ...(await testDb().image.findMany()),
      ...(await testDb().file.findMany()),
    ]) {
      expect(
        files.some((f) =>
          String(
            (row.meta as { originalFilePath?: unknown }).originalFilePath
          ).endsWith(f)
        )
      ).toBe(true);
    }
  });
});

describe("images: the stored type and name come from the content", () => {
  it("a WebP posted to /image is accepted and stored as .webp with its own type", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const webp = sandboxPath("pic.webp");
    writeFileSync(
      webp,
      await sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 9, g: 9, b: 9 },
        },
      })
        .webp()
        .toBuffer()
    );

    const res = await upload(api, "/image", {
      file: { path: webp, type: "image/webp" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(200);
    const meta = (await testDb().image.findFirstOrThrow()).meta;
    expect(meta).toMatchObject({
      mimeType: "image/webp",
      originalFileName: expect.stringMatching(/\.webp$/),
    });
  });

  it("a JPEG named .png is stored as .jpg with the JPEG type: the client's name and type decide nothing", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, filename: "liar.png", type: "image/png" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(200);
    expect((await testDb().image.findFirstOrThrow()).meta).toMatchObject({
      mimeType: "image/jpeg",
      originalFileName: expect.stringMatching(/\.jpg$/),
    });
    expect(newFiles([]).filter((f) => f.endsWith(".upload"))).toEqual([]);
  });

  it("a PDF posted to /image is refused with 415 and leaves no file", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { content: "%PDF-1.4 x", filename: "a.jpg", type: "image/jpeg" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(415);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("a refused upload leaves no file on /profileImage and /suggestionImage either", async () => {
    const api = await startTestApi();
    await suggestionOwner();
    const session = await api.loginAs("contributor");
    const before = listStoredFiles();

    const profile = await upload(api, "/profileImage", {
      file: { content: "<html></html>", filename: "a.jpg", type: "image/jpeg" },
      fields: { ownerId: session.user.id },
      as: session,
    });
    const suggestion = await upload(api, "/suggestionImage", {
      file: { content: "<html></html>", filename: "a.jpg", type: "image/jpeg" },
    });

    expect([profile.status, suggestion.status]).toEqual([415, 415]);
    expect(newFiles(before)).toEqual([]);
  });

  it("the public /suggestionImage ignores Authorization (a bad token is no 401) and every field but image", async () => {
    const api = await startTestApi();
    const owner = await suggestionOwner();
    const img = await fixtureImages();

    const res = await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: 1,
        connectWith: { owner: { connect: { id: 1 } } },
        junk: "x",
      },
      token: "not.a.token",
    });

    expect(res.status).toBe(200);
    expect(await testDb().image.findFirstOrThrow()).toMatchObject({
      ownerId: owner.id,
      type: "suggestion",
    });
  });

  it("a wrong field name answers 400 and stores nothing", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      field: "photo",
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(400);
    expect(newFiles(before)).toEqual([]);
  });

  it("an unknown event id in connectWith is refused with the layer's 4xx, never 500, and the file is removed", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.user.id,
        connectWith: { heroImageEvents: { connect: { id: 999999 } } },
      },
      as: editor,
      order: "file-first",
    });

    expect(res.status).toBe(422);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("the size limit is read per request: a lowered maxFileSize applies to the next upload", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const { getApiConfig } =
      await apiModule<typeof import("../../../src/config")>("config");
    const rule = getApiConfig().uploads.images;
    const original = rule.maxFileSize;

    try {
      rule.maxFileSize = 100;
      const refused = await upload(api, "/image", {
        file: { path: img.jpeg, type: "image/jpeg" },
        fields: { ownerId: editor.user.id },
        as: editor,
      });
      rule.maxFileSize = original;
      const accepted = await upload(api, "/image", {
        file: { path: img.jpeg, type: "image/jpeg" },
        fields: { ownerId: editor.user.id },
        as: editor,
      });
      expect([refused.status, accepted.status]).toEqual([413, 200]);
    } finally {
      rule.maxFileSize = original;
    }
  });
});

describe("documents on /file", () => {
  it("a PDF, an OLE document and a DOCX are accepted and stored under their own extension", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const sent = [
      {
        content: "%PDF-1.4 hello",
        filename: "a.bin",
        type: "application/octet-stream",
      },
      { content: OLE, filename: "b.bin", type: "application/octet-stream" },
      {
        content: makeDocx(true),
        filename: "c.bin",
        type: "application/octet-stream",
      },
    ];
    const statuses: number[] = [];
    for (const file of sent)
      statuses.push(
        (
          await upload(api, "/file", {
            file,
            fields: { ownerId: editor.user.id },
            as: editor,
          })
        ).status
      );

    expect(statuses).toEqual([200, 200, 200]);
    const names = (
      await testDb().file.findMany({ orderBy: { id: "asc" } })
    ).map((f) => (f.meta as { originalFileName: string }).originalFileName);
    expect(names.map((n) => n.split(".").pop())).toEqual([
      "pdf",
      "doc",
      "docx",
    ]);
  });

  it("a ZIP that names wordprocessingml but holds no word/document.xml is refused with 415 and leaves no file", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/file", {
      file: {
        content: makeDocx(false),
        filename: "x.docx",
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(415);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
  });
});

describe("/import with a file that is no CSV", () => {
  it("a PDF answers 200 with file null and the error list; the import and the disk stay untouched", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const before = listStoredFiles();

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: "%PDF-1.4 hello",
      filename: "x.csv",
      as: editor,
      order: "file-first",
    });

    expect(res.status).toBe(200);
    expect(res.json()).toMatchObject({
      file: null,
      initialParseResult: {
        errors: [expect.any(String)],
        log: [],
        warnings: [],
        mapping: [],
      },
    });
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
    expect(
      await testDb().dataImport.findUniqueOrThrow({ where: { id: imp.id } })
    ).toMatchObject({ status: DataImportStatus.CREATED, fileId: null });
  });

  it("a Windows-1252 CSV is refused like any file that is no UTF-8 text", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "de",
    });

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: Buffer.from([
        0x61, 0x3b, 0xe4, 0x0a, 0x31, 0x3b, 0x32, 0x0a,
      ]) as unknown as string,
      filename: "x.csv",
      as: editor,
    });

    expect(res.status).toBe(200);
    expect(res.json<ImportUploadBody>().file).toBeNull();
    expect(res.json<ImportUploadBody>().initialParseResult.errors).toHaveLength(
      1
    );
  });

  it("an administrator cannot upload into another editor's import: 403, the file is removed", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const { editor } = getBaseline().users;
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.id,
      lang: "en",
    });
    const before = listStoredFiles();

    const res = await api.rest.importCsv({
      importId: imp.id,
      content: "a;b\n1;2\n",
      filename: "x.csv",
      as: admin,
      order: "file-first",
    });

    expect(res.status).toBe(403);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
  });

  it("an unknown import id answers 400 and removes the file", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await api.rest.importCsv({
      importId: 999999,
      content: "a;b\n1;2\n",
      filename: "x.csv",
      as: editor,
      order: "file-first",
    });

    expect(res.status).toBe(400);
    expect(newFiles(before)).toEqual([]);
  });

  it("the admin's order works: a valid CSV into the editor's own import moves it to ASSIGN", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const csv = sandboxPath("events.csv");
    writeFileSync(
      csv,
      "Event ID;Title (EN);Description (EN);Dates (ISO);Organiser;Event type\n1;A;B;2030-01-01;O;T\n"
    );

    const res = await api.rest.importCsv({
      importId: imp.id,
      csvPath: csv,
      as: editor,
      order: "file-first",
    });

    expect(res.status).toBe(200);
    expect(res.json<ImportUploadBody>().file?.id).toEqual(expect.any(Number));
    expect(
      (await testDb().dataImport.findUniqueOrThrow({ where: { id: imp.id } }))
        .status
    ).toBe(DataImportStatus.ASSIGN);
  });
});
