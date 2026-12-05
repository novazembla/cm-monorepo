/**
 * Helpers for the location CSV import script tests (`processLocationDataImportFile`).
 *
 * Flow per test (as the admin app does it): dataImportCreate (type "location") →
 * POST /import (fixture CSV from `fixtures/csv-locations/`) → dataImportUpdate (mapping +
 * PROCESS) → runScript("processLocationDataImportFile", ["--importId=<id>"]) with the
 * HERE stub as the geocoder for both provider keys and no throttle.
 *
 * Setup problems throw plain Errors (not expect failures), so a broken arrange step can
 * never pass as an expected `[BUG]` assertion failure.
 */
import type { ImportUploadBody } from "../data-import-export/types";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  dataImportCreateMutationGQL,
  dataImportHeadersLocation,
  dataImportReadQueryGQL,
  dataImportUpdateMutationGQL,
} from "@culturemap/core";
import { startTestApi, type Session, type TestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import {
  geocoderConfig,
  hereItems,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";

export { DataImportStatus, PublishStatus } from "../../support/factories";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CSV_DIR = resolve(HERE, "../../fixtures/csv-locations");
export const csvFixture = (name: string): string => resolve(CSV_DIR, name);

export interface MappingEntry {
  header: string;
  headerKey: string;
  row: string;
  match: string;
}

export interface ImportRead {
  id: number;
  status: number;
  log: string[];
  warnings: string[];
  errors: string[];
  mapping: MappingEntry[];
}

/** The answers of the import mutations and query the setup reads. */
interface ImportData {
  dataImportCreate: { id: number };
  dataImportUpdate: { status: number };
  dataImportRead: ImportRead;
}

export const api = (): Promise<TestApi> => startTestApi();

/** Default stub answer: one point inside `mapOuterBounds` (Berlin). */
export const POINT_A = { lat: 52.5163, lng: 13.3777, title: "Stub A" };
/** A second point inside `mapOuterBounds`, for re-geocoding cases. */
export const POINT_B = { lat: 52.5309, lng: 13.3847, title: "Stub B" };

let here: GeocoderStub | undefined;

/** The file's HERE stub (started once per file), reset to one POINT_A answer and an empty log. */
export async function hereStub(): Promise<GeocoderStub> {
  if (!here) here = await startGeocoderStub("here");
  here.respondWith({ body: hereItems([POINT_A]) });
  here.requests.length = 0;
  return here;
}

const scriptConfig = (stub: GeocoderStub) => ({
  ...geocoderConfig(stub),
  geoCodingProvider: { autocomplete: "here", import: "here" },
  geoCodingThrottle: 0,
});

/** Runs the import script in-process; resolves/rejects like the CLI exits 0/1. */
export async function runImport(importId: number) {
  const stub = here ?? (await hereStub());
  return runScript(
    "processLocationDataImportFile",
    [`--importId=${importId}`],
    {
      config: scriptConfig(stub),
      env: { HERE_API_KEY: "stub-key" },
    }
  );
}

/** Runs the script and swallows a rejection (for cases that assert only DB state). */
export const runImportSettled = async (
  importId: number
): Promise<{ ok: boolean; error?: unknown }> => {
  try {
    await runImport(importId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
};

/**
 * The location taxonomies the import reads through the `taxMapping` setting:
 * type of institution (`tax-type-*`), target audience (`tax-audience-*`) and type of
 * organisation (`tax-agency-type-*`). Keeps the baseline's `eventType` key.
 */
export async function seedLocationTaxonomies() {
  const f = getFactories();
  const type = await f.taxonomy({
    name: "Einrichtungsart",
    nameEn: "Type of institution",
    modules: ["location"],
    collectPrimaryTerm: true,
    terms: [
      { name: "Museum", nameEn: "Museum" },
      { name: "Galerie", nameEn: "Gallery" },
      { name: "Bühne", nameEn: "Stage" },
    ],
  });
  const audience = await f.taxonomy({
    name: "Angebote für",
    nameEn: "Offers for",
    modules: ["location"],
    terms: [
      { name: "Kinder", nameEn: "Children" },
      { name: "Familien", nameEn: "Families" },
    ],
  });
  const agency = await f.taxonomy({
    name: "Trägerart",
    nameEn: "Type of agency",
    modules: ["location"],
    terms: [
      { name: "Öffentlich", nameEn: "Public" },
      { name: "Privat", nameEn: "Private" },
    ],
  });
  await f.setting({
    key: "taxMapping",
    json: {
      eventType: String(getBaseline().eventType.taxonomyId),
      typeOfInstitution: String(type.id),
      targetAudience: String(audience.id),
      typeOfOrganisation: String(agency.id),
    },
  });
  const byName = (t: { terms: { id: number; name_de: string }[] }) =>
    Object.fromEntries(t.terms.map((x) => [x.name_de, x.id])) as Record<
      string,
      number
    >;
  return {
    type: byName(type),
    audience: byName(audience),
    agency: byName(agency),
  };
}

/**
 * dataImportCreate → POST /import → dataImportUpdate(PROCESS). `remap` may change the
 * `match` of mapping entries, like the column assignment screen.
 */
export async function prepareImport(o: {
  csv: string;
  as: Session;
  lang?: "en" | "de";
  remap?: (mapping: MappingEntry[]) => MappingEntry[];
}): Promise<{ importId: number; mapping: MappingEntry[] }> {
  const a = await api();
  const created = await a.gql<ImportData>(
    dataImportCreateMutationGQL,
    {
      data: {
        title: `CSV ${o.csv}`,
        type: "location",
        status: DataImportStatus.CREATED,
        lang: o.lang ?? "en",
      },
    },
    { as: o.as }
  );
  const importId = created.data?.dataImportCreate?.id;
  if (created.errors || !importId)
    throw new Error(
      `setup: dataImportCreate failed: ${JSON.stringify(created.errors)}`
    );

  const up = await a.rest.importCsv({
    importId,
    csvPath: csvFixture(o.csv),
    as: o.as,
  });
  if (up.status !== 200)
    throw new Error(
      `setup: POST /import returned ${up.status}: ${up.text().slice(0, 300)}`
    );
  const body = up.json<ImportUploadBody>();
  if (!body.file)
    throw new Error(
      `setup: POST /import rejected ${o.csv}: ${JSON.stringify(body.initialParseResult?.errors)}`
    );

  const read = await readImport(importId, o.as);
  if (read.status !== DataImportStatus.ASSIGN)
    throw new Error(`setup: import ${importId} is ${read.status}, not ASSIGN`);
  const mapping = o.remap
    ? o.remap(read.mapping.map((m) => ({ ...m })))
    : read.mapping;

  const updated = await a.gql<ImportData>(
    dataImportUpdateMutationGQL,
    {
      id: importId,
      data: {
        title: `CSV ${o.csv}`,
        type: "location",
        status: DataImportStatus.PROCESS,
        mapping,
      },
    },
    { as: o.as }
  );
  if (updated.errors)
    throw new Error(
      `setup: dataImportUpdate failed: ${JSON.stringify(updated.errors)}`
    );
  if (updated.data?.dataImportUpdate?.status !== DataImportStatus.PROCESS)
    throw new Error(`setup: import ${importId} not set to PROCESS`);
  return { importId, mapping };
}

/** dataImportRead over GraphQL. */
export async function readImport(
  importId: number,
  as: Session
): Promise<ImportRead> {
  const a = await api();
  const res = await a.gql<ImportData>(
    dataImportReadQueryGQL,
    { id: importId, type: "location" },
    { as }
  );
  if (res.errors || !res.data?.dataImportRead)
    throw new Error(
      `setup: dataImportRead ${importId} failed: ${JSON.stringify(res.errors)}`
    );
  return res.data.dataImportRead;
}

/** Full flow: prepare + run (rejections propagate) + read back. */
export async function importCsv(
  o: Parameters<typeof prepareImport>[0]
): Promise<ImportRead & { importId: number }> {
  const prepared = await prepareImport(o);
  await runImport(prepared.importId);
  return {
    ...(await readImport(prepared.importId, o.as)),
    importId: prepared.importId,
  };
}

export const locationInclude = {
  terms: { orderBy: { id: "asc" as const } },
  primaryTerms: { orderBy: { id: "asc" as const } },
};

/** All locations with terms and primary terms, ordered by id. */
export const locationsInDb = () =>
  testDb().location.findMany({
    orderBy: { id: "asc" },
    include: locationInclude,
  });

export const locationByTitle = async (titleDe: string) => {
  const rows = await testDb().location.findMany({
    where: { title_de: titleDe },
    include: locationInclude,
  });
  if (rows.length > 1)
    throw new Error(`setup: ${rows.length} locations titled "${titleDe}"`);
  return rows[0] ?? null;
};

export const importRow = (importId: number) =>
  testDb().dataImport.findUnique({ where: { id: importId } });

/**
 * Mapping as the upload's initial parse builds it: one entry per header (`###`
 * excluded), labels matched case-insensitively against the EN/DE labels of
 * `dataImportHeadersLocation`, anything else `unknown-<n>`. Only for fixtures without
 * quoted cells; used where an import is seeded through factories.
 */
export function mappingForCsv(csvText: string): MappingEntry[] {
  const [headerLine, firstRow = ""] = csvText.replace(/^﻿/, "").split(/\r?\n/);
  const headers = headerLine.split(";");
  const values = firstRow.split(";");
  let unknown = 0;
  return headers.reduce((acc, h, i) => {
    const t = h.trim();
    if (t === "###") return acc;
    const key =
      t === ""
        ? undefined
        : Object.keys(dataImportHeadersLocation).find((k) =>
            Object.values(dataImportHeadersLocation[k]).some(
              (label) => label.toLowerCase() === t.toLowerCase()
            )
          );
    let headerKey = key;
    if (headerKey === undefined) {
      unknown += 1;
      headerKey = `unknown-${unknown}`;
    }
    acc.push({ header: t, headerKey, row: values[i] ?? "", match: headerKey });
    return acc;
  }, [] as MappingEntry[]);
}

/**
 * Seeds a location import through factories (no upload): copies the fixture into the
 * sandbox, creates the File row and a DataImport in `status`. For cases whose owner the
 * upload must not decide (contributor imports) or whose status is not PROCESS.
 */
export async function seedImport(o: {
  csv: string;
  ownerId: number;
  status?: number;
  lang?: "en" | "de";
  mapping?: MappingEntry[];
}) {
  const f = getFactories();
  const dir = sandboxPath("csv", "seeded-locations");
  mkdirSync(dir, { recursive: true });
  const filePath = resolve(dir, `${Date.now().toString(36)}-${o.csv}`);
  copyFileSync(csvFixture(o.csv), filePath);
  const file = await f.file({ path: filePath, ownerId: o.ownerId });
  const imp = await f.dataImport({
    type: "location",
    status: o.status ?? DataImportStatus.PROCESS,
    ownerId: o.ownerId,
    fileId: file.id,
    mapping: o.mapping ?? mappingForCsv(readFileSync(filePath, "utf8")),
    lang: o.lang ?? "en",
  });
  return { importId: imp.id, filePath };
}

/** The `qq` query of a HERE import request, split into its parts. */
export const hereQuery = (path: string): Record<string, string> => {
  const qq = new URL(path, "http://stub").searchParams.get("qq") ?? "";
  return Object.fromEntries(
    qq
      .split(";")
      .filter(Boolean)
      .map((p) => p.split("=").map(decodeURIComponent) as [string, string])
  );
};

export { hereItems };
