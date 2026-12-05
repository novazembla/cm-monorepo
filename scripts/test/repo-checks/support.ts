/**
 * Read-only helpers for repo checks (Vitest `unit` project, scripts/test/repo-checks/**\/*.test.ts).
 * Tooling bugs (lint, formatting/git hooks, scripts and links, seed imports) are tested here. Nothing here writes to git or the tree.
 *
 *   repoPath("package.json")                       absolute path in the repo (the test cwd is the sandbox!)
 *   readRepoJson("apps/api/package.json")
 *   gitConfigGet("core.hooksPath")                 -> string | null   (git config --get, read-only)
 *   lintFiles(["packages/api/src"])                -> { checkedFiles, results } from `biome lint` (cwd = repo root, nothing written)
 *   formatSnippet("const a = 'x'", "packages/api/src/app.ts")   -> what `biome format` prints for it with the project config
 *   formatterCoversFile("packages/api/src/app.ts")    -> true when biome.json puts the file in the formatter scope
 *   resolvesFrom("utils", "packages/api/src/db/seed/init.dev.ts")   -> true/false (Node resolution, no import)
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../.."
);
export const repoPath = (...p: string[]): string => resolve(REPO_ROOT, ...p);
// biome-ignore lint/suspicious/noExplicitAny: callers read arbitrary repo JSON files field by field; a stricter default would need a type per file
export const readRepoJson = <T = any>(p: string): T =>
  JSON.parse(readFileSync(repoPath(p), "utf8"));

/** `git config --get <key>` in the repo; null when unset. Read-only. */
export function gitConfigGet(key: string): string | null {
  try {
    return execFileSync("git", ["config", "--get", key], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    return null;
  }
}

export type LintMessage = {
  severity: 1 | 2;
  line: number;
  ruleId: string | null;
  message: string;
  fatal?: boolean;
};
export type LintResult = { filePath: string; messages: LintMessage[] };

type BiomeReport = {
  summary: { changed: number; unchanged: number };
  diagnostics: {
    severity: string;
    message: string;
    category: string | null;
    location?: { path?: string; start?: { line: number } };
  }[];
};

/** Runs the Biome CLI from the repo root and returns its JSON report (exit code 1 only means "errors found"). */
function biomeJson(args: string[], input?: string): BiomeReport {
  let stdout: string;
  try {
    stdout = execFileSync(
      repoPath("node_modules/.bin/biome"),
      [...args, "--reporter=json", "--max-diagnostics=none"],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
        input,
        maxBuffer: 256 << 20,
        stdio: ["pipe", "pipe", "pipe"],
      }
    );
  } catch (err) {
    stdout = (err as { stdout?: string }).stdout ?? "";
    if (!stdout) throw err;
  }
  return JSON.parse(stdout) as BiomeReport;
}

/**
 * Biome lint on repo-relative files or folders (no fix, nothing written). `checkedFiles` is Biome's own count of
 * the files it looked at, so a config that lints nothing shows up. A given *file* gets a result even when it is clean.
 */
export function lintFiles(patterns: string[]): {
  checkedFiles: number;
  results: LintResult[];
} {
  const report = biomeJson(["lint", ...patterns]);
  const byFile = new Map<string, LintResult>();
  for (const p of patterns)
    if (statSync(repoPath(p)).isFile())
      byFile.set(repoPath(p), { filePath: repoPath(p), messages: [] });
  for (const d of report.diagnostics) {
    const filePath = repoPath(d.location?.path ?? "");
    const result = byFile.get(filePath) ?? { filePath, messages: [] };
    byFile.set(filePath, result);
    result.messages.push({
      severity: d.severity === "error" || d.severity === "fatal" ? 2 : 1,
      line: d.location?.start?.line ?? 0,
      ruleId: d.category,
      message: d.message,
      ...(d.category === "parse" ? { fatal: true } : {}),
    });
  }
  return {
    checkedFiles: report.summary.changed + report.summary.unchanged,
    results: [...byFile.values()],
  };
}

/** The Biome formatter's output for `code` as if it were the repo file `asFile` (project config applies; nothing written). */
export function formatSnippet(code: string, asFile: string): string {
  return execFileSync(
    repoPath("node_modules/.bin/biome"),
    ["format", `--stdin-file-path=${repoPath(asFile)}`],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      input: code,
    }
  );
}

/** Whether the Biome formatter counts the repo file as processed (inside the formatter scope of biome.json). */
export function formatterCoversFile(file: string): boolean {
  const report = biomeJson(["format", file]);
  return report.summary.changed + report.summary.unchanged > 0;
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
