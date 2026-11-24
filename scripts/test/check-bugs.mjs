#!/usr/bin/env node
/**
 * check-bugs – cross-check `[BUG]` tests against docs/known-bugs/ (the single source
 * of truth since round two) and docs/known-security-issues.md. Policy:
 * docs/testing/bug-policy.md; origin: round two's plan (tag round/two).
 *
 * Usage:
 *   node scripts/test/check-bugs.mjs [--strict | --final] [--summary] [--report <json>]... [--run-id <id>]
 *        [--scope <name>]... [--wp WPn] [--module <name>]... [--pattern <slug>]... [--only EV-1,S4]
 *        [--out <bug-report.md>]
 *        [--bugs <known-bugs folder or one .md file>] [--sec <known-security-issues.md>]
 *
 * Reports: Vitest JSON and Playwright JSON. Without --report, every *.json in
 * test-results/<run-id>/ is read (run id: --run-id, else $CM_TEST_RUN_ID, else "local").
 *
 * Entries: every `### <ID> …` heading in docs/known-bugs/*.md, ID forms EV|IO|BD|CSV|XLS|UI|KB-n
 * and README S|D|F|A<n> (an entry titled "… (rest)" still has the plain ID in its heading).
 * Bullets read: **Proven by:**, **Also:** (README aliases), **Security:** (SEC refs; the
 * new form "SEC-n – rating – text" defines SEC-n), **Severity:**, **Class:**, **Module:**,
 * **Where:** ("file:line" or "file › function"), **Pattern:** (optional, directly after **Module:**:
 * backticked kebab-case slugs, comma-separated – "`slug-a`, `slug-b`").
 * Patterns: a pattern is a shared cause in code (one location, or copies of the same logic, that
 * one generic change fixes for every member). The catalogue is the one table in the
 * "## Patterns" section of docs/known-bugs/README.md (read from the joined text, so a single-file
 * fixture can carry its own): | Pattern | What goes wrong | Code (every copy) | Generic fix |,
 * first cell the slug in backticks. The section ends at the next "## " heading.
 * Placement (folder only): an entry naming one module lives in <module>.md, one naming several
 * in cross-cutting.md, none in README.md (scripts/test/known-bugs-files.mjs › placementProblems).
 * **Proven by** states (decided by the leading text of the value):
 *   proven  – one or more tests `<file> › <full test title>` (inline in backticks, or as
 *             backticked sub-bullets under an empty "**Proven by:**")
 *   none    – "no test yet", "no `[BUG]` test …", "no test for …" (any "no …" prose; backticks
 *             in that prose are NOT read as tests – F18/KB-4 name characterisation tests)
 *   pending – "pending – <reason>"
 *   exempt  – "exempt – <reason> (owner decision <ref>)"
 *
 * Levels (exit 1 on any error):
 *   default  errors: [BUG] test whose ID has no entry; Proven-by test missing from a file that ran,
 *            passing, timed out or failing by crash instead of assertion; Proven-by test
 *            without "[BUG] <same ID>" in its title; duplicate heading IDs; unparseable
 *            Proven by / exempt without owner decision; SEC entry referencing a bug ID that
 *            has no entry; an entry referencing a SEC id that exists neither in
 *            known-security-issues.md nor as a **Security:** bullet; a **Pattern:** bullet that is
 *            empty, holds a malformed slug or names a slug missing from the catalogue; a
 *            duplicate slug or a malformed row in the catalogue.
 *            warnings: catalogue slugs no open entry uses, unproven entries (one summary line), pending entries, [BUG] tests not
 *            named in their entry's Proven by, tests that could not be verified (runner or file not run).
 *   --strict also errors for "no test yet"/pending/missing Proven by (unless exempt), and for
 *            SEC issues without an entry (first SEC reference) proven by failing [BUG] tests.
 *   --final  --strict plus every entry has **Class:** and **Module:** bullets, plus
 *            "generated known-security-issues.md is up to date" (checkGeneratedSecurityList
 *            regenerates it in memory with scripts/test/security-view.mjs and compares).
 *   --summary prints counts by severity, proof state, security, area, class, module and pattern
 *            (plan §3.7: the lists store no counts).
 *
 * Filters (combine as an intersection; --scope, --module and --pattern are each a union):
 *   --scope <name>   scopes from scripts/test/bug-scopes.mjs (r1-wp1…7, r2-wp1…7, …)
 *   --wp WPn         alias for --scope <CURRENT_ROUND>-wpN (bug-scopes.mjs, now api)
 *   --module <name>  entries whose **Module:** bullet names <name> (plan §3.5 module names)
 *   --pattern <slug> entries whose **Pattern:** bullet names <slug> (warns if not in the catalogue)
 *   --only <IDs>     comma-separated IDs
 * Filters restrict entries, SEC entries (own ID or referenced by an entry in scope) and
 * [BUG] tests (by their ID).
 *
 * History: round one read docs/testing/findings/*.md (assembled into work/findings.md by
 * assemble-findings.mjs). Those files stay as history and are no longer read.
 *
 * Writes a markdown report to --out (default test-results/<run-id>/bug-report[-<scope>].md).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SCOPES, scopeMatcher, wpScope } from "./bug-scopes.mjs";
import { generateSecurityList, securityProblems } from "./security-view.mjs";
import {
  KNOWN_BUGS_DIR,
  loadKnownBugs,
  placementProblems,
} from "./known-bugs-files.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const KNOWN_BUGS = KNOWN_BUGS_DIR;
export const KNOWN_SEC = resolve(REPO_ROOT, "docs/known-security-issues.md");

const ID_SRC = String.raw`(?:(?:EV|IO|BD|CSV|XLS|UI|KB)-\d+|[SDFA]\d+)`;
export const ID_RE = new RegExp(`^${ID_SRC}$`);
export const BUG_IN_TITLE = new RegExp(
  String.raw`\[BUG\]\s+(${ID_SRC})(?![\w-])`
);

const toRepoPath = (p) => {
  const abs = isAbsolute(p) ? p : resolve(REPO_ROOT, p);
  return relative(REPO_ROOT, abs).split("\\").join("/");
};

/* ---------------- reports ---------------- */

/**
 * Normalise Vitest and Playwright JSON reports into
 * { runner, file, title (full, with describe names), leaf (the test's own title), status, message, timedOut }.
 */
export function readReport(path) {
  const json = JSON.parse(readFileSync(path, "utf8"));
  const out = [];
  if (Array.isArray(json.testResults)) {
    for (const file of json.testResults) {
      for (const a of file.assertionResults ?? []) {
        const status =
          a.status === "passed"
            ? "passed"
            : a.status === "failed"
              ? "failed"
              : "skipped";
        const message = (a.failureMessages ?? []).join("\n");
        out.push({
          runner: "vitest",
          file: toRepoPath(file.name),
          title: a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(" "),
          leaf: a.title,
          status,
          message,
          timedOut: /Test timed out|timed out in \d+ms/i.test(message),
        });
      }
    }
  } else if (Array.isArray(json.suites)) {
    const rootDir = json.config?.rootDir ?? REPO_ROOT;
    const walk = (suite, titles) => {
      const t =
        suite.title && !suite.title.endsWith(".ts")
          ? [...titles, suite.title]
          : titles;
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests ?? []) {
          const results = test.results ?? [];
          const last = results[results.length - 1] ?? {};
          const status =
            test.status === "skipped"
              ? "skipped"
              : last.status === "passed"
                ? "passed"
                : results.length
                  ? "failed"
                  : "skipped";
          out.push({
            runner: "playwright",
            file: toRepoPath(resolve(rootDir, spec.file ?? suite.file ?? "")),
            title: [...t, spec.title].join(" "),
            leaf: spec.title,
            status,
            message: (last.errors ?? (last.error ? [last.error] : []))
              .map((e) => e.message ?? "")
              .join("\n"),
            timedOut: last.status === "timedOut",
            project: test.projectName,
          });
        }
      }
      for (const s of suite.suites ?? []) walk(s, t);
    };
    for (const s of json.suites) walk(s, []);
  } else {
    throw new Error(`${path}: neither a Vitest nor a Playwright JSON report`);
  }
  return out;
}

/* ---------------- failure classification (round one, incl. expect.poll / expect.element) ---------------- */

// biome-ignore lint/suspicious/noControlCharactersInRegex: the pattern names control characters on purpose
const stripAnsi = (m) => `${m ?? ""}`.replace(/\u001b\[[0-9;]*m/g, "");

const CRASH_FIRST_LINE = [
  /^(?:\w+Error:\s*)?(?:TypeError|ReferenceError|SyntaxError|RangeError|EvalError|URIError)\b/,
  /unhandled (?:rejection|error)/i,
  /\b(?:beforeAll|beforeEach|afterAll|afterEach)\b/,
  /Hook timed out/i,
  /failed to (?:load|import|fetch dynamically imported module)/i,
];

// Vitest's `.rejects` on a resolved promise: "Error: promise resolved "<value>" instead of rejecting".
// Matched at the start of the message, before the crash patterns: the inspected value may contain any word.
const ASSERTION_AT_START = [
  /^\s*(?:\w*Error:\s*)?promise resolved [\s\S]*? instead of rejecting/,
];

const ASSERTION = [
  /AssertionError/,
  /\bexpect\(/, // expect(x).toBe…, expect(element).toBeDisabled(), Playwright expect(locator)…
  /expect\.poll\(\) function didn't resolve in time/, // expect.poll timeout = matcher timeout
  /Matcher did not succeed in time/, // expect.element (vitest/browser)
  /Cannot find element with locator/, // expect.element on a missing element
  /VitestBrowserElementError/,
  /^(?:\w*Error:\s*)?expected .+ (?:to|not to) /m, // chai-style message ("expected false to be true")
  /Received element is/,
  /^\s*(?:Expected|Received)(?: value| string| pattern)?:/m,
];

/** "assertion" | "crash" | "unknown" for a failure message (first line decides crashes). */
export function classifyFailure(message) {
  const text = stripAnsi(message);
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  if (ASSERTION_AT_START.some((re) => re.test(text))) return "assertion";
  if (CRASH_FIRST_LINE.some((re) => re.test(first))) return "crash";
  if (ASSERTION.some((re) => re.test(text))) return "assertion";
  return "unknown";
}

/* ---------------- docs/known-bugs/ (one file at a time) ---------------- */

const README_IDS = /README\s+([SDFA]\d+)/g;
const SEC_REF = /SEC-\d+/g;

/** Parse a "**Proven by:**" value (+ its sub-bullet lines) into { state, tests, reason, raw }. */
export function parseProvenBy(value, subLines = []) {
  const v = value.trim();
  const backticked = (s) =>
    [...s.matchAll(/`([^`]+)`/g)]
      .map((m) => m[1])
      .filter((x) => x.includes("›"));
  const toTest = (raw) => {
    const [file, ...rest] = raw.split("›");
    const title = rest.join("›").trim();
    return {
      file: toRepoPath(file.trim()),
      title,
      id: BUG_IN_TITLE.exec(title)?.[1] ?? null,
      raw,
    };
  };
  // A note in parentheses may precede the sub-bullet list: "**Proven by:** (note)" + "  - `file › title`".
  if (
    v === "" ||
    (/^\(.*\)$/.test(v) && subLines.some((l) => backticked(l).length))
  ) {
    const tests = subLines.flatMap(backticked).map(toTest);
    return tests.length
      ? { state: "proven", tests, raw: v }
      : { state: "missing", tests: [], raw: v };
  }
  if (/^no\b/i.test(v)) return { state: "none", tests: [], raw: v };
  const pend = /^pending\s*[–—-]\s*(.+)$/i.exec(v);
  // "pending – round three …" is the listed exception for cross-cutting sweep findings (bug policy):
  // a deliberate deferral, reported but not an error under --strict/--final.
  if (pend && /^round three\b/i.test(pend[1].trim()))
    return { state: "deferred", tests: [], reason: pend[1].trim(), raw: v };
  if (pend)
    return { state: "pending", tests: [], reason: pend[1].trim(), raw: v };
  const ex = /^exempt\s*[–—-]\s*(.+)$/i.exec(v);
  if (ex)
    return {
      state: "exempt",
      tests: [],
      reason: ex[1].trim(),
      raw: v,
      valid: /\(owner decision [^)]+\)/i.test(ex[1]),
    };
  if (v.startsWith("`")) {
    const tests = backticked(v).map(toTest);
    if (tests.length) return { state: "proven", tests, raw: v };
  }
  return { state: "invalid", tests: [], raw: v };
}

/**
 * Parse one file of docs/known-bugs/ (or any text in that format).
 * Returns { entries, summary } – entries: { id, heading, area, fixed, severity, also[], secRefs[],
 * hasClass, classes[], modules[], hasModule, patterns[], hasPattern, patternProblems[], proven, line }.
 */
export function parseKnownBugs(text) {
  const entries = [];
  let area = null;
  let current = null;
  let lastBullet = null;
  const lines = text.split(/\r?\n/);
  const summaryLines = [];
  let inSummary = false;
  let fenced = false;
  const finishProven = () => {
    if (current && current._provenValue !== undefined && !current.proven) {
      current.proven = parseProvenBy(current._provenValue, current._provenSub);
    }
  };
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced) return;
    const h2 = /^##\s+(?!#)(.*)$/.exec(line);
    if (h2) {
      finishProven();
      area = h2[1].trim();
      inSummary = area === "Summary";
      current = null;
      return;
    }
    if (inSummary) summaryLines.push(line);
    const h3 = /^###\s+(\S+)\s*(.*)$/.exec(line);
    if (h3) {
      finishProven();
      current = null;
      if (!ID_RE.test(h3[1])) return;
      current = {
        id: h3[1],
        heading: `${h3[1]} ${h3[2]}`.trim(),
        area,
        fixed: /^fixed\b/i.test(area ?? ""),
        severity: null,
        also: [],
        secRefs: [],
        hasClass: false,
        classes: [],
        hasModule: false,
        where: [],
        securityDefines: null,
        modules: [],
        hasPattern: false,
        patterns: [],
        patternProblems: [],
        proven: null,
        line: i + 1,
      };
      entries.push(current);
      lastBullet = null;
      return;
    }
    if (!current) return;
    const bullet = /^-\s+\*\*([^*:]+):\*\*\s*(.*)$/.exec(line);
    if (bullet) {
      finishProven();
      const [, name, value] = bullet;
      lastBullet = name.trim().toLowerCase();
      if (lastBullet === "proven by") {
        current._provenValue = value;
        current._provenSub = [];
      } else if (lastBullet === "also") {
        current.also.push(...[...value.matchAll(README_IDS)].map((m) => m[1]));
      } else if (lastBullet === "security") {
        current.secRefs.push(...(value.match(SEC_REF) ?? []));
        // new format (plan §3.1): "SEC-n – <rating> – <what an attacker can do>" defines SEC-n
        const def = /^(SEC-\d+)\s*[–—-]\s*(critical|high|medium|low)\b/i.exec(
          value.trim()
        );
        if (def)
          current.securityDefines = {
            id: def[1],
            rating: def[2].toLowerCase(),
          };
      } else if (lastBullet === "where") {
        // "file:line[, :line]" (round one) or "file › function" (from the bug-list step on); several separated by ";"
        for (const part of value.split(/;\s*/)) {
          const m = /`([^`]+?)`(?:\s*›\s*`?([^`;,]+?)`?)?(?=[\s,;(]|$)/.exec(
            part.trim()
          );
          if (!m) continue;
          const [file, line] = m[1].split(":");
          current.where.push({
            file,
            line: line ?? null,
            symbol: m[2]?.trim() ?? null,
            raw: part.trim(),
          });
        }
      } else if (lastBullet === "severity") {
        current.severity =
          /^(critical|high|medium|low)\b/i
            .exec(value.trim())?.[1]
            .toLowerCase() ?? null;
      } else if (lastBullet === "class") {
        current.hasClass = true;
        current.classes = value
          .split(/[,;]/)
          .map((s) => s.replace(/[`*]/g, "").trim())
          .filter(Boolean);
      } else if (lastBullet === "module") {
        current.hasModule = true;
        current.modules = value
          .split(/[,;]/)
          .map((s) => s.replace(/[`*]/g, "").trim())
          .filter(Boolean);
      } else if (lastBullet === "pattern") {
        current.hasPattern = true;
        const { slugs, problems } = parsePatternBullet(value);
        for (const slug of slugs)
          if (!current.patterns.includes(slug)) current.patterns.push(slug);
        current.patternProblems.push(...problems);
      }
      return;
    }
    if (
      /^\s{2,}-\s+/.test(line) &&
      lastBullet === "proven by" &&
      current._provenSub
    )
      current._provenSub.push(line);
  });
  finishProven();
  for (const e of entries) {
    if (!e.proven) e.proven = { state: "missing", tests: [], raw: "" };
    delete e._provenValue;
    delete e._provenSub;
  }
  return { entries, summaryLines };
}

/* ---------------- patterns (**Pattern:** bullets and the README catalogue) ---------------- */

const SLUG_SRC = "[a-z0-9]+(?:-[a-z0-9]+)*";
export const PATTERN_SLUG_RE = new RegExp(`^${SLUG_SRC}$`);
const BACKTICKED_SLUG = new RegExp(`^\`(${SLUG_SRC})\`$`);

/** Parse a "**Pattern:**" value ("`slug-a`, `slug-b`") into { slugs[], problems[] }. */
export function parsePatternBullet(value) {
  const v = value.trim();
  if (!v) return { slugs: [], problems: ["empty **Pattern:** bullet"] };
  const slugs = [];
  const problems = [];
  for (const part of v.split(",").map((s) => s.trim())) {
    const m = BACKTICKED_SLUG.exec(part);
    if (m) slugs.push(m[1]);
    else
      problems.push(
        `malformed **Pattern:** slug "${part}" (expected backticked kebab-case slugs, comma-separated)`
      );
  }
  return { slugs, problems };
}

// split a markdown table row on unescaped "|" (GFM escapes a literal pipe as "\|")
const tableCells = (row) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

function scanPatternCatalogue(text) {
  const rows = [];
  const problems = [];
  let inSection = false;
  let fenced = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced) return;
    if (/^##\s+(?!#)/.test(line)) {
      inSection = /^##\s+Patterns\s*$/.test(line);
      return;
    }
    if (!inSection || !line.trim().startsWith("|")) return;
    const cells = tableCells(line);
    if (cells.every((c) => /^:?-+:?$/.test(c))) return; // separator row
    if (cells[0] === "Pattern") return; // header row
    if (cells.length !== 4) {
      problems.push(
        `pattern catalogue: malformed row (expected 4 cells, got ${cells.length}): ${line.trim().slice(0, 100)}`
      );
      return;
    }
    const m = BACKTICKED_SLUG.exec(cells[0]);
    if (!m) {
      problems.push(
        `pattern catalogue: malformed slug "${cells[0]}" (expected a backticked kebab-case slug): ${line.trim().slice(0, 100)}`
      );
      return;
    }
    rows.push({
      slug: m[1],
      what: cells[1],
      code: cells[2],
      fix: cells[3],
      line: i + 1,
    });
  });
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.slug))
      problems.push(`pattern catalogue: duplicate slug \`${r.slug}\``);
    seen.add(r.slug);
  }
  return { rows, problems };
}

/**
 * The pattern catalogue: the table in the "## Patterns" section of the joined bug-list text
 * (loadKnownBugs().text). Returns [{ slug, what, code, fix, line }] (line in the given text);
 * malformed rows are left out (see patternCatalogueProblems).
 */
export function parsePatternCatalogue(text) {
  return scanPatternCatalogue(text).rows;
}

/** Malformed rows and duplicate slugs in the pattern catalogue (error messages). */
export function patternCatalogueProblems(text) {
  return scanPatternCatalogue(text).problems;
}

/* ---------------- docs/known-security-issues.md ---------------- */

/** Parse SEC entries: { id, heading, bugRefs: [{ id, via: "[BUG]"|"README" }], testBugIds[], testLine }. */
export function parseSecurity(text) {
  const out = [];
  let cur = null;
  let inTest = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h3 = /^###\s+(SEC-\d+)\b\s*(.*)$/.exec(line);
    if (h3) {
      cur = {
        id: h3[1],
        heading: `${h3[1]} ${h3[2]}`.trim(),
        bugRefs: [],
        testBugIds: [],
        testLine: null,
      };
      out.push(cur);
      inTest = false;
      continue;
    }
    if (/^##?\s/.test(line)) {
      cur = null;
      continue;
    }
    if (!cur) continue;
    const bullet = /^-\s+\*\*([^*:]+):\*\*\s*(.*)$/.exec(line);
    if (bullet) inTest = bullet[1].trim().toLowerCase() === "test";
    if (bullet && inTest) cur.testLine = bullet[2];
    for (const m of line.matchAll(
      new RegExp(String.raw`\[BUG\]\s+(${ID_SRC})(?![\w-])`, "g")
    )) {
      cur.bugRefs.push({ id: m[1], via: "[BUG]" });
      if (inTest) cur.testBugIds.push(m[1]);
    }
    // "README S20, A4, D9." – only the ID list directly after the word README
    for (const m of line.matchAll(
      /README\s+((?:[SDFA]\d+)(?:\s*,\s*[SDFA]\d+)*)/g
    )) {
      for (const id of m[1].split(/\s*,\s*/))
        cur.bugRefs.push({ id, via: "README" });
    }
  }
  return out;
}

/* ---------------- --summary (counts on demand, plan §3.7) ---------------- */

const PROOF_STATES = {
  proven: "proven",
  none: "no test yet",
  missing: "no test yet",
  pending: "pending",
  deferred: "deferred to round three",
  exempt: "exempt",
  invalid: "unparseable",
};

/** Counts by severity, area, class, module, pattern, security and proof state for the given entries. */
export function summarize(entries) {
  const count = (keyFn) => {
    const m = new Map();
    for (const e of entries)
      for (const k of [].concat(keyFn(e))) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m.entries()].sort(
      (x, y) => y[1] - x[1] || String(x[0]).localeCompare(String(y[0]))
    );
  };
  return {
    total: entries.length,
    severity: count((e) => e.severity ?? "(none)"),
    area: count((e) => e.area ?? "(none)"),
    class: count((e) => (e.classes.length ? e.classes : ["(no Class bullet)"])),
    module: count((e) =>
      e.modules.length ? e.modules : ["(no Module bullet)"]
    ),
    pattern: count((e) => (e.patterns?.length ? e.patterns : ["(no pattern)"])),
    security: count((e) => (e.secRefs.length ? "security" : "not security")),
    proof: count((e) => PROOF_STATES[e.proven.state] ?? e.proven.state),
  };
}

export function renderSummary(sum) {
  const lines = [`Open bug entries: ${sum.total}`];
  for (const k of [
    "severity",
    "proof",
    "security",
    "area",
    "class",
    "module",
    "pattern",
  ]) {
    lines.push(`- By ${k}: ${sum[k].map(([n, c]) => `${n} ${c}`).join(", ")}`);
  }
  return lines.join("\n");
}

/*
 * --final: "generated docs/known-security-issues.md is up to date" (plan §3.7). Regenerates the
 * view in memory with scripts/test/security-view.mjs and compares it with the file on disk.
 */
function checkGeneratedSecurityList(bugsText, secPath) {
  const msgs = securityProblems(bugsText).map((p) => `security view: ${p}`);
  const onDisk = existsSync(secPath) ? readFileSync(secPath, "utf8") : null;
  if (onDisk !== generateSecurityList(bugsText)) {
    msgs.push(
      `${toRepoPath(secPath)} is out of date or edited by hand – regenerate it with node scripts/test/security-view.mjs`
    );
  }
  return msgs;
}

/* ---------------- main check ---------------- */

export function parseArgs(argv) {
  const o = {
    reports: [],
    scopes: [],
    modules: [],
    patterns: [],
    only: null,
    out: null,
    runId: null,
    level: "default",
    bugs: null,
    sec: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const v = () => {
      const x = argv[(i += 1)];
      if (x === undefined) throw new Error(`${a} needs a value`);
      return x;
    };
    if (a === "--report") o.reports.push(v());
    else if (a === "--scope") o.scopes.push(v());
    else if (a === "--wp") o.scopes.push(wpScope(v()));
    else if (a === "--module") o.modules.push(v());
    else if (a === "--pattern") o.patterns.push(v());
    else if (a === "--only")
      o.only = v()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    else if (a === "--out") o.out = v();
    else if (a === "--run-id") o.runId = v();
    else if (a === "--bugs") o.bugs = v();
    else if (a === "--sec") o.sec = v();
    else if (a === "--strict")
      o.level = o.level === "final" ? "final" : "strict";
    else if (a === "--final") o.level = "final";
    else if (a === "--summary") o.summary = true;
    else throw new Error(`unknown argument ${a}`);
  }
  for (const s of o.scopes)
    if (!SCOPES[s])
      throw new Error(
        `unknown scope ${s} (known: ${Object.keys(SCOPES).join(", ")})`
      );
  return o;
}

export function checkBugs(opts) {
  const errors = [];
  const warnings = [];
  const notes = [];
  const strict = opts.level === "strict" || opts.level === "final";
  const final = opts.level === "final";
  const runId = (opts.runId ?? process.env.CM_TEST_RUN_ID ?? "local").replace(
    /[^\w.-]/g,
    "_"
  );
  const resultsDir = resolve(REPO_ROOT, "test-results", runId);

  /* reports */
  let reportFiles = (opts.reports ?? []).map((r) => resolve(r));
  if (!reportFiles.length && !opts.noReports && existsSync(resultsDir)) {
    reportFiles = readdirSync(resultsDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => resolve(resultsDir, f));
  }
  if (!reportFiles.length)
    warnings.push(
      `no JSON reports given or found in ${toRepoPath(resultsDir)} – tests cannot be verified`
    );
  const tests = [];
  for (const f of reportFiles) {
    try {
      tests.push(...readReport(f));
    } catch (e) {
      errors.push(`cannot read report ${toRepoPath(f)}: ${e.message}`);
    }
  }
  const runners = new Set(tests.map((t) => t.runner));
  const filesInRun = new Set(tests.map((t) => t.file));

  /* lists */
  const bugsPath = opts.bugs ? resolve(REPO_ROOT, opts.bugs) : KNOWN_BUGS;
  const secPath = opts.sec ? resolve(REPO_ROOT, opts.sec) : KNOWN_SEC;
  const bugList = loadKnownBugs(bugsPath);
  const bugsText = bugList.text;
  // parsed per file, so every entry knows its file and its line in that file
  const entries = bugList.files.flatMap((f) =>
    parseKnownBugs(f.text).entries.map((e) => ({
      ...e,
      file: f.name,
      fileRel: f.rel,
    }))
  );
  // placement rule (docs/known-bugs/README.md): one module → <module>.md, several → cross-cutting.md
  if (bugList.isFolder) errors.push(...placementProblems(entries));
  const secEntries = existsSync(secPath)
    ? parseSecurity(readFileSync(secPath, "utf8"))
    : [];
  if (!existsSync(secPath))
    warnings.push(`security list not found: ${toRepoPath(secPath)}`);

  const byId = new Map();
  for (const e of entries) {
    if (byId.has(e.id))
      errors.push(
        `duplicate entry heading ID ${e.id} (${byId.get(e.id).fileRel}:${byId.get(e.id).line} and ${e.fileRel}:${e.line})`
      );
    else byId.set(e.id, e);
  }
  const alias = new Map();
  for (const e of entries)
    for (const a of e.also)
      if (!byId.has(a) && !alias.has(a)) alias.set(a, e.id);
  const resolveId = (id) => (byId.has(id) ? id : (alias.get(id) ?? null));
  // an SEC id exists if known-security-issues.md has it (today) or an entry defines it in a
  // "**Security:** SEC-n – rating – text" bullet (format from the bug-list step on)
  const secIds = new Set([
    ...secEntries.map((s) => s.id),
    ...entries.map((e) => e.securityDefines?.id).filter(Boolean),
  ]);

  /* patterns: every slug an entry names is in the catalogue (README "## Patterns" table) */
  const catalogue = parsePatternCatalogue(bugsText);
  const catalogueSlugs = new Set(catalogue.map((p) => p.slug));
  errors.push(...patternCatalogueProblems(bugsText));
  for (const e of entries) {
    for (const p of e.patternProblems ?? []) errors.push(`${e.id}: ${p}`);
    for (const slug of e.patterns ?? []) {
      if (!catalogueSlugs.has(slug))
        errors.push(
          `${e.id}: **Pattern:** \`${slug}\` is not in the pattern catalogue (## Patterns in docs/known-bugs/README.md)`
        );
    }
  }
  const usedSlugs = new Set(
    entries.filter((e) => !e.fixed).flatMap((e) => e.patterns ?? [])
  );
  for (const p of catalogue)
    if (!usedSlugs.has(p.slug))
      warnings.push(`pattern catalogue: \`${p.slug}\` is used by no entry`);

  /* filters */
  const matchers = (opts.scopes ?? []).map((s) => scopeMatcher(SCOPES[s]));
  const anyModules = entries.some((e) => e.hasModule);
  if (opts.modules?.length && !anyModules)
    warnings.push(
      "--module: no entries carry **Module:** bullets yet (added by the bug-list step) – nothing is in scope"
    );
  const patternFilter = opts.patterns ?? [];
  for (const slug of patternFilter)
    if (!catalogueSlugs.has(slug))
      warnings.push(
        `--pattern: \`${slug}\` is not in the pattern catalogue – no entry can match it`
      );
  const filtered = Boolean(
    matchers.length || opts.modules?.length || patternFilter.length || opts.only
  );
  const inScope = (id, mods = [], pats = []) =>
    (!matchers.length || matchers.some((m) => m(id, mods))) &&
    (!opts.modules?.length || mods.some((m) => opts.modules.includes(m))) &&
    (!patternFilter.length || pats.some((p) => patternFilter.includes(p))) &&
    (!opts.only || opts.only.includes(id));
  const scoped = entries.filter((e) => inScope(e.id, e.modules, e.patterns));
  const scopedIds = new Set(scoped.map((e) => e.id));
  const testInScope = (id) => {
    const e = byId.get(id);
    return e ? scopedIds.has(id) : inScope(id, []);
  };

  /* [BUG] tests */
  const bugTests = tests
    .map((t) => ({ ...t, id: BUG_IN_TITLE.exec(t.title)?.[1] ?? null }))
    .filter((t) => t.id && testInScope(t.id));
  const findTests = (b) =>
    tests.filter(
      (t) =>
        t.file === b.file &&
        (t.leaf === b.title ||
          t.title === b.title ||
          t.title.endsWith(` ${b.title}`))
    );
  const verdictOf = (t) => {
    if (t.status === "skipped") return "skipped";
    if (t.status === "passed") return "PASSES";
    if (t.timedOut) return "timeout";
    const k = classifyFailure(t.message);
    return k === "assertion"
      ? "fails as expected"
      : k === "crash"
        ? "fails by crash"
        : "fails (unrecognised error)";
  };

  const rows = [];
  const named = new Set(); // tests named by some Proven by
  const provenOk = new Map(); // entry id -> true when every named test fails by assertion
  let provenTestCount = runners.size ? 0 : null;
  const unproven = { none: [], pending: [], missing: [] };
  const deferred = []; // "pending – round three" (sweep findings), never an error
  // pending entries additionally get one warning each (plan §3.2)

  for (const e of scoped) {
    const p = e.proven;
    if (p.state === "invalid")
      errors.push(
        `${e.id}: cannot parse **Proven by:** "${p.raw.slice(0, 80)}" (expected tests, "no test yet", "pending – …" or "exempt – … (owner decision …)")`
      );
    if (p.state === "exempt" && !p.valid)
      errors.push(
        `${e.id}: exemption without "(owner decision <ref>)": ${p.raw}`
      );
    if (e.fixed) continue;
    if (p.state === "none" || p.state === "missing")
      unproven[p.state].push(e.id);
    if (p.state === "deferred") deferred.push(e.id);
    if (p.state === "pending") {
      unproven.pending.push(e.id);
      warnings.push(`${e.id}: pending – ${p.reason}`);
    }
    if (p.state !== "proven") continue;
    let ok = true;
    for (const b of p.tests) {
      if (b.id !== e.id) {
        errors.push(
          `${e.id}: Proven-by test title does not contain "[BUG] ${e.id}": ${b.raw}`
        );
        ok = false;
        continue;
      }
      const runner = b.file.startsWith("e2e/") ? "playwright" : "vitest";
      if (!runners.has(runner)) {
        warnings.push(`${e.id}: cannot verify (no ${runner} report): ${b.raw}`);
        ok = false;
        continue;
      }
      const hits = findTests(b);
      if (!hits.length && !filesInRun.has(b.file)) {
        // partial run (e.g. a WP ran only its own directories): the file did not run at all
        warnings.push(
          `${e.id}: cannot verify (test file not in the run): ${b.raw}`
        );
        ok = false;
        continue;
      }
      if (!hits.length) {
        errors.push(`${e.id}: Proven-by test not found in the run: ${b.raw}`);
        ok = false;
        continue;
      }
      for (const t of hits) {
        named.add(`${t.file}\u0000${t.title}`);
        if (provenTestCount !== null) provenTestCount += 1;
        const v = verdictOf(t);
        rows.push({
          id: e.id,
          test: `${t.file} › ${t.title}`,
          result: t.status,
          verdict: v,
        });
        if (v === "fails as expected") continue;
        ok = false;
        if (v === "PASSES")
          errors.push(
            `[BUG] test passes – bug fixed or test wrong: ${t.file} › ${t.title}`
          );
        else if (v === "skipped")
          errors.push(
            `${e.id}: Proven-by test did not run (skipped/todo): ${t.file} › ${t.title}`
          );
        else {
          const first =
            stripAnsi(t.message)
              .split("\n")
              .find((l) => l.trim()) ?? "";
          errors.push(
            `${e.id}: Proven-by test must fail by assertion, fails by ${v.replace("fails by ", "").replace("fails ", "")}: ${t.file} › ${t.title} — ${first.slice(0, 160)}`
          );
        }
      }
    }
    provenOk.set(e.id, ok);
  }

  for (const t of bugTests) {
    const e = byId.get(t.id);
    const where = `${t.file} › ${t.title}`;
    if (!e) {
      errors.push(
        `[BUG] test has no entry in docs/known-bugs/: ${t.id} (${where})`
      );
      rows.push({
        id: t.id,
        test: where,
        result: t.status,
        verdict: "no entry",
      });
    } else if (e.fixed) {
      errors.push(
        `${t.id} is in "Fixed" – remove "[BUG] ${t.id}" from the test title: ${where}`
      );
    } else if (!named.has(`${t.file}\u0000${t.title}`)) {
      const v = verdictOf(t);
      if (v === "PASSES")
        errors.push(`[BUG] test passes – bug fixed or test wrong: ${where}`);
      warnings.push(
        `${t.id}: [BUG] test not named in the entry's Proven by: ${where}`
      );
      rows.push({
        id: t.id,
        test: where,
        result: t.status,
        verdict: `${v} (not in Proven by)`,
      });
    }
  }

  /* SEC cross-check */
  const allSec = [...secIds].sort(
    (x, y) => Number(x.slice(4)) - Number(y.slice(4))
  );
  const secScoped = allSec.filter(
    (id) =>
      !filtered || inScope(id, []) || scoped.some((e) => e.secRefs.includes(id))
  );
  for (const s of secEntries) {
    for (const r of s.bugRefs) {
      if (!resolveId(r.id))
        errors.push(
          `${s.id} references ${r.via === "README" ? "README " : "[BUG] "}${r.id}, which has no entry (heading or **Also:** alias) in docs/known-bugs/`
        );
    }
  }
  for (const e of entries)
    for (const ref of e.secRefs)
      if (!secIds.has(ref))
        errors.push(
          `${e.id} references ${ref}, which is neither in known-security-issues.md nor defined by a **Security:** bullet`
        );
  // an SEC issue is tested when an entry whose FIRST SEC reference is that issue ("see SEC-n" /
  // "SEC-n – rating – …") is proven by failing [BUG] tests; "(and SEC-m)" mentions do not count
  const secUnproven = [];
  for (const id of secScoped) {
    const owners = entries.filter((e) => !e.fixed && e.secRefs[0] === id);
    const ok = owners.some(
      (e) => e.proven.state === "proven" && provenOk.get(e.id) === true
    );
    const exempt =
      owners.length > 0 &&
      owners.every(
        (e) => e.proven.state === "exempt" || e.proven.state === "deferred"
      );
    if (!ok && !exempt) secUnproven.push(id);
  }

  /* levels */
  const notProven = [
    ...unproven.none,
    ...unproven.missing,
    ...unproven.pending,
  ];
  if (deferred.length)
    notes.push(
      `${deferred.length} entries deferred to round three (sweep findings, not an error): ${deferred.join(", ")}`
    );
  // grouped: one line per kind, so --strict/--final output stays compact
  const group = (ids, msg) =>
    ids.length ? [`${ids.length} ${msg}: ${ids.join(", ")}`] : [];
  if (strict) {
    errors.push(
      ...group(
        unproven.none,
        "entries without a [BUG] test (no test yet) (--strict)"
      )
    );
    errors.push(
      ...group(
        unproven.missing,
        "entries without a **Proven by:** bullet (--strict)"
      )
    );
    errors.push(...group(unproven.pending, "entries still pending (--strict)"));
    if (runners.size)
      errors.push(
        ...group(
          secUnproven,
          "SEC issues without an entry proven by failing [BUG] tests (--strict)"
        )
      );
    else if (secUnproven.length)
      warnings.push(
        `SEC entries not checked without reports: ${secUnproven.join(", ")}`
      );
  } else if (notProven.length) {
    notes.push(
      `${notProven.length} entries not proven yet (warning; errors with --strict): ${notProven.join(", ")}`
    );
    if (secUnproven.length)
      notes.push(
        `${secUnproven.length} SEC entries without a failing [BUG] test (errors with --strict): ${secUnproven.join(", ")}`
      );
  }
  if (final) {
    const live = scoped.filter((e) => !e.fixed);
    errors.push(
      ...group(
        live.filter((e) => !e.hasClass).map((e) => e.id),
        "entries without a **Class:** bullet (--final)"
      )
    );
    errors.push(
      ...group(
        live.filter((e) => !e.hasModule).map((e) => e.id),
        "entries without a **Module:** bullet (--final)"
      )
    );
    for (const m of checkGeneratedSecurityList(bugsText, secPath))
      errors.push(`${m} (--final)`);
  }
  warnings.push(...notes);

  const provenIds = scoped
    .filter((e) => !e.fixed && e.proven.state === "proven")
    .map((e) => e.id);
  return {
    errors,
    warnings,
    rows,
    reportFiles,
    resultsDir,
    summary: summarize(scoped.filter((e) => !e.fixed)),
    scopedEntries: scoped,
    bugTests,
    provenIds,
    secUnproven,
    level: opts.level,
    entries,
    secEntries,
  };
}

function renderReport(r, opts) {
  const scope = [
    ...(opts.scopes ?? []).map((s) => `scope ${s}`),
    ...(opts.modules ?? []).map((m) => `module ${m}`),
    ...(opts.patterns ?? []).map((p) => `pattern ${p}`),
    ...(opts.only ? [`IDs ${opts.only.join(", ")}`] : []),
  ];
  const lines = [
    `# [BUG] report`,
    ``,
    `Level: ${r.level}. Scope: ${scope.join("; ") || "all entries"}. Reports: ${r.reportFiles.map(toRepoPath).join(", ") || "none"}.`,
    ``,
    `Entries in scope: ${r.scopedEntries.length}, proven: ${r.provenIds.length}. [BUG] tests in scope: ${r.bugTests.length}.`,
    ``,
    renderSummary(r.summary),
    ``,
    ...r.rows.map((x) => `- ${x.id} – ${x.verdict} (${x.result}): ${x.test}`),
    ``,
    `## Errors (${r.errors.length})`,
    ...r.errors.map((e) => `- ${e}`),
    ``,
    `## Warnings (${r.warnings.length})`,
    ...r.warnings.map((w) => `- ${w}`),
    ``,
  ];
  return lines.join("\n");
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`check-bugs: ${e.message}`);
    process.exit(2);
  }
  const r = checkBugs(opts);
  if (opts.summary) console.log(renderSummary(r.summary));
  const suffix = [
    ...opts.scopes,
    ...opts.modules.map((m) => `module-${m}`),
    ...opts.patterns.map((p) => `pattern-${p}`),
  ].join("+");
  const out = opts.out
    ? resolve(opts.out)
    : resolve(
        r.resultsDir,
        suffix ? `bug-report-${suffix}.md` : "bug-report.md"
      );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, renderReport(r, opts));
  for (const w of r.warnings) console.warn(`check-bugs: warning: ${w}`);
  const shown = r.errors.slice(0, 40);
  for (const e of shown) console.error(`check-bugs: ERROR: ${e}`);
  if (r.errors.length > shown.length)
    console.error(
      `check-bugs: … ${r.errors.length - shown.length} more errors in the report`
    );
  console.log(
    `check-bugs (${r.level}): ${r.bugTests.length} [BUG] tests, ${r.scopedEntries.length} entries in scope, ${r.provenIds.length} proven, ${r.errors.length} errors, ${r.warnings.length} warnings – report: ${toRepoPath(out)}`
  );
  process.exit(r.errors.length ? 1 : 0);
}
