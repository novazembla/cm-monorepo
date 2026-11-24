/**
 * Upload helper for the REST upload routes of the in-process API (plan round two WP2/WP4).
 *
 *   const api = await startTestApi();
 *   const editor = await api.loginAs("editor");
 *   const img = await fixtureImages();                                  // support/images.ts
 *   const res = await upload(api, "/image", { file: { path: img.jpeg }, fields: { ownerId: editor.user.id }, as: editor });
 *   const anon = await upload(api, "/profileImage", { file: { content: "<html/>", filename: "x.html", type: "text/html" } });
 *   await upload(api, "/file", { file: { path: somePdf }, fields: { ownerId: 2, connectWith: { … } }, as: editor });
 *   await upload(api, "/suggestionImage", { file: { path: img.png } });
 *   await upload(api, "/import", { file: { content: csv, filename: "a.csv", type: "text/csv" }, fields: { … }, as: editor });
 *   const stored = await storedUploads();   // { files: ["public/img/2026/11/abc.jpg", "public/img/2026/11/def.pdf", …], images: Image[], fileRows: File[] }
 *   bigFile(50 * 1024 * 1024)                // Buffer of that size (for size-limit tests)
 *
 *   await upload(api, "/image", { file, fields, as: editor, order: "file-first" });   // the admin app's part order (default: "fields-first")
 *
 * The form field name follows the route: "image" for /image, /profileImage and /suggestionImage,
 * "file" for /file and /import. `fields` values that are not strings are JSON-encoded
 * (connectWith), numbers become strings. Without `as`/`token` the request is anonymous.
 * Files land in the sandbox cwd (apiConfig.baseDir = cwd): /image, /profileImage,
 * /suggestionImage and /file all write to public/img/<yyyy>/<m>/ (/file uses the public
 * upload dir too, serviceFile fileGetUploadInfo(false)); /import writes to csv/<yyyy>/<m>/
 * (importDir). Per test file; nothing outside the sandbox.
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type {
  RequestOptions,
  RestResult,
  TestApi,
  UploadFile,
  UploadOrder,
} from "./api";
import { testDb } from "./db";
import { sandboxDir } from "./sandbox";

export type UploadRoute =
  | "/image"
  | "/profileImage"
  | "/suggestionImage"
  | "/file"
  | "/import";

export const UPLOAD_FIELD: Record<UploadRoute, string> = {
  "/image": "image",
  "/profileImage": "image",
  "/suggestionImage": "image",
  "/file": "file",
  "/import": "file",
};

export function upload(
  api: TestApi,
  route: UploadRoute,
  o: {
    file: UploadFile;
    fields?: Record<string, unknown>;
    field?: string;
    order?: UploadOrder;
  } & RequestOptions
): Promise<RestResult> {
  return api.rest.upload(route, {
    ...o,
    field: o.field ?? UPLOAD_FIELD[route],
  });
}

/** Every file below the sandbox's public/ and csv/ (relative to the sandbox, sorted). */
export function listStoredFiles(dirs: string[] = ["public", "csv"]): string[] {
  const root = sandboxDir();
  const out: string[] = [];
  const walk = (dir: string) => {
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const n of names) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(root, p).split("\\").join("/"));
    }
  };
  for (const d of dirs) walk(join(root, d));
  return out.sort();
}

/** What an upload left behind: files on disk (sandbox) and the Image / File rows. */
export async function storedUploads() {
  return {
    files: listStoredFiles(),
    images: await testDb().image.findMany({ orderBy: { id: "asc" } }),
    fileRows: await testDb().file.findMany({ orderBy: { id: "asc" } }),
  };
}

/** A buffer of `bytes` zero bytes (e.g. 50 MB for upload size-limit tests). */
export const bigFile = (bytes: number): Buffer => Buffer.alloc(bytes);
