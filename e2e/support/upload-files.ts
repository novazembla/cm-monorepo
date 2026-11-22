/**
 * In-memory files for the upload shots (no fixture files on disk).
 *
 *   await page.getByLabel("Image", { exact: true }).setInputFiles(photoPng());
 *
 * `photoPng()` is a valid PNG of about 120 KB (above the image uploaders' 100 KB minimum): a 200 × 200 picture of seeded
 * pseudo-random pixels, so the bytes are the same on every run.
 */
import { deflateSync } from "node:zlib";

const crc32 = (buf: Buffer) => {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
};

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

export function photoPng(name = "photo.png", size = 200) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bit, RGB, no interlace
  const rowBytes = size * 3 + 1;
  const raw = Buffer.alloc(rowBytes * size);
  let seed = 20250601;
  for (let y = 0; y < size; y++) {
    for (let x = 1; x < rowBytes; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      raw[y * rowBytes + x] = seed >>> 24;
    }
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return { name, mimeType: "image/png", buffer: png };
}
