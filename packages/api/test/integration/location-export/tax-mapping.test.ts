/**
 * Location XLSX export: the `taxMapping` setting (which taxonomies feed the type, audience
 * and agency-type columns). A missing mapping is a configuration error: the export fails
 * once, up front, with one clear message instead of writing empty term columns.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories } from "../../support/db";
import { DataExportStatus } from "../../support/factories";
import { listSandboxFiles } from "../../support/sandbox";
import {
  clearExportsDir,
  createLocationExport,
  exportRow,
  locationTaxonomies,
  runLocationExport,
} from "./helpers";

/** Mentions the missing location mapping (setting key, mapping key or taxonomy name). */
const NAMES_MAPPING =
  /taxMapping|typeOfInstitution|targetAudience|typeOfOrganisation|type of institution|einrichtungsart|taxonomy mapping|taxonomie-zuordnung/i;

/** Mentions the unmapped type-of-institution key (mapping key or taxonomy name). */
const NAMES_TYPE_KEY = /typeOfInstitution|type of institution|einrichtungsart/i;

/** Mentions the unmapped type-of-agency key (mapping key or taxonomy name). */
const NAMES_AGENCY_KEY =
  /typeOfOrganisation|type of (?:agency|organi[sz]ation)|trägerart|traegerart/i;

beforeEach(() => {
  clearExportsDir();
});

describe("location XLSX export: taxMapping", () => {
  it("[BUG] KB-9401 without the location taxonomy mapping the export fails once, up front, with one message naming the missing mapping; no file", async () => {
    const f = getFactories();
    const { type, audience, agency } = await locationTaxonomies();
    await f.location({
      title: "Haus mit Begriffen",
      terms: [type.terms[0].id, audience.terms[0].id, agency.terms[0].id],
    });
    await f.setting({
      key: "taxMapping",
      json: { eventType: String(getBaseline().eventType.taxonomyId) },
    });
    const id = await createLocationExport({ as: "editor" });

    await runLocationExport(id);

    const row = await exportRow(id);
    const errors = Array.isArray(row?.errors)
      ? (row?.errors as unknown[]).map(String)
      : [];
    expect({
      status: row?.status,
      errorCount: errors.length,
      namesMapping: NAMES_MAPPING.test(errors.join("\n")),
      file: row?.fileId ?? null,
      exportedFiles: listSandboxFiles("public/exports"),
    }).toEqual({
      status: DataExportStatus.ERROR,
      errorCount: 1,
      namesMapping: true,
      file: null,
      exportedFiles: [],
    });
  });

  it("[BUG] KB-9401 with only part of the location taxonomy mapping the export fails once, up front, naming the missing keys; no file", async () => {
    const f = getFactories();
    const { type, audience, agency } = await locationTaxonomies();
    await f.location({
      title: "Haus mit Begriffen",
      terms: [type.terms[0].id, audience.terms[0].id, agency.terms[0].id],
    });
    await f.setting({
      key: "taxMapping",
      json: {
        eventType: String(getBaseline().eventType.taxonomyId),
        targetAudience: String(audience.id),
      },
    });
    const id = await createLocationExport({ as: "editor" });

    await runLocationExport(id);

    const row = await exportRow(id);
    const errors = Array.isArray(row?.errors)
      ? (row?.errors as unknown[]).map(String)
      : [];
    const text = errors.join("\n");
    expect({
      status: row?.status,
      errorCount: errors.length,
      namesTypeKey: NAMES_TYPE_KEY.test(text),
      namesAgencyKey: NAMES_AGENCY_KEY.test(text),
      file: row?.fileId ?? null,
      exportedFiles: listSandboxFiles("public/exports"),
    }).toEqual({
      status: DataExportStatus.ERROR,
      errorCount: 1,
      namesTypeKey: true,
      namesAgencyKey: true,
      file: null,
      exportedFiles: [],
    });
  });
});
