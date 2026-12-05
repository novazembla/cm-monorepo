/**
 * Location XLSX export -> `;` CSV -> location CSV import (plan Appendix D: L-XLS18).
 * The exported location is deleted before the import, so the import creates it anew
 * (a re-import of an existing location is a different flow). Geocoding goes to a
 * loopback Nominatim stub; both provider keys point at it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dataImportHeadersLocation } from "@culturemap/core";
import { getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import {
  geocoderConfig,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import {
  COLUMN_COUNT,
  clearExportsDir,
  exportRows,
  locationTaxonomies,
} from "./helpers";

let nominatim: GeocoderStub;
let here: GeocoderStub;
let komoot: GeocoderStub;

beforeAll(async () => {
  nominatim = await startGeocoderStub("nominatim");
  here = await startGeocoderStub("here");
  komoot = await startGeocoderStub("komoot");
});

const importConfig = () => ({
  ...geocoderConfig(nominatim, here, komoot),
  geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" },
  geoCodingThrottle: 0,
});

const csvCell = (v: unknown): string => {
  const s =
    v === null || v === undefined
      ? ""
      : v instanceof Date
        ? v.toISOString()
        : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** Writes the sheet as a `;`-separated CSV (every row padded to the full column count). */
function sheetToCsv(rows: unknown[][]): string {
  const dir = sandboxPath("csv", "location-round-trip");
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, `round-trip-${Date.now().toString(36)}.csv`);
  const lines = rows.map((r) =>
    Array.from({ length: COLUMN_COUNT }, (_, i) => csvCell(r[i])).join(";")
  );
  writeFileSync(path, `${lines.join("\n")}\n`);
  return path;
}

/** Column assignment as the import mapping screen stores it: every header the import knows, matched to its key. */
function mappingFor(header: unknown[], lang: "de" | "en") {
  return Object.keys(dataImportHeadersLocation)
    .filter((k) => header.includes(dataImportHeadersLocation[k][lang]))
    .map((k) => ({
      header: dataImportHeadersLocation[k][lang],
      headerKey: k,
      row: "",
      match: k,
    }));
}

describe("location XLSX export: round trip", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("a German export converted to a `;` CSV and imported gives the same title, address and terms (L-XLS18)", async () => {
    const f = getFactories();
    const { type, audience, agency } = await locationTaxonomies();
    const [museum, buehne] = type.terms;
    const termIds = [
      museum.id,
      buehne.id,
      ...audience.terms.map((t) => t.id),
      agency.terms[0].id,
    ];
    const address = {
      co: "",
      street1: "Unter den Linden",
      street2: "Hinterhaus",
      houseNumber: "4a",
      postCode: "10117",
      city: "Berlin",
    };
    const loc = await f.location({
      title: "Haus der Kulturen",
      address,
      terms: termIds,
      primaryTerms: [buehne.id],
    });

    const { sheet } = await exportRows("de");
    expect(sheet.data).toHaveLength(1);
    await testDb().location.delete({ where: { id: loc.id } });

    const csvPath = sheetToCsv(sheet.rows);
    const file = await f.file({ path: csvPath });
    const imp = await f.dataImport({
      type: "location",
      lang: "de",
      status: DataImportStatus.PROCESS,
      fileId: file.id,
      mapping: mappingFor(sheet.header, "de"),
    });

    await runScript("processLocationDataImportFile", [`--importId=${imp.id}`], {
      config: importConfig(),
    });

    const importRecord = await testDb().dataImport.findUnique({
      where: { id: imp.id },
    });
    expect(importRecord?.errors).toEqual([]);
    const created = await testDb().location.findMany({
      include: { terms: true, primaryTerms: true },
    });
    expect(created).toHaveLength(1);
    const [again] = created;
    expect({ de: again.title_de, en: again.title_en }).toEqual({
      de: "Haus der Kulturen",
      en: "Haus der Kulturen",
    });
    expect(again.address).toEqual(address);
    expect(again.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [...termIds].sort((a, b) => a - b)
    );
    expect(again.primaryTerms.map((t) => t.id)).toEqual([buehne.id]);
  });
});
