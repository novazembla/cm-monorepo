/**
 * Real image fixtures for upload and conversion tests (batches with a broken image, size selection, upload limits), generated with the
 * project's own `sharp` into the sandbox (nothing is checked into the repo).
 *
 *   const img = await fixtureImages();
 *   img.jpeg     // 800×600 JPEG
 *   img.png      // 300×200 PNG with alpha
 *   img.corrupt  // "broken.jpg": JPEG magic bytes followed by garbage – sharp rejects it
 *   img.large    // 4000×3000 JPEG (larger than every configured size)
 *   img.wide     // 3000×200 JPEG (wider than most sizes, lower than all – the one-dimension upscaling case)
 *   img.html     // "fake.jpg" containing HTML (type-filter tests)
 *
 *   // an Image row in UPLOADED state whose original is a copy of `img.wide` in the sandbox,
 *   // ready for `await runScript("dbConvertImages")` (seam N3)
 *   const { id, originalFilePath } = await uploadedImageRow(img.wide, { imageType: "normal" });
 *   await runScript("dbConvertImages");
 *   const row = await testDb().image.findUnique({ where: { id } });   // status READY / PROCESSING, meta.availableSizes
 *
 * Files are cached per test file under <sandbox>/fixture-images/ (sandbox = cwd).
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import sharp from "sharp";
import { ImageStatus } from "@culturemap/core";
import { getBaseline, testDb } from "./db";
import { sandboxPath } from "./sandbox";

export interface FixtureImages {
  dir: string;
  jpeg: string;
  png: string;
  corrupt: string;
  large: string;
  wide: string;
  html: string;
}

let cached: Promise<FixtureImages> | undefined;

const solid = (width: number, height: number, alpha = false) =>
  sharp({
    create: {
      width,
      height,
      channels: alpha ? 4 : 3,
      background: alpha
        ? { r: 200, g: 40, b: 40, alpha: 0.5 }
        : { r: 30, g: 90, b: 160 },
    },
  });

export function fixtureImages(): Promise<FixtureImages> {
  if (!cached || !existsSync(sandboxPath("fixture-images"))) {
    cached = (async () => {
      const dir = sandboxPath("fixture-images");
      mkdirSync(dir, { recursive: true });
      const p = (n: string) => join(dir, n);
      await solid(800, 600).jpeg().toFile(p("photo.jpg"));
      await solid(300, 200, true).png().toFile(p("alpha.png"));
      await solid(4000, 3000).jpeg({ quality: 50 }).toFile(p("large.jpg"));
      await solid(3000, 200).jpeg().toFile(p("wide.jpg"));
      writeFileSync(
        p("broken.jpg"),
        Buffer.concat([
          Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
          Buffer.from("this is not a jpeg body".repeat(20)),
        ])
      );
      writeFileSync(
        p("fake.jpg"),
        "<html><body><script>alert(1)</script></body></html>"
      );
      return {
        dir,
        jpeg: p("photo.jpg"),
        png: p("alpha.png"),
        corrupt: p("broken.jpg"),
        large: p("large.jpg"),
        wide: p("wide.jpg"),
        html: p("fake.jpg"),
      };
    })();
  }
  return cached;
}

let rowCounter = 0;

/**
 * Create an Image row in status UPLOADED (default) whose original file is a copy of `source`
 * under <sandbox>/public/img/fixtures/, with the meta fields dbConvertImages reads.
 */
export async function uploadedImageRow(
  source: string,
  o: { imageType?: string; status?: number; ownerId?: number } = {}
): Promise<{ id: number; nanoid: string; originalFilePath: string }> {
  rowCounter += 1;
  const nanoid = `fixture${rowCounter}${Date.now().toString(36)}`;
  const ext = extname(source) || ".jpg";
  const folder = sandboxPath("public/img/fixtures");
  mkdirSync(folder, { recursive: true });
  const originalFilePath = join(folder, `${nanoid}${ext}`);
  copyFileSync(source, originalFilePath);
  const row = await testDb().image.create({
    data: {
      nanoid,
      status: o.status ?? ImageStatus.UPLOADED,
      type: "image",
      meta: {
        uploadFolder: "img/fixtures",
        originalFileName: basename(source),
        originalFileUrl: `http://localhost/img/fixtures/${nanoid}${ext}`,
        originalFilePath,
        mimeType: ext === ".png" ? "image/png" : "image/jpeg",
        imageType: o.imageType ?? "normal",
        size: 1000,
      },
      owner: { connect: { id: o.ownerId ?? getBaseline().users.editor.id } },
    },
  });
  return { id: row.id, nanoid, originalFilePath };
}
