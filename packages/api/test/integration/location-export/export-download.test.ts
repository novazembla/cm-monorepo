/**
 * Location XLSX export: download of the written file through the public static route
 * (plan Appendix D: L-XLS17; owner decision: export downloads require login).
 */
import { existsSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { clearExportsDir, createLocationExport, locationTaxonomies, readExportSheet, runLocationExport } from "./helpers";

// a configured install: `taxMapping` names the location taxonomies the export reads
beforeEach(async () => {
  await locationTaxonomies();
});

describe("location XLSX export: download", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("[BUG] XLS-6 anonymous GET /exports/<location export file> (no token, no cookie) is refused with 401/403 and no xlsx body (L-XLS17)", async () => {
    const api = await startTestApi();
    await getFactories().location({ title: "Unpublished place" });
    const id = await createLocationExport({ as: "editor" });
    expect(await runLocationExport(id)).toBeNull();
    const { path, fileName } = await readExportSheet(id);
    expect(existsSync(path)).toBe(true); // the file exists, so a 404 would not mean "protected"

    const res = await api.rest.get(`/exports/${fileName}`);

    const isZip = res.body.subarray(0, 2).toString("latin1") === "PK";
    expect({ status: res.status, xlsxBody: isZip }).toEqual({
      status: expect.toSatisfy((s: number) => s === 401 || s === 403),
      xlsxBody: false,
    });
  });
});
