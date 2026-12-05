/**
 * The ledger of a run: which [BUG] tests fail, test by test, and how (by assertion, crash or timeout),
 * plus the [BUG] tests that pass. Comparing two ledgers catches what the counts hide: a [BUG] test
 * turning green while another starts failing, or one failing for the wrong reason.
 * Reads the reports the run already wrote; writes ledger.json (to compare) and ledger.md (to read).
 * Usage: node scripts/test/make-ledger.mjs test-results/<run id> work/<round>/ledger-<step> [title]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { BUG_IN_TITLE, classifyFailure, readReport } from "./check-bugs.mjs";
const [dir, out, title = "Ledger of failing [BUG] tests"] =
  process.argv.slice(2);
if (!dir || !out) {
  console.error(
    "usage: node scripts/test/make-ledger.mjs <report dir> <output dir> [title]"
  );
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const tests = ["vitest.json", "playwright.json"].flatMap((f) =>
  readReport(`${dir}/${f}`)
);
const project = (t) =>
  t.runner === "playwright"
    ? "e2e"
    : /\.browser\.test\.tsx$/.test(t.file)
      ? "browser"
      : /^packages\/api\/test\/integration\//.test(t.file)
        ? "integration"
        : "unit";
const counts = {},
  entries = [],
  notAssertion = [],
  passingBug = [];
for (const t of tests) {
  const pr = project(t);
  counts[pr] ??= { passed: 0, bugFailed: 0, other: 0, skipped: 0 };
  const c = counts[pr];
  const id = BUG_IN_TITLE.exec(t.title)?.[1] ?? null;
  if (t.status === "skipped") c.skipped++;
  else if (t.status === "passed") {
    c.passed++;
    if (id) passingBug.push({ id, project: pr, file: t.file, title: t.title });
  } else if (id) {
    c.bugFailed++;
    const how = t.timedOut ? "timeout" : classifyFailure(t.message);
    const e = { id, project: pr, file: t.file, title: t.title };
    (how === "assertion" ? entries : notAssertion).push(
      how === "assertion" ? e : { ...e, how }
    );
  } else c.other++;
}
const key = (e) => `${e.id} | ${e.project} | ${e.file} › ${e.title}`;
entries.sort((a, b) => key(a).localeCompare(key(b)));
const ids = new Set(entries.map((e) => e.id));
writeFileSync(
  `${out}/ledger.json`,
  `${JSON.stringify(
    {
      run: dir,
      counts,
      bugFailedByAssertion: entries,
      bugFailedOther: notAssertion,
      bugPassing: passingBug,
    },
    null,
    1
  )}\n`
);
const md = [
  `# ${title}`,
  "",
  "## Counts per project",
  "",
  "| project | passed | [BUG] failed | other failed | skipped |",
  "|---|---|---|---|---|",
  ...Object.entries(counts)
    .sort()
    .map(
      ([p, c]) =>
        `| ${p} | ${c.passed} | ${c.bugFailed} | ${c.other} | ${c.skipped} |`
    ),
  "",
  `Ledger entries (BUG tests failing by assertion): ${entries.length}; distinct IDs: ${ids.size}`,
  `[BUG] tests failing not by assertion: ${notAssertion.length}; passing [BUG] tests: ${passingBug.length}`,
  "",
  ...notAssertion.map((e) => `- NOT ASSERTION (${e.how}): ${key(e)}`),
  ...passingBug.map((e) => `- PASSING: ${key(e)}`),
  "",
  "## Entries (<ID> | <project> | <file> › <full title>)",
  "",
  ...entries.map(key),
  "",
];
writeFileSync(`${out}/ledger.md`, md.join("\n"));
console.log(
  JSON.stringify(counts),
  entries.length,
  ids.size,
  notAssertion.length,
  passingBug.length
);
