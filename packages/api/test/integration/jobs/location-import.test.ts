/**
 * Location CSV import (`src/scripts/processLocationDataImportFile.ts`) run in-process via
 * `runScript("processLocationDataImportFile", ["--importId=<id>"])`. The CSV is written
 * into the sandbox; the DataImport and File rows come from the factories (as after the
 * upload and the column assignment). Geocoding always goes to loopback stubs.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { dataImportHeadersLocation } from "@culturemap/core";
import { getFactories, sql, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import {
  geocoderConfig,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";
import { seedLocationTaxonomies } from "../location-import/helpers";

const KEYS = [
  "title-de",
  "title-en",
  "description-de",
  "description-en",
  "tax-type-1",
  "street1",
  "houseNumber",
  "postCode",
  "city",
];

let nominatim: GeocoderStub;
let here: GeocoderStub;
let komoot: GeocoderStub;

beforeAll(async () => {
  nominatim = await startGeocoderStub("nominatim");
  here = await startGeocoderStub("here");
  komoot = await startGeocoderStub("komoot");
});

// a configured install: `taxMapping` names the location taxonomies the import reads
beforeEach(async () => {
  await seedLocationTaxonomies();
});

const scriptConfig = () => ({
  ...geocoderConfig(nominatim, here, komoot),
  geoCodingThrottle: 0,
});

let csvCounter = 0;

/** CSV with the English header labels, `;`-separated, one `###` column; returns the File path. */
function writeCsv(rows: Record<string, string>[]): string {
  const header = [
    "###",
    ...KEYS.map((k) => dataImportHeadersLocation[k].en),
  ].join(";");
  const lines = rows.map((r, i) =>
    [String(i + 1), ...KEYS.map((k) => r[k] ?? "")].join(";")
  );
  const dir = sandboxPath("csv", "locations");
  mkdirSync(dir, { recursive: true });
  const path = resolve(
    dir,
    `locations-${Date.now().toString(36)}-${(csvCounter += 1)}.csv`
  );
  writeFileSync(path, [header, ...lines].join("\n") + "\n");
  return path;
}

const mapping = () =>
  KEYS.map((k) => ({
    header: dataImportHeadersLocation[k].en,
    headerKey: k,
    row: "",
    match: k,
  }));

async function seedLocationImport(o: {
  rows: Record<string, string>[];
  status?: number;
  mapping?: object[];
}) {
  const f = getFactories();
  const file = await f.file({ path: writeCsv(o.rows) });
  const imp = await f.dataImport({
    type: "location",
    status: o.status ?? DataImportStatus.PROCESS,
    fileId: file.id,
    mapping: o.mapping ?? mapping(),
  });
  return imp.id;
}

const runImport = (importId: number) =>
  runScript("processLocationDataImportFile", [`--importId=${importId}`], {
    config: scriptConfig(),
  });

/** Runs and reports whether the CLI would have exited 0 (resolved) or 1 (rejected). */
const runSettled = async (importId: number) => {
  try {
    await runImport(importId);
    return { exitedZero: true };
  } catch {
    return { exitedZero: false };
  }
};

const importRow = (id: number) =>
  testDb().dataImport.findUnique({ where: { id } });

const ROW = {
  "title-de": "Haus am See",
  "title-en": "Haus am See",
  "description-de": "Beschreibung",
  "description-en": "Description",
  street1: "Unter den Linden",
  houseNumber: "1",
  postCode: "10117",
  city: "Berlin",
};

describe("location import: existing locations with missing JSON data", () => {
  it("updates an existing location (control: stored address and social media present)", async () => {
    const loc = await getFactories().location({ title: "Haus am See" });
    const importId = await seedLocationImport({ rows: [ROW] });

    await runSettled(importId);

    const row = await importRow(importId);
    expect(row?.errors).toEqual([]);
    expect(row?.status).toBe(DataImportStatus.PROCESSED);
    expect(
      (await testDb().location.findUnique({ where: { id: loc.id } }))
        ?.description_en
    ).toContain("Description");
  });

  it("[BUG] F20 an existing location without stored social media data is updated without a row error", async () => {
    const loc = await getFactories().location({ title: "Haus am See" });
    await sql(`UPDATE "Location" SET "socialMedia" = NULL WHERE id = $1`, [
      loc.id,
    ]);
    const importId = await seedLocationImport({ rows: [ROW] });

    await runSettled(importId);

    const row = await importRow(importId);
    expect(row?.errors).toEqual([]);
    expect(row?.status).toBe(DataImportStatus.PROCESSED);
  });

  it("[BUG] F20 an existing location without a stored address is updated without a row error", async () => {
    const loc = await getFactories().location({ title: "Haus am See" });
    await sql(`UPDATE "Location" SET "address" = NULL WHERE id = $1`, [loc.id]);
    const importId = await seedLocationImport({ rows: [ROW] });

    await runSettled(importId);

    const row = await importRow(importId);
    expect(row?.errors).toEqual([]);
    expect(row?.status).toBe(DataImportStatus.PROCESSED);
  });
});

describe("location import: run status and exit code", () => {
  it("[BUG] KB-501 a run on an import that is not in PROCESS leaves its status unchanged", async () => {
    const importId = await seedLocationImport({
      rows: [ROW],
      status: DataImportStatus.PROCESSING,
    });

    const res = await runSettled(importId);

    expect(res.exitedZero).toBe(false);
    expect((await importRow(importId))?.status).toBe(
      DataImportStatus.PROCESSING
    );
  });

  it("a run without --importId is refused (exit 1)", async () => {
    await expect(
      runScript("processLocationDataImportFile", [], { config: scriptConfig() })
    ).rejects.toThrow(/importId/);
  });

  it("[BUG] KB-502 an import that ends in ERROR exits non-zero (empty column mapping)", async () => {
    const importId = await seedLocationImport({ rows: [ROW], mapping: [] });

    const res = await runSettled(importId);

    const row = await importRow(importId);
    if (row?.status !== DataImportStatus.ERROR)
      throw new Error(
        `setup: expected the import to end in ERROR, got ${row?.status}`
      );
    expect(res.exitedZero).toBe(false);
  });

  it("an import without a file ends in ERROR and exits non-zero", async () => {
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
      mapping: mapping(),
    });

    const res = await runSettled(imp.id);

    expect((await importRow(imp.id))?.status).toBe(DataImportStatus.ERROR);
    expect(res.exitedZero).toBe(false);
  });
});
