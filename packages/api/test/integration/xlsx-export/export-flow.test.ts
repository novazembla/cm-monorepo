/**
 * WP5 – XLSX event export: lifecycle, filters, access (plan Appendix E:
 * XLS-c1–c7, c16–c18). Columns and labels: export-columns.test.ts.
 * Download: export-download.test.ts.
 */
import { existsSync, mkdtempSync } from "node:fs";
import { basename, join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  dataExportCreateMutationGQL,
  dataExportReadQueryGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataExportStatus, PublishStatus } from "../../support/factories";
import { listSandboxFiles, sandboxDir } from "../../support/sandbox";
import {
  COL,
  cell,
  clearExportsDir,
  createExport,
  exportRow,
  readExportSheet,
  runExport,
  text,
} from "./helpers";

const ids = (rows: unknown[][]) => rows.map((r) => Number(cell(r, COL.id)));

const EN_HEADER = [
  "ID",
  "Publish state",
  "Last update",
  "Title (DE)",
  "Title (EN)",
  // Column 6 is asserted by "[BUG] XLS-4" (export-columns.test.ts); today it carries a typo.
  expect.any(String),
  "Location (ID)",
  "Location title (DE)",
  "Location title (EN)",
  "Description (DE)",
  "Description (EN)",
  "Organiser",
  "Event location",
  "Dates",
  "Dates (ISO)",
  "Free Entry",
  ...Array.from({ length: 10 }, (_, i) => `Event Type ${i + 1}`),
  "Featured image",
];

const DE_HEADER = [
  "ID",
  "Publikations Status",
  "Letzte Aktualisierung",
  "Titel (DE)",
  "Titel (EN)",
  "Veranstaltungsort ID",
  "Kartenpunkt (ID)",
  "Kartenpunkttitel (DE)",
  "Kartenpunkttitel (EN)",
  "Beschreibung (DE)",
  "Beschreibung (EN)",
  "Veranstalter",
  "Veranstaltungsort",
  "Termine",
  "Termine (ISO)",
  "Eintritt Frei",
  ...Array.from({ length: 10 }, (_, i) => `Veranstaltungsart ${i + 1}`),
  "Poster Bild",
];

describe("XLSX event export: lifecycle and filters", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("XLS-c1 exports 3 events in English: sheet Export, 27-column header, 3 rows, PROCESSED with File", async () => {
    const f = getFactories();
    const events = [
      await f.event({ title: "Alpha" }),
      await f.event({ title: "Bravo" }),
      await f.event({ title: "Charlie" }),
    ];
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const id = await createExport({
      as: editor,
      lang: "en",
      meta: { pageIndex: 0, pageSize: 50 },
    });

    expect(await runExport(id)).toBeNull();

    const { sheet, sheetNames, path, fileName } = await readExportSheet(id);
    expect(sheetNames).toEqual(["Export"]);
    expect(sheet.header).toHaveLength(27);
    expect(sheet.header).toEqual(EN_HEADER);
    expect(sheet.data).toHaveLength(3);
    expect(ids(sheet.data).sort((a, b) => a - b)).toEqual(
      events.map((e) => e.id)
    );

    // file on disk = the File row's name, in <cwd>/public/exports
    expect(fileName).toMatch(/^export-[0-9a-zA-Z]{24}\.xlsx$/);
    expect(basename(path)).toBe(fileName);
    expect(path).toBe(join(sandboxDir(), "public/exports", fileName));
    expect(listSandboxFiles("public/exports")).toEqual([fileName]);

    const row = await exportRow(id);
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    expect(row?.fileId).toBeTruthy();
    expect(row?.file?.ownerId).toBe(editor.user.id);

    const read = await api.gql(
      dataExportReadQueryGQL,
      { id, type: "event" },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    expect(read.data.dataExportRead.status).toBe(DataExportStatus.PROCESSED);
    expect(read.data.dataExportRead.file.meta.originalFileName).toBe(fileName);
    expect(
      new URL(
        read.data.dataExportRead.file.meta.originalFileUrl
      ).pathname.endsWith(`/${fileName}`)
    ).toBe(true);
  });

  it("XLS-c2 exports in German: DE header row, Ja/Nein, German status labels", async () => {
    const f = getFactories();
    const free = await f.event({
      isFree: true,
      status: PublishStatus.PUBLISHED,
    });
    const paid = await f.event({ isFree: false, status: PublishStatus.DRAFT });
    const review = await f.event({ status: PublishStatus.FORREVIEW });
    const id = await createExport({ as: "editor", lang: "de" });

    expect(await runExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(sheet.header).toEqual(DE_HEADER);
    const byId = new Map(sheet.data.map((r) => [Number(cell(r, COL.id)), r]));
    expect(text(byId.get(free.id), COL.isFree)).toBe("Ja");
    expect(text(byId.get(paid.id), COL.isFree)).toBe("Nein");
    expect(text(byId.get(free.id), COL.status)).toBe("Publiziert");
    expect(text(byId.get(paid.id), COL.status)).toBe("Entwurf");
    expect(text(byId.get(review.id), COL.status)).toBe("Zur Kontrolle");
  });

  it("XLS-c3 meta.where (keyword + status + term, SPA shape) exports only matching events", async () => {
    const f = getFactories();
    const [konzert, theater] = getBaseline().eventType.terms;
    const a = await f.event({
      title: "Jazz Night",
      status: PublishStatus.PUBLISHED,
      termIds: [konzert.id],
    });
    const b = await f.event({
      title: "JAZZ Brunch",
      status: PublishStatus.PUBLISHED,
      termIds: [konzert.id, theater.id],
    });
    await f.event({
      title: "Jazz Draft",
      status: PublishStatus.DRAFT,
      termIds: [konzert.id],
    }); // wrong status
    await f.event({
      title: "Jazz Play",
      status: PublishStatus.PUBLISHED,
      termIds: [theater.id],
    }); // wrong term
    await f.event({
      title: "Rock Night",
      status: PublishStatus.PUBLISHED,
      termIds: [konzert.id],
    }); // wrong keyword

    const id = await createExport({
      as: "editor",
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: {
          AND: [
            { fullText: { contains: "jazz", mode: "insensitive" } },
            { status: { in: [PublishStatus.PUBLISHED] } },
            { terms: { some: { id: { in: [konzert.id] } } } },
          ],
        },
      },
    });

    expect(await runExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data).sort((x, y) => x - y)).toEqual([a.id, b.id]);
  });

  it("XLS-c4 meta.orderBy sets the row order", async () => {
    const f = getFactories();
    const charlie = await f.event({ title: "Charlie" });
    const alpha = await f.event({ title: "Alpha" });
    const bravo = await f.event({ title: "Bravo" });
    const id = await createExport({
      as: "editor",
      lang: "en",
      meta: { pageIndex: 0, pageSize: 50, orderBy: { title_en: "asc" } },
    });

    expect(await runExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data)).toEqual([alpha.id, bravo.id, charlie.id]);
  });

  it("XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events", async () => {
    const f = getFactories();
    for (let i = 0; i < 5; i += 1) await f.event();
    const id = await createExport({
      as: "editor",
      meta: { pageIndex: 0, pageSize: 2 },
    });

    expect(await runExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(sheet.data).toHaveLength(5);
  });

  it("XLS-c6 a contributor's export contains only the contributor's own events", async () => {
    const f = getFactories();
    const { users } = getBaseline();
    const own1 = await f.event({ ownerId: users.contributor.id });
    const own2 = await f.event({
      ownerId: users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    await f.event({ ownerId: users.editor.id });
    await f.event({ ownerId: users.administrator.id });
    const id = await createExport({ as: "contributor" });

    expect(await runExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data).sort((x, y) => x - y)).toEqual([own1.id, own2.id]);
  });

  it("XLS-c7 an export owned by a `user` ends in ERROR with Access denied and writes no file", async () => {
    const f = getFactories();
    await f.event();
    // `user` lacks eventCreate, so dataExportCreate is not possible over GraphQL: create the row directly.
    const exp = await f.dataExport({
      status: DataExportStatus.PROCESS,
      ownerId: getBaseline().users.user.id,
    });

    const err = await runExport(exp.id);

    expect(err).not.toBeNull();
    const row = await exportRow(exp.id);
    expect(row?.status).toBe(DataExportStatus.ERROR);
    expect(JSON.stringify(row?.errors)).toContain("Access denied");
    expect(row?.fileId).toBeNull();
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });

  it("XLS-c16 zero matches: PROCESSED, no File row, nothing in public/exports", async () => {
    const f = getFactories();
    await f.event({ title: "Jazz" });
    const id = await createExport({
      as: "editor",
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: { fullText: { contains: "no-such-event", mode: "insensitive" } },
      },
    });

    expect(await runExport(id)).toBeNull();

    const row = await exportRow(id);
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    expect(row?.fileId).toBeNull();
    expect(await testDb().file.count()).toBe(0);
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });

  it("[BUG] XLS-2 export succeeds when <cwd>/public does not exist (export directory is created)", async () => {
    const f = getFactories();
    await f.event();
    const id = await createExport({ as: "editor" });
    // A base dir without public/: the script writes to <baseDir>/public/exports.
    const baseDir = mkdtempSync(join(sandboxDir(), "no-public-"));

    const err = await runExport(id, { config: { baseDir } });
    const row = await exportRow(id);

    expect({ err, status: row?.status }).toEqual({
      err: null,
      status: DataExportStatus.PROCESSED,
    });
    const { path } = await readExportSheet(id);
    expect(path.startsWith(join(baseDir, "public/exports/"))).toBe(true);
    expect(existsSync(path)).toBe(true);
  });

  it("XLS-c18 run() rejects for an export that is not in PROCESS and writes no file", async () => {
    const f = getFactories();
    await f.event();
    const exp = await f.dataExport({ status: DataExportStatus.PROCESSED });

    const err = await runExport(exp.id);

    expect(err).not.toBeNull();
    expect(await testDb().file.count()).toBe(0);
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });

  it("a run on an export not in PROCESS leaves its status unchanged", async () => {
    const f = getFactories();
    await f.event();
    // PROCESSING = another script run is working on it (housekeeping race, 03 §1.2); PROCESSED = already done.
    const processing = await f.dataExport({
      status: DataExportStatus.PROCESSING,
    });
    const processed = await f.dataExport({
      status: DataExportStatus.PROCESSED,
    });

    await runExport(processing.id);
    await runExport(processed.id);

    expect({
      processing: (await exportRow(processing.id))?.status,
      processed: (await exportRow(processed.id))?.status,
    }).toEqual({
      processing: DataExportStatus.PROCESSING,
      processed: DataExportStatus.PROCESSED,
    });
  });
});

describe("the filter stored with an export", () => {
  it("an editor's export filtered on the owner's password hash prefix gives the same result for a matching and a non-matching prefix", async () => {
    await getFactories().event({
      status: PublishStatus.PUBLISHED,
      ownerId: getBaseline().users.administrator.id,
    });
    const observe = async (prefix: string) => {
      try {
        const id = await createExport({
          as: "editor",
          meta: {
            pageIndex: 0,
            pageSize: 50,
            where: { owner: { password: { startsWith: prefix } } },
          },
        });
        await runExport(id);
        return ids((await readExportSheet(id)).sheet.data).sort(
          (a, b) => a - b
        );
      } catch {
        return [];
      }
    };

    expect(await observe("$2")).toEqual(await observe("not-a-hash-prefix"));
  });

  it("dataExportCreate refuses a stored filter that the events list refuses and stores no export; a filter the list allows is stored", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const create = (meta: Record<string, unknown>) =>
      api.gql(
        dataExportCreateMutationGQL,
        { data: { title: "x", lang: "en", type: "event", meta } },
        { as: editor }
      );

    const refused = [
      await create({ where: { owner: { password: { startsWith: "$2" } } } }),
      await create({
        where: {
          locations: { some: { owner: { password: { startsWith: "$2" } } } },
        },
      }),
      await create({ orderBy: { owner: { password: "asc" } } }),
    ];
    expect(refused.map((r) => r.errors?.[0]?.message)).toEqual([
      "Invalid where input",
      "Invalid where input",
      "Invalid orderBy input",
    ]);
    expect(await testDb().dataExport.count()).toBe(0);

    const allowed = await create({
      where: { status: PublishStatus.PUBLISHED },
      orderBy: { updatedAt: "desc" },
    });
    expect(allowed.errors).toBeUndefined();
  });

  it("a contributor's export cannot reach other users through a relation of an own event", async () => {
    const api = await startTestApi();
    const res = await api.gql(
      dataExportCreateMutationGQL,
      {
        data: {
          title: "x",
          lang: "en",
          type: "event",
          meta: {
            where: {
              locations: {
                some: { owner: { password: { startsWith: "$2" } } },
              },
            },
          },
        },
      },
      { as: await api.loginAs("contributor") }
    );
    expect(res.errors?.[0]?.message).toBe("Invalid where input");
  });

  it("a run of an export stored with a refused filter ends in ERROR, writes no file and runs no query on it", async () => {
    await getFactories().event({
      status: PublishStatus.PUBLISHED,
      ownerId: getBaseline().users.administrator.id,
    });
    const exp = await getFactories().dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
      ownerId: getBaseline().users.editor.id,
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: { owner: { password: { startsWith: "$2" } } },
      },
    });

    const err = await runExport(exp.id);

    expect(err).not.toBeNull();
    const row = await exportRow(exp.id);
    expect(row?.status).toBe(DataExportStatus.ERROR);
    expect(JSON.stringify(row?.errors)).toContain("Invalid where input");
    expect(JSON.stringify(row?.log ?? [])).not.toContain(
      "Attempting to export"
    );
    expect(row?.fileId).toBeNull();
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });
});
