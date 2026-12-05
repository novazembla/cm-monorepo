/**
 * Export downloads: the stored link is signed (expiry and signature in the query), the plain path and
 * every spelling of it are refused, and the static folder never reaches `public/exports`.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { apiModule } from "../../support/interleave";
import { sandboxDir } from "../../support/sandbox";
import {
  clearExportsDir,
  createExport,
  exportRow,
  readExportSheet,
  runExport,
} from "../xlsx-export/helpers";
import { expectFound } from "../../support/graphql-result";

type Signing = typeof import("../../../src/uploads/exportDownload");

const isXlsx = (body: Buffer) =>
  body.subarray(0, 2).toString("latin1") === "PK";

async function exportedFile() {
  const api = await startTestApi();
  await getFactories().event({ title: "Signed" });
  const id = await createExport({ as: "editor" });
  expect(await runExport(id)).toBeNull();
  const { fileName } = await readExportSheet(id);
  const row = await exportRow(id);
  const meta = expectFound(row?.file, "export file").meta as {
    originalFileUrl: string;
  };
  const url = new URL(meta.originalFileUrl);
  return { api, fileName, url, pathAndQuery: `${url.pathname}${url.search}` };
}

describe("signed export downloads", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("the stored link downloads the file as an attachment, private and not sniffable", async () => {
    const { api, fileName, pathAndQuery } = await exportedFile();

    const res = await api.rest.get(pathAndQuery);

    expect(res.status).toBe(200);
    expect(isXlsx(res.body)).toBe(true);
    expect(res.headers.get("content-disposition")).toContain(fileName);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("an expired, a tampered, a foreign and a missing signature are refused with 403 and no xlsx body", async () => {
    const { api, fileName, url } = await exportedFile();
    const signing = await apiModule<Signing>("uploads/exportDownload");
    const expired = new URL(
      signing.signExportUrl(fileName, new Date(Date.now() - 60_000))
    );
    const other = new URL(
      signing.signExportUrl(
        "export-other.xlsx",
        new Date(Date.now() + 3_600_000)
      )
    );
    const tampered = `${url.pathname}?expires=${url.searchParams.get("expires")}&signature=${expectFound(url.searchParams.get("signature"), "tampered").slice(0, -2)}xx`;
    const longer = `${url.pathname}?expires=${Number(url.searchParams.get("expires")) + 1000}&signature=${url.searchParams.get("signature")}`;

    const paths = [
      `${expired.pathname}${expired.search}`,
      tampered,
      longer,
      `${url.pathname}?expires=${other.searchParams.get("expires")}&signature=${other.searchParams.get("signature")}`,
      `${url.pathname}?expires=${url.searchParams.get("expires")}`,
      `${url.pathname}?signature=${url.searchParams.get("signature")}`,
      url.pathname,
    ];
    for (const p of paths) {
      const res = await api.rest.get(p);
      expect({ p, status: res.status, xlsx: isXlsx(res.body) }).toEqual({
        p,
        status: 403,
        xlsx: false,
      });
    }
  });

  it("a signed link of a file that is gone answers 404", async () => {
    const { api } = await exportedFile();
    const signing = await apiModule<Signing>("uploads/exportDownload");
    const u = new URL(
      signing.signExportUrl(
        "export-gone.xlsx",
        new Date(Date.now() + 3_600_000)
      )
    );

    expect((await api.rest.get(`${u.pathname}${u.search}`)).status).toBe(404);
  });

  it("a file name that is no export name is never served, signed or not", async () => {
    const { api } = await exportedFile();
    const signing = await apiModule<Signing>("uploads/exportDownload");
    const u = new URL(
      signing.signExportUrl("../package.json", new Date(Date.now() + 3_600_000))
    );

    expect(
      (await api.rest.get(`/exports/..%2Fpackage.json${u.search}`)).status
    ).not.toBe(200);
    expect(
      (await api.rest.get(`/exports/export-x.txt${u.search}`)).status
    ).toBe(404);
  });

  it("no spelling of the path reaches the file through the static folder", async () => {
    const { api, fileName } = await exportedFile();
    const spellings = [
      `/EXPORTS/${fileName}`,
      `/Exports/${fileName}`,
      `/%65xports/${fileName}`,
      `/%45XPORTS/${fileName}`,
      `/img/%2e%2e/exports/${fileName}`,
      `/img/../exports/${fileName}`,
      `//exports/${fileName}`,
      `/./exports/${fileName}`,
      `/exports%2F${fileName}`,
      `/exports%2f${fileName}`,
      `/exports/%2e/${fileName}`,
      `/exports/`,
      `/exports`,
    ];
    for (const p of spellings) {
      const res = await api.rest.get(p);
      expect({ p, xlsx: isXlsx(res.body), ok: res.status === 200 }).toEqual({
        p,
        xlsx: false,
        ok: false,
      });
    }
  });

  it("a malformed escape in the path answers 400, and other public files are still served", async () => {
    const { api } = await exportedFile();
    expect((await api.rest.get("/%E0%A4%A")).status).toBe(400);
    mkdirSync(join(sandboxDir(), "public"), { recursive: true });
    writeFileSync(
      join(sandboxDir(), "public", "plain-public-file.txt"),
      "hello"
    );
    const plain = await api.rest.get("/plain-public-file.txt");
    expect(plain.status).toBe(200);
    expect(plain.text()).toBe("hello");
    expect(plain.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("signing refuses an empty secret", async () => {
    await startTestApi();
    const signing = await apiModule<Signing>("uploads/exportDownload");
    const { getApiConfig } =
      await apiModule<typeof import("../../../src/config")>("config");
    const jwt = getApiConfig().jwt;
    const secret = jwt.secret;
    try {
      jwt.secret = "";
      expect(() =>
        signing.signExportUrl("export-a.xlsx", new Date(Date.now() + 1000))
      ).toThrow();
      expect(
        signing.verifyExportSignature(
          "export-a.xlsx",
          String(Math.floor(Date.now() / 1000) + 100),
          "abc"
        )
      ).toBe(false);
    } finally {
      jwt.secret = secret;
    }
  });
});
