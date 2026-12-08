#!/usr/bin/env node
/**
 * run-suite – `npm run test:all` and `npm run test:bugs`.
 *
 *   node scripts/test/run-suite.mjs --all  [--run-id <id>] [--skip-e2e]
 *   node scripts/test/run-suite.mjs --bugs [--run-id <id>] [--scope <name>]... [--module <name>] [--only <IDs>] [--skip-e2e]
 *
 * --all : Vitest unit + integration + browser and Playwright e2e (incl. [BUG] tests;
 *         the `visual` project is excluded). Keeps going after failures, then prints a
 *         summary: passed / failed [BUG] (expected) / OTHER failures (regressions), and
 *         runs check-bugs.mjs. Exit 0 only if there are no other failures and
 *         check-bugs passes.
 * --bugs: only tests whose title contains [BUG] (Vitest -t, Playwright --grep), then
 *         check-bugs.mjs against docs/known-bugs/. With --only <IDs> (a step's targets,
 *         listed in its plan step), only the [BUG] tests of those IDs run (all directories) and
 *         only those entries are checked. With --scope <name> (repeatable, frozen scopes of
 *         closed rounds in scripts/test/bug-scopes.mjs) only the scope's IDs run; with both, --only
 *         decides the tests (the narrower set, the same intersection check-bugs checks). --module <name> is passed to check-bugs (it does
 *         not narrow the test run).
 * Round one re-assembled work/findings.md here; that step is gone (docs/known-bugs/ is the
 * source of truth since round two).
 *
 * Reports go to test-results/<run-id>/ (run id: --run-id, else $CM_TEST_RUN_ID, else
 * "all" / "bugs" / "bugs-<scope>" / "bugs-only-<IDs>"; a plain folder name: an existing FILE of that name in test-results/
 * is refused, e.g. flake-history.jsonl). Give concurrent runs different run ids. Never run two e2e runs
 * at the same time (fixed ports 4498/4499).
 *
 * Build step (before Vitest, with e2e or --all; scripts/test/incremental-build.mjs): the Prisma client is
 * made current, then `tsc -b tsconfig.json` builds packages/core/dist, packages/api/dist and apps/api/build
 * WITHOUT deleting them, so a run on an unchanged tree rewrites nothing there. When the list of source
 * files that feed the build changed since the last successful build (or there is no record of it) the
 * three folders are deleted first (clean build); the log says which kind ran and why. The admin app
 * (apps/backend/build) is not built: no test reads it. `npm run verify:build` stays the clean
 * production build for hand runs; it deletes the folders and so makes the next run build clean too.
 *
 * Flake monitoring (--all only): every run appends ONE record to test-results/flake-history.jsonl
 * (append-only, never rewritten): date, run id, git HEAD, runtime, counts per project, every
 * UNEXPECTED result (a normal test that failed, a [BUG] test that failed other than by assertion
 * or passed, a timeout, a file or runner that crashed, a project without results) with file › title
 * and the first error line,
 * the infrastructure start-up retries of the run (CM_STARTUP_LOG, set here for both runners;
 * browser retries from the report's task meta), the kind of build that ran, and `machine`: the load
 * averages and the other heavy processes on the machine (any repo, not this run's own process tree)
 * at the start and at the end of the run (scripts/test/machine-load.mjs; a failing `ps` is recorded,
 * not fatal). Read it with `node scripts/test/flake-report.mjs`.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BUG_IN_TITLE, classifyFailure, readReport } from "./check-bugs.mjs";
import {
  SCOPES,
  onlyRunId,
  onlyTestPattern,
  scopeTestPattern,
} from "./bug-scopes.mjs";
import { runBuildStep } from "./incremental-build.mjs";
import { snapshotMachine } from "./machine-load.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const argv = process.argv.slice(2);
const mode = argv.includes("--bugs")
  ? "bugs"
  : argv.includes("--all")
    ? "all"
    : null;
if (!mode) {
  console.error(
    "usage: run-suite.mjs --all|--bugs [--run-id <id>] [--scope <name>]... [--module <name>]... [--only <IDs>] [--skip-e2e]"
  );
  process.exit(2);
}
if (argv.includes("--wp")) {
  console.error(
    "run-suite: --wp is gone: list the step's target IDs in its plan step and pass them with --only <IDs>"
  );
  process.exit(2);
}
const opt = (name) => {
  const i = argv.indexOf(name);
  return i > -1 ? argv[i + 1] : undefined;
};
const opts = (name) =>
  argv.flatMap((a, i) =>
    a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []
  );
const scopes = opts("--scope");
for (const sc of scopes) {
  if (!SCOPES[sc]) {
    console.error(
      `unknown scope ${sc} (known: ${Object.keys(SCOPES).join(", ")})`
    );
    process.exit(2);
  }
}
const passThrough = [
  ...opts("--module").flatMap((m) => ["--module", m]),
  ...(opt("--only") ? ["--only", opt("--only")] : []),
];
const onlyIds = (opt("--only") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
// --only is the narrower selection, so it decides the tests even together with --scope
const scopePattern = onlyIds.length
  ? onlyTestPattern(onlyIds)
  : scopes.length
    ? scopeTestPattern(scopes)
    : null;
const rawRunId =
  opt("--run-id") ??
  process.env.CM_TEST_RUN_ID ??
  (onlyIds.length
    ? onlyRunId(onlyIds)
    : scopes.length
      ? `${mode}-${scopes.join("+")}`
      : mode);
// The run id names a directory that is deleted below: refuse anything that is not one plain name.
if (
  rawRunId.trim() === "" ||
  rawRunId === "." ||
  rawRunId === ".." ||
  /[\\/]/.test(rawRunId)
) {
  console.error(
    `refusing run id ${JSON.stringify(rawRunId)}: it must be a plain name (not empty, ".", "..", and without "/" or "\\")`
  );
  process.exit(2);
}
const runId = rawRunId.replace(/[^\w.+-]/g, "_");
const resultsRoot = resolve(REPO_ROOT, "test-results");
const outDir = resolve(resultsRoot, runId);
if (!outDir.startsWith(`${resultsRoot}${sep}`)) {
  console.error(
    `refusing to delete ${outDir}: it is not inside ${resultsRoot}`
  );
  process.exit(2);
}
// The run id must stay a folder name: an existing file of that name (the flake history is one) is not ours to delete.
if (existsSync(outDir) && !lstatSync(outDir).isDirectory()) {
  console.error(
    `refusing run id ${JSON.stringify(rawRunId)}: test-results/${runId} is an existing file, not a folder (the run id must stay a folder name)`
  );
  process.exit(2);
}
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const bin = (name) => resolve(REPO_ROOT, "node_modules/.bin", name);
const startupLog = resolve(outDir, "startup-retries.jsonl");
const env = { ...process.env, TZ: "Europe/Berlin", CM_STARTUP_LOG: startupLog };
const runStarted = Date.now();
const machineStart = mode === "all" ? snapshotMachine() : null;
const run = (label, cmd, args, extraEnv = {}) => {
  console.log(`\n=== ${label}: ${[cmd, ...args].join(" ")}`);
  const t0 = Date.now();
  const r = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: "inherit",
    env: { ...env, ...extraEnv },
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`=== ${label}: exit ${r.status} (${secs} s)`);
  return { status: r.status ?? 1, secs };
};

const steps = [];
const runVitest = true;
const runE2e = !argv.includes("--skip-e2e");
const bugPattern = mode === "bugs" ? (scopePattern ?? "\\[BUG\\]") : null;

const vitestJson = resolve(
  outDir,
  mode === "bugs" ? "vitest-bugs.json" : "vitest.json"
);
const pwJson = resolve(
  outDir,
  mode === "bugs" ? "playwright-bugs.json" : "playwright.json"
);

// The build runs before Vitest, because the build smoke tests, the e2e stack and the e2e job runs use
// packages/*/dist and apps/api/build. It is incremental (no folder is deleted) unless the source file
// list changed; it needs no test environment: tsc reads none, and the Prisma CLI gets its own explicit
// one (packages/api/test/support/prisma-client.ts). The admin app build is not part of a test run.
let build = null;
if (runE2e || mode === "all") {
  build = await buildStep();
  steps.push({ name: "build", ...build });
}

if (runVitest) {
  const args = [
    "run",
    "--project",
    "unit",
    "--project",
    "integration",
    "--project",
    "browser",
    "--passWithNoTests",
  ];
  if (bugPattern) args.push("-t", bugPattern);
  args.push(
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${vitestJson}`
  );
  steps.push({ name: "vitest", ...run("vitest", bin("vitest"), args) });
}

if (runE2e) {
  if (build?.status === 0) {
    const args = [
      "test",
      "-c",
      "e2e/playwright.config.ts",
      "--project=e2e",
      "--reporter=list,json",
      "--pass-with-no-tests",
    ];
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
if (runVitest && !existsSync(vitestJson))
  missing.push("vitest JSON report missing (Vitest crashed?)");
if (runE2e && steps.find((s) => s.name === "playwright") && !existsSync(pwJson))
  missing.push("Playwright JSON report missing");
if (build && build.status !== 0)
  missing.push(runE2e ? "build failed – e2e not run" : "build failed");

const tests = reports.flatMap((f) => {
  try {
    return readReport(f);
  } catch (err) {
    missing.push(
      `${f.replace(`${REPO_ROOT}/`, "")} unreadable: ${err?.message ?? err}`
    );
    return [];
  }
});
// Same rule as check-bugs: a [BUG] test carries "[BUG] <ID>" in its title.
const isBug = (t) => BUG_IN_TITLE.test(t.title);
const passed = tests.filter((t) => t.status === "passed");
const skipped = tests.filter((t) => t.status === "skipped");
const failedBug = tests.filter((t) => t.status === "failed" && isBug(t));
const other = tests.filter((t) => t.status === "failed" && !isBug(t));
const passingBug = passed.filter(isBug);

// files that failed to load (Vitest: a test file with an import error has no assertions)
const readJson = (f) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return {};
  }
};
for (const f of reports) {
  const json = readJson(f);
  for (const tr of json.testResults ?? []) {
    if (
      tr.status === "failed" &&
      !(tr.assertionResults ?? []).some((a) => a.status === "failed")
    ) {
      other.push({
        file: tr.name.replace(`${REPO_ROOT}/`, ""),
        title: "(file failed to run)",
        message: tr.message ?? "",
      });
    }
  }
  for (const e of json.errors ?? [])
    other.push({
      file: "(playwright)",
      title: "global error",
      message: e.message ?? String(e),
    });
}

// a runner that exits non-zero without any recorded failure crashed (unhandled error,
// globalSetup/webServer failure, …) – never report that as OK
const failedBy = (runner) =>
  tests.some((t) => t.runner === runner && t.status === "failed") ||
  other.some((t) =>
    runner === "playwright"
      ? t.file === "(playwright)"
      : t.file !== "(playwright)"
  );
const vStep = steps.find((s) => s.name === "vitest");
if (vStep && vStep.status !== 0 && !failedBy("vitest"))
  missing.push(
    `vitest exited ${vStep.status} without a failed test (unhandled error or setup failure – see log above)`
  );
const pStep = steps.find((s) => s.name === "playwright");
if (pStep && pStep.status !== 0 && !failedBy("playwright"))
  missing.push(
    `playwright exited ${pStep.status} without a failed test (webServer/globalSetup failure? – see log above)`
  );

const check = run("check-bugs", process.execPath, [
  resolve(REPO_ROOT, "scripts/test/check-bugs.mjs"),
  "--run-id",
  runId,
  ...scopes.flatMap((sc) => ["--scope", sc]),
  ...passThrough,
  ...reports.flatMap((f) => ["--report", f]),
]);

console.log(
  `\n================ ${mode === "all" ? "test:all" : "test:bugs"} summary (${runId}) ================`
);
for (const s of steps)
  console.log(`  ${s.name.padEnd(12)} exit ${s.status}  ${s.secs} s`);
console.log(
  `  passed:                          ${passed.length}${passingBug.length ? `  (of which ${passingBug.length} [BUG] tests PASS – see check-bugs)` : ""}`
);
console.log(`  failed [BUG] tests (expected):   ${failedBug.length}`);
console.log(`  skipped / todo:                  ${skipped.length}`);
console.log(`  OTHER failures (regressions):    ${other.length}`);
for (const t of other) console.log(`    ✗ ${t.file} › ${t.title}`);
for (const m of missing) console.log(`  ! ${m}`);
console.log(
  `  check-bugs:                      ${check.status === 0 ? "ok" : "FAILED"}`
);
console.log(
  `  reports:                         ${reports.map((f) => f.replace(`${REPO_ROOT}/`, "")).join(", ") || "none"}`
);

const ok = other.length === 0 && check.status === 0 && missing.length === 0;
if (mode === "all") {
  try {
    const record = flakeRecord(ok);
    appendFileSync(
      resolve(REPO_ROOT, "test-results", "flake-history.jsonl"),
      `${JSON.stringify(record)}\n`
    );
    console.log(
      `  flake history:                   ${record.unexpected.length} unexpected, ${record.startupRetries.length} start-up retries (test-results/flake-history.jsonl)`
    );
  } catch (err) {
    console.log(`  ! flake history not written: ${err?.message ?? err}`);
  }
}
console.log(ok ? "  RESULT: OK" : "  RESULT: FAILED");
process.exit(ok ? 0 : 1);

// ---------- build step ----------
async function buildStep() {
  try {
    // loaded here, not at the top: a missing or broken helper is a failed build step, not a crash
    const { ensurePrismaClient } = await import(
      "../../packages/api/test/support/prisma-client.ts"
    );
    return runBuildStep({
      root: REPO_ROOT,
      ensureClient: ensurePrismaClient,
      runTsc: () => run("build", bin("tsc"), ["-b", "tsconfig.json"]),
    });
  } catch (err) {
    console.log(`=== build: failed before tsc: ${err?.message ?? err}`);
    return { status: 1, secs: "0.0", detail: "failed before tsc" };
  }
}

// ---------- flake history (one record per full run) ----------
function flakeRecord(ok) {
  const firstLine = (m) =>
    (
      `${m ?? ""}`
        // biome-ignore lint/suspicious/noControlCharactersInRegex: the pattern names control characters on purpose
        .replace(/\u001b\[[0-9;]*m/g, "")
        .split("\n")
        .find((l) => l.trim()) ?? ""
    )
      .trim()
      .slice(0, 300);
  const project = (t) =>
    t.runner === "playwright"
      ? "e2e"
      : /\.browser\.test\.tsx$/.test(t.file)
        ? "browser"
        : /^packages\/api\/test\/integration\//.test(t.file)
          ? "integration"
          : "unit";
  // browser tests: the JSON failure text of a command error can be just "STACK_TRACE_ERROR";
  // the browser setup stores the real first line in task meta (firstError, startupRetry)
  const meta = new Map();
  for (const file of existsSync(vitestJson)
    ? (readJson(vitestJson).testResults ?? [])
    : []) {
    for (const a of file.assertionResults ?? []) {
      if (a.meta && Object.keys(a.meta).length)
        meta.set(
          `${file.name.replace(`${REPO_ROOT}/`, "")}|${a.fullName}`,
          a.meta
        );
    }
  }
  const counts = {};
  const unexpected = [];
  for (const t of tests) {
    const pr = project(t);
    counts[pr] ??= { passed: 0, bug: 0, other: 0, skipped: 0 };
    const c = counts[pr];
    const m = meta.get(`${t.file}|${t.title}`) ?? {};
    const error = firstLine(m.firstError ?? t.message);
    if (t.status === "skipped") c.skipped++;
    else if (t.status === "passed") {
      c.passed++;
      if (isBug(t))
        unexpected.push({
          kind: "bug-passed",
          project: pr,
          file: t.file,
          title: t.title,
          error: "",
        });
    } else if (isBug(t)) {
      c.bug++;
      const how = t.timedOut ? "timeout" : classifyFailure(t.message); // exactly check-bugs' classification
      if (how !== "assertion")
        unexpected.push({
          kind: t.timedOut ? "timeout" : `bug-${how}`,
          project: pr,
          file: t.file,
          title: t.title,
          error,
        });
    } else {
      c.other++;
      unexpected.push({
        kind: t.timedOut ? "timeout" : "failed",
        project: pr,
        file: t.file,
        title: t.title,
        error,
      });
    }
  }
  for (const o of other.filter((x) => !tests.includes(x))) {
    unexpected.push({
      kind: o.file === "(playwright)" ? "runner-error" : "file-failed",
      project: o.file === "(playwright)" ? "e2e" : project({ file: o.file }),
      file: o.file,
      title: o.title,
      error: firstLine(o.message),
    });
  }
  for (const msg of missing)
    unexpected.push({
      kind: "crash",
      project: "",
      file: "",
      title: "",
      error: firstLine(msg),
    });
  // a project that crashed or never ran leaves no results at all (the [BUG] failures of the
  // other projects would hide its non-zero exit)
  for (const pr of [
    "unit",
    "integration",
    "browser",
    ...(runE2e ? ["e2e"] : []),
  ]) {
    if (!counts[pr])
      unexpected.push({
        kind: "project-missing",
        project: pr,
        file: "",
        title: "",
        error: `no ${pr} results in the reports (project crashed or did not run)`,
      });
  }

  const startupRetries = [];
  if (existsSync(startupLog)) {
    for (const line of readFileSync(startupLog, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        startupRetries.push(JSON.parse(line));
      } catch {
        startupRetries.push({
          label: "(unreadable line)",
          error: line.slice(0, 200),
        });
      }
    }
  }
  for (const [key, m] of meta) {
    if (m.startupRetry)
      startupRetries.push({
        label: m.startupRetry.label,
        error: m.startupRetry.error,
        file: key.split("|")[0],
      });
  }

  let head = "";
  let dirty = null;
  try {
    head = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: REPO_ROOT,
      stdio: "pipe",
    })
      .toString()
      .trim();
    dirty =
      execFileSync("git", ["status", "--porcelain"], {
        cwd: REPO_ROOT,
        stdio: "pipe",
      })
        .toString()
        .trim().length > 0;
  } catch {
    // no git
  }
  return {
    date: new Date(runStarted).toISOString(),
    runId,
    e2e: runE2e,
    head,
    dirty,
    result: ok ? "OK" : "FAILED",
    checkBugs: check.status === 0 ? "ok" : "failed",
    runtimeSecs: Math.round((Date.now() - runStarted) / 100) / 10,
    steps: steps.map((st) => ({
      name: st.name,
      exit: st.status,
      secs: Number(st.secs),
      ...(st.detail ? { detail: st.detail } : {}),
    })),
    counts,
    unexpected,
    startupRetries,
    machine: { start: machineStart, end: snapshotMachine() },
  };
}
