/**
 * `npm run verify` type-checks with the projects named in its `verify:types:*` scripts. Every
 * TypeScript test file must belong to one of them, otherwise type errors in tests go unnoticed.
 * Read-only: `tsc --listFilesOnly` lists the project's files and emits nothing.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sourceFiles } from "./imports";
import { readRepoJson, REPO_ROOT, repoPath } from "./support";

const TEST_DIRS = [
  "packages/api/test",
  "packages/core/test",
  "apps/backend/test",
  "e2e",
  "scripts/test",
];

/** The `-p` projects of every `verify:types:*` script that `verify` runs. */
function verifyProjects(): string[] {
  const scripts = readRepoJson<{ scripts: Record<string, string> }>(
    "package.json"
  ).scripts;
  const called = [...scripts.verify.matchAll(/npm run ([\w:.-]+)/g)].map(
    (m) => m[1]
  );
  return called
    .filter((name) => name.startsWith("verify:types"))
    .flatMap((name) =>
      [...scripts[name].matchAll(/\btsc\b.*?(?:-p|--project)\s+(\S+)/g)].map(
        (m) => m[1]
      )
    );
}

function projectFiles(project: string): Set<string> {
  // the "exports" map of TypeScript 7 does not list the bin file, so it is found through the package's own "bin" entry
  const tsc = repoPath(
    "node_modules",
    "typescript",
    readRepoJson<{ bin: { tsc: string } }>(
      "node_modules/typescript/package.json"
    ).bin.tsc
  );
  const out = execFileSync(
    process.execPath,
    [tsc, "-p", repoPath(project), "--listFilesOnly"],
    { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  return new Set(
    out
      .split("\n")
      .filter(Boolean)
      .map((f) => f.trim())
  );
}

describe("type checking in verify", () => {
  it("every test directory is included by a type-check project used in verify", () => {
    const projects = verifyProjects();
    expect(projects.length).toBeGreaterThan(0);
    const covered = new Set<string>();
    for (const p of projects) for (const f of projectFiles(p)) covered.add(f);

    const uncovered: string[] = [];
    for (const dir of TEST_DIRS.filter((d) => existsSync(repoPath(d)))) {
      const files = sourceFiles(dir).filter((f) => /\.tsx?$/.test(f));
      const missing = files.filter((f) => !covered.has(repoPath(f)));
      if (files.length > 0 && missing.length > 0)
        uncovered.push(`${dir}: ${missing.length} of ${files.length} files`);
    }
    expect(uncovered).toEqual([]);
  }, 120_000);
});
