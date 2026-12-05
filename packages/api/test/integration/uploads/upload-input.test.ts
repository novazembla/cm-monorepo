/**
 * REST upload routes: size and type limits, and input handling.
 *
 * Intended behaviour:
 * - a 50 MB upload to `/image` (and to the public `/suggestionImage`) is rejected; an HTML or
 *   SVG file posted as an image is rejected; nothing is stored (plan round two §4.1);
 * - client errors (no file, an unusable `ownerId`) are answered with a 4xx, not a 500;
 * - a 50 MB upload to `/file` or `/import` is rejected as well (the limit value is a pick for an
 *   abusive size, not an owner decision);
 * - a rejected upload leaves no file behind in the public folder.
 *
 * Every request except the ones to the public `/suggestionImage` is sent with an editor's
 * session and the editor's own `ownerId`, so these tests keep failing for their own reason once
 * the routes require a login.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { bigFile, listStoredFiles, upload } from "../../support/uploads";

const FIFTY_MB = 50 * 1024 * 1024;
const SVG_WITH_SCRIPT =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.domain)</script></svg>';
const HTML_PAGE =
  "<!doctype html><html><body><script>alert(document.domain)</script></body></html>";

const newFiles = (before: string[]) =>
  listStoredFiles().filter((f) => !before.includes(f));
/** Stored files that no Image/File row points to (a refused upload must not leave one behind). */
const orphans = (files: string[], rows: { meta: unknown }[]) =>
  files.filter(
    (f) =>
      !rows.some((r) =>
        String(
          (r.meta as { originalFilePath?: string } | null)?.originalFilePath ??
            ""
        ).endsWith(f)
      )
  );
const expectClientError = (status: number) => {
  expect(status).toBeGreaterThanOrEqual(400);
  expect(status).toBeLessThan(500);
};

/** The public suggestion routes need the user that owns submitted suggestions. */
const suggestionOwner = () =>
  getFactories().user({ role: "editor", ownsSubmittedSuggestions: true });

describe("size limits", () => {
  it("a 50 MB upload to /image is rejected with a 4xx; no file on disk, no Image row", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: {
        content: bigFile(FIFTY_MB),
        filename: "huge.jpg",
        type: "image/jpeg",
      },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  }, 60_000);

  it("a 50 MB upload to the public /suggestionImage is rejected with a 4xx; no file on disk, no Image row", async () => {
    const api = await startTestApi();
    await suggestionOwner();
    const before = listStoredFiles();

    const res = await upload(api, "/suggestionImage", {
      file: {
        content: bigFile(FIFTY_MB),
        filename: "huge.jpg",
        type: "image/jpeg",
      },
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  }, 60_000);

  it("a 50 MB upload to /file is rejected with a 4xx; no file on disk, no File row", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/file", {
      file: {
        content: bigFile(FIFTY_MB),
        filename: "huge.pdf",
        type: "application/pdf",
      },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
  }, 60_000);

  it("a 50 MB upload to /import is rejected with a 4xx; no file in csv/, no File row, the import stays CREATED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
      lang: "en",
    });
    const before = listStoredFiles();

    const res = await upload(api, "/import", {
      // line breaks keep the CSV parser linear; one 50 MB line without them blocks the API process for minutes
      file: {
        content: Buffer.from(
          `Event ID;Title (EN)\n${"x;y\n".repeat(FIFTY_MB / 4)}`
        ),
        filename: "huge.csv",
        type: "text/csv",
      },
      fields: {
        ownerId: editor.user.id,
        connectWith: { dataImports: { connect: { id: imp.id } } },
      },
      as: editor,
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
    expect(
      (await testDb().dataImport.findUnique({ where: { id: imp.id } }))?.status
    ).toBe(DataImportStatus.CREATED);
  }, 60_000);
});

describe("type limits", () => {
  it("an HTML document named .jpg posted to /image is rejected; nothing is stored", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.html, type: "image/jpeg" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("an SVG with a script posted to /image is rejected; nothing is stored", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: {
        content: SVG_WITH_SCRIPT,
        filename: "logo.svg",
        type: "image/svg+xml",
      },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("an .html file posted to /image is rejected and never served from the API origin", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { content: HTML_PAGE, filename: "page.html", type: "text/html" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    const htmlServed: string[] = [];
    for (const f of newFiles(before)) {
      const served = await api.rest.get(`/${f.replace(/^public\//, "")}`);
      if (
        served.status === 200 &&
        (served.headers.get("content-type") ?? "").includes("text/html")
      )
        htmlServed.push(f);
    }
    expect(htmlServed).toEqual([]);
    expectClientError(res.status);
  });

  it("an HTML document posted to the public /suggestionImage is rejected; nothing is stored", async () => {
    const api = await startTestApi();
    await suggestionOwner();
    const before = listStoredFiles();

    const res = await upload(api, "/suggestionImage", {
      file: { content: HTML_PAGE, filename: "page.html", type: "text/html" },
    });

    expectClientError(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("a real JPEG posted to the public /suggestionImage is stored as a suggestion image owned by the suggestion owner", async () => {
    const api = await startTestApi();
    const owner = await suggestionOwner();
    const img = await fixtureImages();

    const res = await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
    });

    expect(res.status).toBe(200);
    const rows = await testDb().image.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ownerId: owner.id, type: "suggestion" });
  });
});

describe("client errors are answered with a 4xx", () => {
  it("POST /image without a file answers 400, not 500", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.rest.post("/image", {
      form: { ownerId: String(editor.user.id) },
      as: editor,
    });

    expect(res.status).toBe(400);
  });

  it("POST /profileImage without a file answers 400, not 500", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.rest.post("/profileImage", {
      form: { ownerId: String(editor.user.id) },
      as: editor,
    });

    expect(res.status).toBe(400);
  });

  it("POST /file without a file answers 400, not 500", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.rest.post("/file", {
      form: { ownerId: String(editor.user.id) },
      as: editor,
    });

    expect(res.status).toBe(400);
  });

  it("POST /suggestionImage without a file answers 400, not 500", async () => {
    const api = await startTestApi();
    await suggestionOwner();

    const res = await api.rest.post("/suggestionImage", { form: {} });

    expect(res.status).toBe(400);
  });

  it("POST /image with a non-numeric ownerId never answers 500: either 4xx or the owner is taken from the session", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: "abc" },
      as: editor,
    });

    expect(res.status).toBeLessThan(500);
    if (res.status === 200)
      expect((await testDb().image.findFirst())?.ownerId).toBe(editor.user.id);
  });
});

describe("rejected uploads leave nothing in the public folder", () => {
  it("a /suggestionImage upload refused because no suggestion owner exists leaves no file in public/ that no Image row points to", async () => {
    const api = await startTestApi();
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    const rows = await testDb().image.findMany();
    expect(orphans(newFiles(before), rows)).toEqual([]);
  });
});
