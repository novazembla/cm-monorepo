import { open } from "fs/promises";
import { fileTypeFromFile } from "file-type";

import type { ApiUploadType } from "../config/index.js";

/**
 * What a stored upload really is, decided from its bytes and never from the
 * name or the type the client sent.
 */

export interface DetectedUpload {
  type: ApiUploadType;
  /** the extension the file is stored under */
  ext: string;
  mimeType: string;
}

const PREFIX_BYTES = 64 * 1024;
const ZIP_TAIL_BYTES = 64 * 1024 + 22;
const MAX_CENTRAL_DIRECTORY_BYTES = 8 * 1024 * 1024;

/** the sniffed extension that stands for each allowed type, and how the file is stored */
const BINARY_TYPES: Partial<
  Record<ApiUploadType, { sniffed: string[]; ext: string; mimeType: string }>
> = {
  jpeg: { sniffed: ["jpg"], ext: "jpg", mimeType: "image/jpeg" },
  png: { sniffed: ["png", "apng"], ext: "png", mimeType: "image/png" },
  webp: { sniffed: ["webp"], ext: "webp", mimeType: "image/webp" },
  pdf: { sniffed: ["pdf"], ext: "pdf", mimeType: "application/pdf" },
  // any OLE compound file is accepted as a legacy Word document
  doc: { sniffed: ["cfb"], ext: "doc", mimeType: "application/msword" },
  docx: {
    sniffed: ["docx"],
    ext: "docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
};

const readAt = async (
  path: string,
  position: number,
  length: number
): Promise<Buffer> => {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, position);
    // biome-ignore lint/plugin/returnAwait: Buffer.subarray is synchronous
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};

const fileSize = async (path: string): Promise<number> => {
  const handle = await open(path, "r");
  try {
    return (await handle.stat()).size;
  } finally {
    await handle.close();
  }
};

/** true when the ZIP's central directory lists an entry named exactly `name` */
export const zipHasEntry = async (
  path: string,
  name: string
): Promise<boolean> => {
  const size = await fileSize(path);
  const tailLength = Math.min(size, ZIP_TAIL_BYTES);
  const tail = await readAt(path, size - tailLength, tailLength);

  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > tail.length) return false;

  const entries = tail.readUInt16LE(eocd + 10);
  const directorySize = tail.readUInt32LE(eocd + 12);
  const directoryOffset = tail.readUInt32LE(eocd + 16);
  if (
    directorySize > MAX_CENTRAL_DIRECTORY_BYTES ||
    directoryOffset + directorySize > size
  )
    return false;

  const directory = await readAt(path, directoryOffset, directorySize);
  let at = 0;
  for (let i = 0; i < entries; i += 1) {
    if (at + 46 > directory.length) return false;
    if (directory.readUInt32LE(at) !== 0x02014b50) return false;

    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);
    if (at + 46 + nameLength > directory.length) return false;

    if (directory.toString("utf8", at + 46, at + 46 + nameLength) === name)
      return true;

    at += 46 + nameLength + extraLength + commentLength;
  }

  return false;
};

/**
 * A CSV is text: no NUL byte, valid UTF-8 (an optional BOM first), a line break
 * within the first 64 KiB unless the file is shorter, and a delimiter in the
 * header line.
 */
export const looksLikeCsv = async (path: string): Promise<boolean> => {
  const size = await fileSize(path);
  const prefix = await readAt(path, 0, Math.min(size, PREFIX_BYTES));
  if (prefix.length === 0) return false;
  if (prefix.includes(0)) return false;

  const body =
    prefix[0] === 0xef && prefix[1] === 0xbb && prefix[2] === 0xbf
      ? prefix.subarray(3)
      : prefix;

  let text: string;
  try {
    // `stream` lets a character cut by the end of the prefix pass
    text = new TextDecoder("utf-8", { fatal: true }).decode(body, {
      stream: true,
    });
  } catch {
    return false;
  }

  const lineEnd = text.search(/[\r\n]/);
  if (lineEnd < 0 && size > prefix.length) return false;

  const header = lineEnd < 0 ? text : text.slice(0, lineEnd);
  return /[;,\t]/.test(header);
};

/**
 * The first allowed type the file matches, or `null`. `types` is the list of
 * the route's kind from the config.
 */
export const detectUpload = async (
  path: string,
  types: readonly ApiUploadType[]
): Promise<DetectedUpload | null> => {
  if (types.includes("csv") && (await looksLikeCsv(path)))
    return { type: "csv", ext: "csv", mimeType: "text/csv" };

  const sniffed = await fileTypeFromFile(path);
  if (!sniffed) return null;

  for (const type of types) {
    const rule = BINARY_TYPES[type];
    if (!rule || !rule.sniffed.includes(sniffed.ext)) continue;
    if (type === "docx" && !(await zipHasEntry(path, "word/document.xml")))
      continue;
    return { type, ext: rule.ext, mimeType: rule.mimeType };
  }

  return null;
};
