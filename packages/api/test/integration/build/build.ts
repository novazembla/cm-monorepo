/**
 * Helpers of the build smoke tests (build-smoke.test.ts).
 *
 *   BUILD_STEPS          the only part that changes with the build tool (today `tsc -b` on the root solution file)
 *   await buildOnce()    runs the steps once per process; throws with the tail of stderr on a failed step
 *   relativeImportProblems()   "<file> -> <specifier>" for every relative specifier that is not an existing file
 *   deployScriptPaths()  the cron and deploy script paths the code, the npm scripts and the README deploy notes name
 *   linkErrors(stderr)   the module-linking error lines of a plain-Node import
 *
 * No step deletes dist/build or runs prisma generate: the e2e stack and the e2e job runs read packages/core/dist
 * while Vitest runs, and the global setups keep the generated client fresh.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { importSpecifiers, isRelative } from "../../../../../scripts/test/repo-checks/imports";
import { REPO_ROOT } from "../../support/paths";

export const BUILD_STEPS: { name: string; cmd: string; args: string[] }[] = [
  // the root solution file builds core, api and apps/api; incremental, so a no-op after the build step of a full run (same command, nothing deleted)
  { name: "tsc -b", cmd: "node_modules/.bin/tsc", args: ["-b", "tsconfig.json"] },
];

/** The built folders the smoke tests look at. */
export const BUILT_DIRS = ["packages/core/dist", "packages/api/dist", "apps/api/build"];

let built: Promise<void> | undefined;

export function buildOnce(): Promise<void> {
  built ??= Promise.resolve().then(() => {
    for (const step of BUILD_STEPS) {
      const r = spawnSync(resolve(REPO_ROOT, step.cmd), step.args, { cwd: REPO_ROOT, env: { ...process.env }, encoding: "utf8", maxBuffer: 64 << 20 });
      if (r.status !== 0) {
        throw new Error(`build step "${step.name}" failed (exit ${r.status}, signal ${r.signal}):\n${(r.stderr ?? "").slice(-4096)}`);
      }
    }
  });
  return built;
}

/** Repo-relative .js/.mjs files below a repo directory. */
export function builtFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const name of readdirSync(abs)) {
      if (name === "node_modules") continue;
      const p = join(abs, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.m?js$/.test(name)) out.push(relative(REPO_ROOT, p));
    }
  };
  walk(resolve(REPO_ROOT, dir));
  return out.sort();
}

/** Node ESM's rule: a relative specifier names an existing file, with its extension and no directory index. */
export function relativeImportProblems(files: string[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    for (const spec of importSpecifiers(file)) {
      if (!isRelative(spec)) continue;
      const target = resolve(dirname(resolve(REPO_ROOT, file)), spec);
      if (!(existsSync(target) && statSync(target).isFile())) problems.push(`${file} -> ${spec}`);
    }
  }
  return problems;
}

/**
 * Cron and deploy script paths (repo-relative, de-duplicated) named by the code, the npm scripts and the
 * deploy notes in the root README (the deploy itself lives outside this repo).
 */
export function deployScriptPaths(): string[] {
  const paths = new Set<string>();
  const cronDir = resolve(REPO_ROOT, "packages/api/src/cron-jobs");
  for (const name of readdirSync(cronDir).filter((n) => n.endsWith(".ts"))) {
    const text = readFileSync(join(cronDir, name), "utf8");
    for (const m of text.matchAll(/\/dist\/scripts\/([\w.-]+\.js)/g)) paths.add(`packages/api/dist/scripts/${m[1]}`);
    for (const m of text.matchAll(/script = "([\w.-]+\.js)"/g)) paths.add(`packages/api/dist/scripts/${m[1]}`);
  }
  for (const file of ["package.json", "README.md"]) {
    const text = readFileSync(resolve(REPO_ROOT, file), "utf8");
    for (const m of text.matchAll(/\b((?:packages\/api\/dist|apps\/api\/build)\/[\w./-]+\.js)\b/g)) paths.add(m[1]);
  }
  return [...paths].sort();
}

const LINK_ERROR =
  /ERR_MODULE_NOT_FOUND|ERR_UNSUPPORTED_DIR_IMPORT|ERR_PACKAGE_PATH_NOT_EXPORTED|ERR_UNKNOWN_FILE_EXTENSION|ERR_IMPORT_ATTRIBUTE_MISSING|does not provide an export named|Named export '.*' not found/;

export const linkErrors = (stderr: string): string[] => stderr.split("\n").filter((l) => LINK_ERROR.test(l));
