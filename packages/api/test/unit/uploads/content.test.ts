/**
 * What an upload really is: `detectUpload` from the bytes (file-type plus the DOCX entry check and the CSV text check).
 *
 * Target: packages/api/src/uploads/content.ts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import {
  detectUpload,
  looksLikeCsv,
  zipHasEntry,
} from "../../../src/uploads/content";
import { makeDocx, makeZip } from "./zip";

const dir = mkdtempSync(join(tmpdir(), "cm-content-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
const file = (content: Buffer | string): string => {
  const p = join(dir, `f${(n += 1)}.upload`);
  writeFileSync(p, content);
  return p;
};

const IMAGES = ["jpeg", "png", "webp"] as const;
const DOCUMENTS = ["pdf", "doc", "docx"] as const;
const OLE = Buffer.from([
  0xd0,
  0xcf,
  0x11,
  0xe0,
  0xa1,
  0xb1,
  0x1a,
  0xe1,
  ...new Array(512).fill(0),
]);

describe("binary types", () => {
  it("a PNG is png, a JPEG is jpg, a WebP is webp", async () => {
    const solid = () =>
      sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 1, g: 2, b: 3 },
        },
      });
    expect(
      await detectUpload(file(await solid().png().toBuffer()), IMAGES)
    ).toMatchObject({ type: "png", ext: "png", mimeType: "image/png" });
    expect(
      await detectUpload(file(await solid().jpeg().toBuffer()), IMAGES)
    ).toMatchObject({ type: "jpeg", ext: "jpg", mimeType: "image/jpeg" });
    expect(
      await detectUpload(file(await solid().webp().toBuffer()), IMAGES)
    ).toMatchObject({ type: "webp", ext: "webp", mimeType: "image/webp" });
  });

  it("a JPEG header alone is accepted as jpg (a broken body is the converter's business)", async () => {
    expect(
      await detectUpload(
        file(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])),
        IMAGES
      )
    ).toMatchObject({ type: "jpeg", ext: "jpg" });
  });

  it("HTML, SVG and zero bytes are no image", async () => {
    expect(
      await detectUpload(file("<!doctype html><html></html>"), IMAGES)
    ).toBeNull();
    expect(
      await detectUpload(
        file(
          '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'
        ),
        IMAGES
      )
    ).toBeNull();
    expect(await detectUpload(file(Buffer.alloc(2048)), IMAGES)).toBeNull();
  });

  it("a PDF, an OLE document and a DOCX are documents; a PDF is no image", async () => {
    expect(await detectUpload(file("%PDF-1.4 hello"), DOCUMENTS)).toMatchObject(
      { type: "pdf", ext: "pdf" }
    );
    expect(await detectUpload(file(OLE), DOCUMENTS)).toMatchObject({
      type: "doc",
    });
    expect(await detectUpload(file(makeDocx(true)), DOCUMENTS)).toMatchObject({
      type: "docx",
      ext: "docx",
    });
    expect(await detectUpload(file("%PDF-1.4 hello"), IMAGES)).toBeNull();
  });

  it("a ZIP that names wordprocessingml but has no word/document.xml is refused", async () => {
    expect(await detectUpload(file(makeDocx(false)), DOCUMENTS)).toBeNull();
  });

  it("a type that the route does not allow is refused", async () => {
    expect(await detectUpload(file("%PDF-1.4 hello"), ["docx"])).toBeNull();
  });
});

describe("zipHasEntry", () => {
  it("finds an entry by its exact name only", async () => {
    const p = file(
      makeZip({ "word/document.xml": "<a/>", "word/document.xml.bak": "<b/>" })
    );
    expect(await zipHasEntry(p, "word/document.xml")).toBe(true);
    expect(await zipHasEntry(p, "word/document")).toBe(false);
    expect(await zipHasEntry(file("not a zip"), "word/document.xml")).toBe(
      false
    );
  });
});

describe("CSV text check", () => {
  it("accepts a semicolon, comma or tab header, with or without a BOM", async () => {
    expect(await looksLikeCsv(file("a;b\n1;2\n"))).toBe(true);
    expect(await looksLikeCsv(file("a,b\n1,2\n"))).toBe(true);
    expect(await looksLikeCsv(file("a\tb\n1\t2\n"))).toBe(true);
    expect(
      await looksLikeCsv(
        file(
          Buffer.concat([
            Buffer.from([0xef, 0xbb, 0xbf]),
            Buffer.from("Ä;ö\nü;ß\n"),
          ])
        )
      )
    ).toBe(true);
  });

  it("refuses a NUL byte, invalid UTF-8 (Windows-1252), a header without a delimiter and an empty file", async () => {
    expect(
      await looksLikeCsv(
        file(Buffer.concat([Buffer.from("a;b\n"), Buffer.alloc(10)]))
      )
    ).toBe(false);
    expect(
      await looksLikeCsv(
        file(Buffer.from([0x61, 0x3b, 0xe4, 0x0a, 0x31, 0x3b, 0x32]))
      )
    ).toBe(false);
    expect(await looksLikeCsv(file("just words\nmore words\n"))).toBe(false);
    expect(await looksLikeCsv(file(""))).toBe(false);
  });

  it("refuses a large file without a line break in its first 64 KiB, accepts a short one without any", async () => {
    expect(await looksLikeCsv(file("a;b\n" + "x".repeat(200 * 1024)))).toBe(
      true
    );
    expect(await looksLikeCsv(file("a;" + "x".repeat(200 * 1024)))).toBe(false);
    expect(await looksLikeCsv(file("a;b"))).toBe(true);
  });

  it("a multi-byte character cut by the end of the 64 KiB prefix is not an error", async () => {
    const head = "a;b\n";
    const filler = "x".repeat(64 * 1024 - head.length - 1);
    expect(await looksLikeCsv(file(head + filler + "ä" + "\nz;z\n"))).toBe(
      true
    );
  });

  it("a CSV is detected for the import kind and stored as csv", async () => {
    expect(await detectUpload(file("a;b\n1;2\n"), ["csv"])).toEqual({
      type: "csv",
      ext: "csv",
      mimeType: "text/csv",
    });
  });
});
