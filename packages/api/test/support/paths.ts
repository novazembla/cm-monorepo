/**
 * Repo paths for test support code (no imports beyond node:*).
 *
 *   REPO_ROOT, FIXTURES ("packages/api/test/fixtures")
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
export const FIXTURES = resolve(REPO_ROOT, "packages/api/test/fixtures");
