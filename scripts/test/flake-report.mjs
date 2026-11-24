#!/usr/bin/env node
/**
 * flake-report – summarises test-results/flake-history.jsonl (written by `npm run test:all`,
 * one record per full run; see scripts/test/run-suite.mjs).
 *
 *   node scripts/test/flake-report.mjs [--file <history.jsonl>] [--json]
 *
 * Prints: full runs total / clean (result OK and no unexpected result) / with start-up retries;
 * partial runs (`--skip-e2e`, record `e2e: false`) are counted separately and not in the totals;
 * per unexpected test (file › title): how often, in which full runs (date, run id, HEAD) and its
 * kinds and last error line; per start-up retry label: how often and when. Read-only.
 * The human list of known flakes is docs/testing/flaky-tests.md.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_HISTORY = resolve(
  REPO_ROOT,
  "test-results",
  "flake-history.jsonl"
);

/** Parse JSONL text into records; unreadable lines are returned separately. */
export function parseHistory(text) {
  const records = [];
  const bad = [];
  for (const [i, line] of `${text ?? ""}`.split("\n").entries()) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      bad.push(i + 1);
    }
  }
  return { records, bad };
}

const runLabel = (r) =>
  `${r.date ?? "?"} ${r.runId ?? "?"}${r.head ? ` @${r.head}${r.dirty ? "+" : ""}` : ""}`;

/** Aggregate full-run records into { runs, partial, clean, withRetries, tests: [...], retries: [...] }. */
export function summariseHistory(allRecords) {
  const records = allRecords.filter((r) => r.e2e !== false);
  const partial = allRecords.length - records.length;
  const tests = new Map();
  const retries = new Map();
  let clean = 0;
  let withRetries = 0;
  for (const r of records) {
    const unexpected = r.unexpected ?? [];
    if (!unexpected.length && r.result === "OK") clean++;
    if ((r.startupRetries ?? []).length) withRetries++;
    for (const u of unexpected) {
      const key =
        u.file || u.title ? `${u.file} › ${u.title}` : `(run) ${u.kind}`;
      const t = tests.get(key) ?? {
        key,
        count: 0,
        kinds: new Set(),
        runs: [],
        lastError: "",
      };
      t.count++;
      t.kinds.add(u.kind);
      t.runs.push(runLabel(r));
      t.lastError = u.error || t.lastError;
      tests.set(key, t);
    }
    for (const s of r.startupRetries ?? []) {
      const e = retries.get(s.label) ?? {
        label: s.label,
        count: 0,
        runs: [],
        lastError: "",
      };
      e.count++;
      e.runs.push(runLabel(r));
      e.lastError = s.error || e.lastError;
      retries.set(s.label, e);
    }
  }
  const byCount = (a, b) =>
    b.count - a.count || a.key?.localeCompare?.(b.key) || 0;
  return {
    runs: records.length,
    partial,
    clean,
    withRetries,
    tests: [...tests.values()]
      .map((t) => ({ ...t, kinds: [...t.kinds].sort() }))
      .sort(byCount),
    retries: [...retries.values()].sort((a, b) => b.count - a.count),
  };
}

export function renderReport(sum) {
  const out = [];
  out.push(
    `flake history: ${sum.runs} full run(s), ${sum.clean} clean, ${sum.runs - sum.clean} not clean, ${sum.withRetries} with start-up retries` +
      (sum.partial
        ? ` (${sum.partial} partial run(s) without e2e not counted)`
        : "")
  );
  if (sum.tests.length) {
    out.push("", "Unexpected results (count / runs):");
    for (const t of sum.tests) {
      out.push(`  ${t.count}/${sum.runs}  ${t.key}  [${t.kinds.join(", ")}]`);
      if (t.lastError) out.push(`        last error: ${t.lastError}`);
      out.push(`        runs: ${t.runs.join("; ")}`);
    }
  }
  if (sum.retries.length) {
    out.push("", "Start-up retries (count / runs):");
    for (const e of sum.retries) {
      out.push(`  ${e.count}/${sum.runs}  ${e.label}`);
      if (e.lastError) out.push(`        last error: ${e.lastError}`);
      out.push(`        runs: ${e.runs.join("; ")}`);
    }
  }
  return out.join("\n");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--file");
  const file = i > -1 ? resolve(argv[i + 1]) : DEFAULT_HISTORY;
  if (!existsSync(file)) {
    console.log(
      `flake history: no file at ${file} (written by npm run test:all)`
    );
    process.exit(0);
  }
  const { records, bad } = parseHistory(readFileSync(file, "utf8"));
  const sum = summariseHistory(records);
  if (argv.includes("--json"))
    console.log(JSON.stringify({ ...sum, unreadableLines: bad }, null, 2));
  else {
    console.log(renderReport(sum));
    if (bad.length) console.log(`\n! unreadable lines: ${bad.join(", ")}`);
  }
}
