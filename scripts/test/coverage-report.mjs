#!/usr/bin/env node
/**
 * coverage-report – a markdown table from the `coverage-summary.json` of a coverage run
 * (`npm run test:coverage`, reports in `test-results/<run id>/coverage/`).
 *
 *   node scripts/test/coverage-report.mjs <run id> [--area <comma-separated globs>] [--lowest <n>]
 *
 *   --area    only the files whose repo-relative path matches one of the globs (`*` inside one folder,
 *             `**` across folders, `{a,b}` alternatives), e.g. "apps/backend/src/modules/Users/**,packages/api/src/dao/user.ts"
 *   --lowest  only the n files with the lowest line coverage (of the area, if given), lowest first
 *
 * Prints the table (file, lines %, branches %, functions %; the uncovered counts are in the sums below it),
 * then the total of the shown files and the total of the whole include set (the `total` entry of the
 * summary). Files without any line (barrels, type files) show "–". Exit 1 if the summary is missing.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Glob (`*`, `**`, `{a,b}`) → RegExp over repo-relative paths with `/` separators. */
export function globToRegExp(glob) {
  let re = "";
  let depth = 0;
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i += 1;
        if (glob[i + 1] === "/") {
          i += 1;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "{") {
      depth += 1;
      re += "(?:";
    } else if (c === "}" && depth > 0) {
      depth -= 1;
      re += ")";
    } else if (c === "," && depth > 0) re += "|";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export const parseAreaGlobs = (area) =>
  area
    .split(/,(?![^{]*\})/) // commas inside {a,b} stay
    .map((g) => g.trim())
    .filter(Boolean);

const byName = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0); // code points: the same order on every machine
const pct = (m) => (m && m.total > 0 ? `${m.pct.toFixed(1)}` : "–");
const sum = (files, key) =>
  files.reduce(
    (acc, f) => ({
      total: acc.total + (f[key]?.total ?? 0),
      covered: acc.covered + (f[key]?.covered ?? 0),
    }),
    { total: 0, covered: 0 }
  );
const ratio = (m) =>
  m.total > 0 ? { ...m, pct: (m.covered / m.total) * 100 } : { ...m, pct: 0 };

/**
 * @param summary the parsed coverage-summary.json (`total` + one entry per absolute file path)
 * @param opts { area?: string[] (globs), lowest?: number, root?: string }
 * @returns { markdown, rows, shown, whole }
 */
export function renderCoverage(summary, opts = {}) {
  const root = opts.root ?? REPO_ROOT;
  const matchers = (opts.area ?? []).map(globToRegExp);
  let rows = Object.entries(summary)
    .filter(([name]) => name !== "total")
    .map(([name, m]) => ({
      file: relative(root, name).split("\\").join("/"),
      ...m,
    }))
    .sort(byName);
  if (matchers.length)
    rows = rows.filter((r) => matchers.some((re) => re.test(r.file)));
  if (opts.lowest) {
    const key = (r) => (r.lines.total > 0 ? r.lines.pct : 101); // files without lines last
    rows = [...rows]
      .sort((a, b) => key(a) - key(b) || byName(a, b))
      .slice(0, opts.lowest);
  }
  const lines = [
    "| File | Lines % | Branches % | Functions % |",
    "|---|---|---|---|",
  ];
  for (const r of rows)
    lines.push(
      `| \`${r.file}\` | ${pct(r.lines)} | ${pct(r.branches)} | ${pct(r.functions)} |`
    );
  if (!rows.length) lines.push("| (no file matches) | – | – | – |");
  const shown = {
    lines: ratio(sum(rows, "lines")),
    branches: ratio(sum(rows, "branches")),
    functions: ratio(sum(rows, "functions")),
  };
  const whole = summary.total ?? {};
  const fmt = (label, t) =>
    `${label}: lines ${pct(t.lines)} % (${t.lines?.covered ?? 0}/${t.lines?.total ?? 0}), branches ${pct(t.branches)} % (${t.branches?.covered ?? 0}/${t.branches?.total ?? 0}), functions ${pct(t.functions)} % (${t.functions?.covered ?? 0}/${t.functions?.total ?? 0})`;
  const out = [...lines, ""];
  if (matchers.length || opts.lowest)
    out.push(fmt(`Shown files (${rows.length})`, shown), "");
  out.push(fmt("Whole include", whole));
  return { markdown: out.join("\n"), rows, shown, whole };
}

function main(argv) {
  const runId = argv.find(
    (a, i) =>
      !a.startsWith("--") && !["--area", "--lowest"].includes(argv[i - 1])
  );
  if (!runId || runId === "." || runId === ".." || /[\\/]/.test(runId)) {
    console.error(
      "usage: coverage-report.mjs <run id> [--area <comma-separated globs>] [--lowest <n>]"
    );
    return 2;
  }
  const opt = (name) => {
    const i = argv.indexOf(name);
    return i > -1 ? argv[i + 1] : undefined;
  };
  const file = resolve(
    REPO_ROOT,
    "test-results",
    runId,
    "coverage",
    "coverage-summary.json"
  );
  if (!existsSync(file)) {
    console.error(
      `coverage-report: ${relative(REPO_ROOT, file)} not found (run \`CM_TEST_RUN_ID=${runId} npm run test:coverage\` first)`
    );
    return 1;
  }
  const area = opt("--area");
  const lowest = opt("--lowest");
  const { markdown } = renderCoverage(JSON.parse(readFileSync(file, "utf8")), {
    area: area ? parseAreaGlobs(area) : undefined,
    lowest: lowest ? Number(lowest) : undefined,
  });
  console.log(markdown);
  return 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exit(main(process.argv.slice(2)));
