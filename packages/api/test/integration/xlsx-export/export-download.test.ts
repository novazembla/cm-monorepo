/**
 * WP5 – XLSX event export: download of the written file (plan Appendix E: XLS-c21, owner decision Q23).
 * The logged-in download path is not decided yet; P11 (e2e) covers it end to end.
 */
import { existsSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import {
  clearExportsDir,
  createExport,
  readExportSheet,
  runExport,
} from "./helpers";

describe("XLSX event export: download", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("anonymous GET /exports/<file> (no token, no cookie) is refused with 401/403 and no xlsx body", async () => {
    const api = await startTestApi();
    await getFactories().event({ title: "Secret" });
    const id = await createExport({ as: "editor" });
    expect(await runExport(id)).toBeNull();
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
