#!/usr/bin/env node
/**
 * run-suite – `npm run test:all` and `npm run test:bugs`.
 *
 *   node scripts/test/run-suite.mjs --all  [--run-id <id>] [--skip-e2e]
 *   node scripts/test/run-suite.mjs --bugs [--run-id <id>] [--scope <name>]... [--wp WPn] [--module <name>] [--only <IDs>] [--skip-e2e]
 *
 * --all : Vitest unit + integration + browser and Playwright e2e (incl. [BUG] tests;
 *         the `visual` project is excluded). Keeps going after failures, then prints a
 *         summary: passed / failed [BUG] (expected) / OTHER failures (regressions), and
 *         runs check-bugs.mjs. Exit 0 only if there are no other failures and
 *         check-bugs passes.
 * --bugs: only tests whose title contains [BUG] (Vitest -t, Playwright --grep), then
 *         check-bugs.mjs against docs/known-bugs/. With --scope <name> (repeatable,
 *         scripts/test/bug-scopes.mjs) or --wp WPn (= --scope <CURRENT_ROUND>-wpN), only the
 *         [BUG] tests of the scope's IDs run (all directories; WPs add tests in each other's
 *         files) and only the scope's entries are checked. --module <name> / --only <IDs>
 *         are passed to check-bugs (they do not narrow the test run).
 * Round one re-assembled work/findings.md here; that step is gone (docs/known-bugs/ is the
 * source of truth since round two, decisions-log R2-D1).
 *
 * Reports go to test-results/<run-id>/ (run id: --run-id, else $CM_TEST_RUN_ID, else
 * "all" / "bugs" / "bugs-<scope>"). Give concurrent runs different run ids. Never run two e2e runs at
 * the same time (fixed ports 4498/4499); e2e also rebuilds packages/core/dist.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT, readReport } from "./check-bugs.mjs";
import { SCOPES, scopeTestPattern, wpScope } from "./bug-scopes.mjs";

const argv = process.argv.slice(2);
const mode = argv.includes("--bugs") ? "bugs" : argv.includes("--all") ? "all" : null;
if (!mode) {
  console.error("usage: run-suite.mjs --all|--bugs [--run-id <id>] [--scope <name>]... [--wp WPn] [--module <name>]... [--only <IDs>] [--skip-e2e]");
  process.exit(2);
}
const opt = (name) => {
  const i = argv.indexOf(name);
  return i > -1 ? argv[i + 1] : undefined;
};
const opts = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
const scopes = [...opts("--scope"), ...opts("--wp").map(wpScope)];
for (const sc of scopes) {
  if (!SCOPES[sc]) {
    console.error(`unknown scope ${sc} (known: ${Object.keys(SCOPES).join(", ")})`);
    process.exit(2);
  }
}
const passThrough = [...opts("--module").flatMap((m) => ["--module", m]), ...(opt("--only") ? ["--only", opt("--only")] : [])];
const scopePattern = scopes.length ? scopeTestPattern(scopes) : null;
const runId = (opt("--run-id") ?? process.env.CM_TEST_RUN_ID ?? (scopes.length ? `${mode}-${scopes.join("+")}` : mode)).replace(/[^\w.+-]/g, "_");
const outDir = resolve(REPO_ROOT, "test-results", runId);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const bin = (name) => resolve(REPO_ROOT, "node_modules/.bin", name);
const env = { ...process.env, TZ: "Europe/Berlin" };
const run = (label, cmd, args, extraEnv = {}) => {
  console.log(`\n=== ${label}: ${[cmd, ...args].join(" ")}`);
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: REPO_ROOT, stdio: "inherit", env: { ...env, ...extraEnv } });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`=== ${label}: exit ${r.status} (${secs} s)`);
  return { status: r.status ?? 1, secs };
};

const steps = [];
const runVitest = true;
const runE2e = !argv.includes("--skip-e2e");
const bugPattern = mode === "bugs" ? scopePattern ?? "\\[BUG\\]" : null;

const vitestJson = resolve(outDir, mode === "bugs" ? "vitest-bugs.json" : "vitest.json");
const pwJson = resolve(outDir, mode === "bugs" ? "playwright-bugs.json" : "playwright.json");

if (runVitest) {
  const args = ["run", "--project", "unit", "--project", "integration", "--project", "browser", "--passWithNoTests"];
  if (bugPattern) args.push("-t", bugPattern);
  args.push("--reporter=default", "--reporter=json", `--outputFile.json=${vitestJson}`);
  steps.push({ name: "vitest", ...run("vitest", bin("vitest"), args) });
}

if (runE2e) {
  const core = run("core build", "npm", ["run", "package:core:build"]);
  steps.push({ name: "core build", ...core });
  if (core.status === 0) {
    const args = ["test", "-c", "e2e/playwright.config.ts", "--project=e2e", "--reporter=list,json", "--pass-with-no-tests"];
    if (bugPattern) args.push("--grep", bugPattern);
    steps.push({
      name: "playwright",
      ...run("playwright e2e", bin("playwright"), args, {
        PLAYWRIGHT_JSON_OUTPUT_FILE: pwJson,
        PLAYWRIGHT_JSON_OUTPUT_NAME: pwJson,
        CM_TEST_RUN_ID: runId,
      }),
    });
  }
}

// ---------- summary ----------
const reports = [vitestJson, pwJson].filter((f) => existsSync(f));
const missing = [];
if (runVitest && !existsSync(vitestJson)) missing.push("vitest JSON report missing (Vitest crashed?)");
if (runE2e && steps.find((s) => s.name === "playwright") && !existsSync(pwJson)) missing.push("Playwright JSON report missing");
if (runE2e && steps.find((s) => s.name === "core build")?.status) missing.push("package:core:build failed – e2e not run");

const tests = reports.flatMap((f) => readReport(f));
const isBug = (t) => /\[BUG\]/.test(t.title);
const passed = tests.filter((t) => t.status === "passed");
const skipped = tests.filter((t) => t.status === "skipped");
const failedBug = tests.filter((t) => t.status === "failed" && isBug(t));
const other = tests.filter((t) => t.status === "failed" && !isBug(t));
const passingBug = passed.filter(isBug);

// files that failed to load (Vitest: a test file with an import error has no assertions)
for (const f of reports) {
  const json = JSON.parse(readFileSync(f, "utf8"));
  for (const tr of json.testResults ?? []) {
    if (tr.status === "failed" && !(tr.assertionResults ?? []).some((a) => a.status === "failed")) {
      other.push({ file: tr.name.replace(`${REPO_ROOT}/`, ""), title: "(file failed to run)", message: tr.message ?? "" });
    }
  }
  for (const e of json.errors ?? []) other.push({ file: "(playwright)", title: "global error", message: e.message ?? String(e) });
}

// a runner that exits non-zero without any recorded failure crashed (unhandled error,
// globalSetup/webServer failure, …) – never report that as OK
const failedBy = (runner) => tests.some((t) => t.runner === runner && t.status === "failed") || other.some((t) => (runner === "playwright" ? t.file === "(playwright)" : t.file !== "(playwright)"));
const vStep = steps.find((s) => s.name === "vitest");
if (vStep && vStep.status !== 0 && !failedBy("vitest")) missing.push(`vitest exited ${vStep.status} without a failed test (unhandled error or setup failure – see log above)`);
const pStep = steps.find((s) => s.name === "playwright");
if (pStep && pStep.status !== 0 && !failedBy("playwright")) missing.push(`playwright exited ${pStep.status} without a failed test (webServer/globalSetup failure? – see log above)`);

const check = run("check-bugs", process.execPath, [
  resolve(REPO_ROOT, "scripts/test/check-bugs.mjs"),
  "--run-id", runId,
  ...scopes.flatMap((sc) => ["--scope", sc]),
  ...passThrough,
  ...reports.flatMap((f) => ["--report", f]),
]);

console.log(`\n================ ${mode === "all" ? "test:all" : "test:bugs"} summary (${runId}) ================`);
for (const s of steps) console.log(`  ${s.name.padEnd(12)} exit ${s.status}  ${s.secs} s`);
console.log(`  passed:                          ${passed.length}${passingBug.length ? `  (of which ${passingBug.length} [BUG] tests PASS – see check-bugs)` : ""}`);
console.log(`  failed [BUG] tests (expected):   ${failedBug.length}`);
console.log(`  skipped / todo:                  ${skipped.length}`);
console.log(`  OTHER failures (regressions):    ${other.length}`);
for (const t of other) console.log(`    ✗ ${t.file} › ${t.title}`);
for (const m of missing) console.log(`  ! ${m}`);
console.log(`  check-bugs:                      ${check.status === 0 ? "ok" : "FAILED"}`);
console.log(`  reports:                         ${reports.map((f) => f.replace(`${REPO_ROOT}/`, "")).join(", ") || "none"}`);

const ok = other.length === 0 && check.status === 0 && missing.length === 0;
console.log(ok ? "  RESULT: OK" : "  RESULT: FAILED");
process.exit(ok ? 0 : 1);
