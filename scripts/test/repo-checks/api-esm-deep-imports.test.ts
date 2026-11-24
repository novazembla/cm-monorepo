/**
 * The built API (`packages/api/dist`) runs as native ESM: Node resolves a package subpath such as
 * `pkg/dist/x` literally (no extension or index probing) unless the package maps it in `exports`.
 * A deep value import without the file extension type-checks and works under tsx and Vitest, but the
 * production start fails with ERR_MODULE_NOT_FOUND. Read-only: checks files, imports nothing.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isBuiltin, packageName, sourceFiles } from "./imports";
import { repoPath } from "./support";

// value imports and re-exports only; `import type` / `export type` vanish in the build
const VALUE_IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\s)[^;'"]*?\sfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

const isDeepPackageImport = (spec: string) =>
  !spec.startsWith(".") &&
  !isBuiltin(spec) &&
  !spec.startsWith("~") &&
  spec !== packageName(spec);

/** Whether Node's ESM resolver finds `spec` (a package subpath) from the repo root node_modules. */
function resolvesAsEsm(spec: string): boolean {
  const name = packageName(spec);
  const pkgDir = repoPath("node_modules", name);
  const pkgJson = join(pkgDir, "package.json");
  if (!existsSync(pkgJson)) return false;
  // a package with an `exports` map is resolved by that map; Node refuses unmapped subpaths, which
  // the type check and the integration tests already see
  if (JSON.parse(readFileSync(pkgJson, "utf8")).exports !== undefined)
    return true;
  const target = join(pkgDir, spec.slice(name.length + 1));
  return existsSync(target) && statSync(target).isFile();
}

describe("API deep package imports in the native ESM build", () => {
  it("every deep value import names a file Node resolves without extension probing", () => {
    const files = sourceFiles("packages/api/src");
    expect(files).toContain("packages/api/src/schema/schema.ts");
    const broken = files.flatMap((file) =>
      [...readFileSync(repoPath(file), "utf8").matchAll(VALUE_IMPORT_RE)]
        .map((m) => m[1] ?? m[2])
        .filter((spec) => isDeepPackageImport(spec) && !resolvesAsEsm(spec))
        .map((spec) => `${file}: "${spec}"`)
    );
    expect(broken).toEqual([]);
  });
});
