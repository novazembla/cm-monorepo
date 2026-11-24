/**
 * Read-only import scanning for repo checks: lists the module specifiers a source file imports and
 * says whether a specifier resolves, without importing anything.
 *
 *   importSpecifiers("packages/api/src/db/seed/init.ts")        -> ["@prisma/adapter-pg", "bcrypt", ...]
 *   specifierResolves("../src/utils", "packages/api/prisma/manually.seed.ts")   -> true
 *   packageName("@chakra-ui/theme-tools/dist/x")                 -> "@chakra-ui/theme-tools"
 *   sourceFiles("apps/backend/src")                              -> repo-relative .ts/.tsx/.js/.jsx/.mjs files
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { REPO_ROOT, repoPath, resolvesFrom } from "./support";

const IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s[^;'"]*?\sfrom\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']|\brequire\(\s*["']([^"']+)["']\s*\)|\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** Every static/dynamic import, re-export and require specifier in a repo file (comments are not stripped). */
export function importSpecifiers(file: string): string[] {
  const text = readFileSync(repoPath(file), "utf8");
  return [...text.matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]);
}

export const isRelative = (spec: string) =>
  spec.startsWith("./") ||
  spec.startsWith("../") ||
  spec === "." ||
  spec === "..";
export const isBuiltin = (spec: string) =>
  spec.startsWith("node:") || builtinModules.includes(spec.split("/")[0]);
export const packageName = (spec: string) =>
  spec.startsWith("@")
    ? spec.split("/").slice(0, 2).join("/")
    : spec.split("/")[0];

/** Whether a package directory with that name is found in a node_modules folder above `fromFile`. */
function packageInstalled(name: string, fromFile: string): boolean {
  let dir = dirname(repoPath(fromFile));
  for (;;) {
    if (existsSync(join(dir, "node_modules", name, "package.json")))
      return true;
    const up = dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

/**
 * Whether `spec` resolves from `fromFile` the way the TypeScript build sees it: relative specifiers
 * may omit `.ts`/`.tsx` or point at a directory with an index file, or name `.js` for a `.ts` file;
 * bare specifiers resolve with Node's resolution or as an installed package directory.
 */
export function specifierResolves(spec: string, fromFile: string): boolean {
  if (isBuiltin(spec)) return true;
  if (isRelative(spec)) {
    const base = resolve(dirname(repoPath(fromFile)), spec);
    const candidates = [
      base,
      ...[".ts", ".tsx", ".js", ".mjs", ".d.ts"].map((ext) => base + ext),
      ...["index.ts", "index.tsx", "index.js"].map((f) => join(base, f)),
      base.replace(/\.js$/, ".ts"),
    ];
    return candidates.some((p) => existsSync(p) && statSync(p).isFile());
  }
  return (
    resolvesFrom(spec, fromFile) ||
    packageInstalled(packageName(spec), fromFile)
  );
}

/** Repo-relative source files (.ts, .tsx, .js, .jsx, .mjs; no .d.ts) below a repo directory. */
export function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const name of readdirSync(abs)) {
      if (name === "node_modules") continue;
      const p = join(abs, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(m?[jt]sx?)$/.test(name) && !name.endsWith(".d.ts"))
        out.push(relative(REPO_ROOT, p));
    }
  };
  walk(repoPath(dir));
  return out.sort();
}
