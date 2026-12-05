/**
 * Location XLSX export: lifecycle, header rows, filters, access, zero matches and a
 * refused run (plan Appendix D: L-XLS1–L-XLS7, L-XLS15, L-XLS16).
 * The PROCESS control, the status of a refused run and the missing `public/` folder are
 * pinned in `jobs/location-export.test.ts`.
 */
import { expectData } from "../../support/graphql-result";
import type { ImportExportData } from "../data-import-export/types";
import { basename, join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dataExportReadQueryGQL } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataExportStatus, PublishStatus } from "../../support/factories";
import { listSandboxFiles, sandboxDir } from "../../support/sandbox";
import {
  COL,
  COLUMN_COUNT,
  clearExportsDir,
  createLocationExport,
  exportRow,
  ids,
  locationTaxonomies,
  readExportSheet,
  rowsById,
  runLocationExport,
  text,
} from "./helpers";

// a configured install: `taxMapping` names the location taxonomies the export reads
let tax: Awaited<ReturnType<typeof locationTaxonomies>>;
beforeEach(async () => {
  tax = await locationTaxonomies();
});

const n = (count: number, label: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => label(i + 1));

const EN_HEADER = [
  "ID",
  "Publish state",
  "Last update",
  "Longitude",
  "Latitude",
  "Title (DE)",
  "Title (EN)",
  "Name of Agency",
  "Type of Agency (1)",
  "Type of Agency (2)",
  "Type (primary)",
  ...n(4, (i) => `Type (${i + 1})`),
  ...n(8, (i) => `Audience (${i})`),
  "C/O",
  "Street (1)",
  "Street (2)",
  "House number",
  "Post code",
  "City",
  "Telefone number (1)",
  "Telefone number (2)",
  "E-Mail (1)",
  "E-Mail (2)",
  "Description (DE)",
  "Description (EN)",
  "Offers (DE)",
  "Offers (EN)",
  "Accessibility Info (DE)",
  "Accessibility Info (EN)",
  "Website",
  "Facebook",
  "Instagram",
  "Bluesky",
  "Youtube",
  "Berlin.de Event Location Nummer",
  "Featured image",
  ...n(10, (i) => `Further images (${i})`),
];

const DE_HEADER = [
  "ID",
  "Publikations Status",
  "Letzte Aktualisierung",
  "Längengrad",
  "Breitengrad",
  "Name der Einrichtung (DE)",
  "Name der Einrichtung (EN)",
  "Name des Trägers",
  "Trägerart (1)",
  "Trägerart (2)",
  "Einrichtungsart (primär)",
  ...n(4, (i) => `Einrichtungsart (${i + 1})`),
  ...n(8, (i) => `Angebote für (${i})`),
  "C/O",
  "Straße (1)",
  "Straße (2)",
  "Hausnummer",
  "PLZ",
  "Ort",
  "Telefonnummer (1)",
  "Telefonnummer (2)",
  "E-Mailadresse (1)",
  "E-Mailadresse (2)",
  "Kurzbeschreibung (DE)",
  "Kurzbeschreibung (EN)",
  "Angebotsbeschreibung (DE)",
  "Angebotsbeschreibung (EN)",
  "Barrierefreiheit (DE)",
  "Barrierefreiheit (EN)",
  "Webseite",
  "Facebook",
  "Instagram",
  "Bluesky",
  "Youtube",
  "Berlin.de Veranstaltungsort Nummer",
  "Poster Bild",
  ...n(10, (i) => `Bilder (${i})`),
];

describe("location XLSX export: lifecycle and filters", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("exports 3 locations in English: sheet Export, the English header row, 3 rows, PROCESSED with a File whose URL ends with the file name (L-XLS1)", async () => {
    const f = getFactories();
    const locations = [
      await f.location({ title: "Alpha" }),
      await f.location({ title: "Bravo" }),
      await f.location({ title: "Charlie" }),
    ];
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const id = await createLocationExport({ as: editor, lang: "en" });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet, sheetNames, path, fileName } = await readExportSheet(id);
    expect(sheetNames).toEqual(["Export"]);
    expect(EN_HEADER).toHaveLength(COLUMN_COUNT);
    expect(sheet.header).toEqual(EN_HEADER);
    expect(sheet.data).toHaveLength(3);
    expect(ids(sheet.data).sort((a, b) => a - b)).toEqual(
      locations.map((l) => l.id)
    );

    expect(fileName).toMatch(/^export-[0-9a-zA-Z]{24}\.xlsx$/);
    expect(basename(path)).toBe(fileName);
    expect(path).toBe(join(sandboxDir(), "public/exports", fileName));
    expect(listSandboxFiles("public/exports")).toEqual([fileName]);

    const row = await exportRow(id);
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    expect(row?.file?.ownerId).toBe(editor.user.id);

    const read = await api.gql<ImportExportData>(
      dataExportReadQueryGQL,
      { id, type: "location" },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    expect(expectData<ImportExportData>(read).dataExportRead.status).toBe(
      DataExportStatus.PROCESSED
    );
    expect(
      expectData<ImportExportData>(read).dataExportRead.file.meta
        .originalFileName
    ).toBe(fileName);
    expect(
      new URL(
        expectData<ImportExportData>(read).dataExportRead.file.meta
          .originalFileUrl
      ).pathname.endsWith(`/exports/${fileName}`)
    ).toBe(true);
  });

  it("exports in German: the German header row and German status labels (L-XLS2)", async () => {
    const f = getFactories();
    const published = await f.location({ status: PublishStatus.PUBLISHED });
    const draft = await f.location({ status: PublishStatus.DRAFT });
    const review = await f.location({ status: PublishStatus.FORREVIEW });
    const id = await createLocationExport({ as: "editor", lang: "de" });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(sheet.header).toEqual(DE_HEADER);
    const byId = rowsById(sheet);
    expect(
      [published, draft, review].map((l) => text(byId.get(l.id), COL.status))
    ).toEqual(["Publiziert", "Entwurf", "Zur Kontrolle"]);
  });

  it("meta.where (keyword + status + term, Locations list shape) exports only the matching locations (L-XLS3)", async () => {
    const f = getFactories();
    const { type } = tax;
    const [museum, stage] = type.terms;
    const a = await f.location({
      title: "Haus am See",
      status: PublishStatus.PUBLISHED,
      terms: [museum.id],
    });
    const b = await f.location({
      title: "HAUS der Kultur",
      status: PublishStatus.PUBLISHED,
      terms: [museum.id, stage.id],
    });
    await f.location({
      title: "Haus im Entwurf",
      status: PublishStatus.DRAFT,
      terms: [museum.id],
    }); // wrong status
    await f.location({
      title: "Haus der Bühne",
      status: PublishStatus.PUBLISHED,
      terms: [stage.id],
    }); // wrong term
    await f.location({
      title: "Galerie West",
      status: PublishStatus.PUBLISHED,
      terms: [museum.id],
    }); // wrong keyword

    const id = await createLocationExport({
      as: "editor",
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: {
          AND: [
            { fullText: { contains: "haus", mode: "insensitive" } },
            { status: { in: [PublishStatus.PUBLISHED] } },
            { terms: { some: { id: { in: [museum.id] } } } },
          ],
        },
      },
    });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data).sort((x, y) => x - y)).toEqual([a.id, b.id]);
  });

  it("meta.orderBy sets the row order (L-XLS4)", async () => {
    const f = getFactories();
    const charlie = await f.location({ title: "Charlie" });
    const alpha = await f.location({ title: "Alpha" });
    const bravo = await f.location({ title: "Bravo" });
    const id = await createLocationExport({
      as: "editor",
      meta: { pageIndex: 0, pageSize: 50, orderBy: { title_en: "asc" } },
    });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data)).toEqual([alpha.id, bravo.id, charlie.id]);
  });

  it("meta.pageSize 2 with 5 matches exports all 5 locations (L-XLS5)", async () => {
    const f = getFactories();
    for (let i = 0; i < 5; i += 1) await f.location();
    const id = await createLocationExport({
      as: "editor",
      meta: { pageIndex: 1, pageSize: 2 },
    });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(sheet.data).toHaveLength(5);
  });

  it("a contributor's export contains only the contributor's own locations (L-XLS6)", async () => {
    const f = getFactories();
    const { users } = getBaseline();
    const own1 = await f.location({ ownerId: users.contributor.id });
    const own2 = await f.location({
      ownerId: users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    await f.location({ ownerId: users.editor.id });
    await f.location({ ownerId: users.administrator.id });
    const id = await createLocationExport({ as: "contributor" });

    expect(await runLocationExport(id)).toBeNull();

    const { sheet } = await readExportSheet(id);
    expect(ids(sheet.data).sort((x, y) => x - y)).toEqual([own1.id, own2.id]);
  });

  it("an export owned by a `user` ends in ERROR with Access denied and writes no file (L-XLS7)", async () => {
    const f = getFactories();
    await f.location();
    // `user` lacks locationCreate, so dataExportCreate is refused over GraphQL: create the row directly.
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      ownerId: getBaseline().users.user.id,
    });

    const err = await runLocationExport(exp.id);

    expect(err).not.toBeNull();
    const row = await exportRow(exp.id);
    expect(row?.status).toBe(DataExportStatus.ERROR);
    expect(JSON.stringify(row?.errors)).toContain("Access denied");
    expect(row?.fileId).toBeNull();
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });

  it("zero matches: PROCESSED, no File row, nothing in public/exports (L-XLS15)", async () => {
    const f = getFactories();
    await f.location({ title: "Haus am See" });
    const id = await createLocationExport({
      as: "editor",
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: {
          fullText: { contains: "no-such-location", mode: "insensitive" },
        },
      },
    });

    expect(await runLocationExport(id)).toBeNull();

    const row = await exportRow(id);
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    expect(row?.fileId).toBeNull();
    expect(await testDb().file.count()).toBe(0);
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });
});

describe("location XLSX export: a refused run", () => {
  it("a run refused because the export is not in PROCESS leaves its log and errors untouched (L-XLS16)", async () => {
    const f = getFactories();
    await f.location();
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESSED,
    });
    await testDb().dataExport.update({
      where: { id: exp.id },
      data: {
        log: ["Starting to process export.", "Export finished"],
        errors: [],
      },
    });

    const err = await runLocationExport(exp.id);
    if (err === null)
      throw new Error("setup: the run on a PROCESSED export was not refused");

    const after = await exportRow(exp.id);
    expect({ log: after?.log, errors: after?.errors }).toEqual({
      log: ["Starting to process export.", "Export finished"],
      errors: [],
    });
  });
});

describe("location XLSX export: the filter stored with an export", () => {
  it("dataExportCreate refuses a stored filter that the locations list refuses; a run of a stored one ends in ERROR and writes no file", async () => {
    const f = getFactories();
    await f.location({ ownerId: getBaseline().users.administrator.id });
    await expect(
      createLocationExport({
        as: "editor",
        meta: {
          pageIndex: 0,
          pageSize: 50,
          where: { owner: { password: { startsWith: "$2" } } },
        },
      })
    ).rejects.toThrow("Invalid where input");
    expect(await testDb().dataExport.count()).toBe(0);

    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      ownerId: getBaseline().users.editor.id,
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: { owner: { password: { startsWith: "$2" } } },
      },
    });

    expect(await runLocationExport(exp.id)).not.toBeNull();
    const row = await exportRow(exp.id);
    expect(row?.status).toBe(DataExportStatus.ERROR);
    expect(JSON.stringify(row?.errors)).toContain("Invalid where input");
    expect(row?.fileId).toBeNull();
    expect(listSandboxFiles("public/exports")).toEqual([]);
  });
});
