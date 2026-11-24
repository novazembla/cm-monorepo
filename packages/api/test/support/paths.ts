/**
 * Repo paths for test support code (no imports beyond node:*).
 *
 *   REPO_ROOT, API_SRC ("packages/api/src"), FIXTURES ("packages/api/test/fixtures")
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
export const API_SRC = resolve(REPO_ROOT, "packages/api/src");
export const FIXTURES = resolve(REPO_ROOT, "packages/api/test/fixtures");
