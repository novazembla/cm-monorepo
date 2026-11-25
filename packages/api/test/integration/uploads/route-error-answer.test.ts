/**
 * What a client reads when a REST route fails with an error of the server's own (not an
 * `ApiError` of the API): the export download is made to fail by a directory that has the name of
 * an export file, so the download of a signed link raises a file-system error whose text carries
 * the server path. The answer must not show it.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { startTestApi } from "../../support/api";
import { apiModule } from "../../support/interleave";
import { sandboxDir } from "../../support/sandbox";
import { clearExportsDir } from "../xlsx-export/helpers";

type Signing = typeof import("../../../src/uploads/exportDownload");

describe("a REST route that fails with an error of the server's own", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("[BUG] KB-20301 the answer does not show the text of the error or the server path", async () => {
    const api = await startTestApi();
    const fileName = "export-dirfault.xlsx";
    const exportsDir = join(sandboxDir(), "public", "exports");
    mkdirSync(join(exportsDir, fileName), { recursive: true });
    const signing = await apiModule<Signing>("uploads/exportDownload");
    const url = new URL(
      signing.signExportUrl(fileName, new Date(Date.now() + 3_600_000))
    );

    const res = await api.rest.get(`${url.pathname}${url.search}`);

    expect(res.status).toBeGreaterThanOrEqual(400);
    const text = res.body.toString("utf8");
    expect(text).not.toContain(sandboxDir());
    expect(text).not.toContain("EISDIR");
  });
});
