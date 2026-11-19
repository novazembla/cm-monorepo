/**
 * Read-only helpers for repo checks (Vitest `unit` project, scripts/test/repo-checks/**\/*.test.ts).
 * Tooling bugs (lint, Prettier/git hooks, scripts and links, seed imports) are tested here. Nothing here writes to git or the tree.
 *
 *   repoPath("package.json")                       absolute path in the repo (the test cwd is the sandbox!)
 *   readRepoJson("apps/api/package.json")
 *   gitConfigGet("core.hooksPath")                 -> string | null   (git config --get, read-only)
 *   await lintFiles(["packages/api/src"])          -> ESLint results (cwd = repo root, no cache, no fix)
 *   await prettierConfigFor("packages/api/src/app.ts")   -> resolved Prettier config or null
 *   resolvesFrom("utils", "packages/api/src/db/seed/init.dev.ts")   -> true/false (Node resolution, no import)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const repoPath = (...p: string[]): string => resolve(REPO_ROOT, ...p);
export const readRepoJson = <T = any>(p: string): T => JSON.parse(readFileSync(repoPath(p), "utf8"));

/** `git config --get <key>` in the repo; null when unset. Read-only. */
export function gitConfigGet(key: string): string | null {
  try {
    return execFileSync("git", ["config", "--get", key], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

/** Run ESLint programmatically (no fix, no cache) on repo-relative paths. */
export async function lintFiles(patterns: string[], opts: { ignorePattern?: string[] } = {}) {
  const req = createRequire(repoPath("package.json"));
  const { ESLint } = req("eslint");
  const eslint = new ESLint({ cwd: REPO_ROOT, cache: false, fix: false, extensions: [".js", ".ts", ".tsx"], ignorePath: repoPath(".eslintignore"), overrideConfig: { parserOptions: { tsconfigRootDir: REPO_ROOT }, ...(opts.ignorePattern ? { ignorePatterns: opts.ignorePattern } : {}) } });
  return eslint.lintFiles(patterns.map((p) => repoPath(p)));
}

/** Prettier's config resolution for a repo file (what `prettier --check` would use). */
export async function prettierConfigFor(file: string): Promise<Record<string, unknown> | null> {
  const req = createRequire(repoPath("package.json"));
  const prettier = req("prettier");
  return prettier.resolveConfig(repoPath(file), { editorconfig: false, useCache: false });
}

/** Whether `specifier` resolves with Node's CommonJS resolution from `fromFile` (nothing is imported). */
export function resolvesFrom(specifier: string, fromFile: string): boolean {
  try {
    createRequire(repoPath(fromFile)).resolve(specifier);
    return true;
  } catch {
    return false;
  }
}
