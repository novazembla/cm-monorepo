#!/usr/bin/env node
/**
 * security-view – generates docs/known-security-issues.md from the `**Security:**` bullets
 * in docs/known-bugs/*.md (policy docs/testing/bug-policy.md §3.1, §3.7: one entry per bug;
 * the security list is a generated view and is never edited by hand).
 *
 * Usage:
 *   node scripts/test/security-view.mjs           write docs/known-security-issues.md
 *   node scripts/test/security-view.mjs --check   exit 1 if the file on disk is out of date
 *   [--bugs <known-bugs folder or one .md file>] [--out <known-security-issues.md>]
 *
 * Entry format read (docs/known-bugs/*.md):
 *   - **Security:** SEC-n – <critical|high|medium|low> – <what an attacker can do>   (main entry: defines SEC-n)
 *     - **Verified:** <state and measured results>     (optional sub-bullet)
 *     - **Fix:** <fix idea>                              (optional sub-bullet)
 *   - **Security:** see SEC-n (main entry <ID>): <text>  (other entries of the same issue)
 *   - **Security:** judged not a security issue: <reason>  (checked, listed under "Reviewed")
 * The issue's fix line is the **Fix:** sub-bullet, else the entry's **What it should do** (plus
 * an **Intended …:** bullet if the entry has one). Tests come from the entry's **Proven by**.
 *
 * check-bugs --final imports generateSecurityList() and compares it with the file on disk.
 * This module does not import check-bugs.mjs (no import cycle).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { BUG_ID_SRC, SEC_ID_SRC, compareSecIds } from "./bug-ids.mjs";
import { KNOWN_BUGS_DIR, loadKnownBugs } from "./known-bugs-files.mjs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const KNOWN_BUGS_PATH = KNOWN_BUGS_DIR;
export const KNOWN_SEC_PATH = resolve(
  REPO_ROOT,
  "docs/known-security-issues.md"
);

const ID_RE = new RegExp(`^${BUG_ID_SRC}$`);
const RATINGS = ["critical", "high", "medium", "low"];
const SEC_DEF = new RegExp(
  String.raw`^(${SEC_ID_SRC})\s*[–—-]\s*(critical|high|medium|low)\s*[–—-]\s*(.+)$`,
  "i"
);
const NOT_SECURITY = /^judged not a security issue\b[^:]*:\s*(.+)$/i;

/** Parse the entries of the bug list (all files joined) with the bullets this view needs. */
export function parseSecurityEntries(text) {
  const entries = [];
  let cur = null;
  let last = null;
  let fenced = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced) continue;
    if (/^##\s+(?!#)/.test(line)) {
      cur = null;
      continue;
    }
    const h3 = /^###\s+(\S+)\s*(.*)$/.exec(line);
    if (h3) {
      cur = ID_RE.test(h3[1])
        ? {
            id: h3[1],
            title: h3[2].replace(/\s*\(rest\)\s*$/, "").trim(),
            bullets: {},
            security: null,
            proven: [],
            provenText: null,
          }
        : null;
      if (cur) entries.push(cur);
      last = null;
      continue;
    }
    if (!cur) continue;
    const bullet = /^-\s+\*\*([^*]+?):\*\*\s*(.*)$/.exec(line);
    if (bullet) {
      last = bullet[1].trim().toLowerCase();
      const value = bullet[2].trim();
      if (last === "security")
        cur.security = { value, verified: null, fix: null };
      else if (last === "proven by") cur.provenText = value;
      else cur.bullets[last] = value;
      if (last === "proven by" && value.startsWith("`"))
        cur.proven.push(...backticked(value));
      continue;
    }
    const sub = /^\s{2,}-\s+(.*)$/.exec(line);
    if (sub && last === "security" && cur.security) {
      const sb = /^\*\*([^*]+?):\*\*\s*(.*)$/.exec(sub[1].trim());
      if (sb && sb[1].toLowerCase() === "verified")
        cur.security.verified = sb[2].trim();
      else if (sb && sb[1].toLowerCase() === "fix")
        cur.security.fix = sb[2].trim();
    } else if (sub && last === "proven by") {
      cur.proven.push(...backticked(sub[1]));
    }
  }
  return entries;
}

const backticked = (s) =>
  [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((x) => x.includes("›"));

/** The SEC issues defined by the entries, their references and problems (duplicates, undefined refs). */
export function collectIssues(entries) {
  const issues = new Map();
  const problems = [];
  const refs = [];
  const reviewed = [];
  for (const e of entries) {
    if (!e.security) continue;
    const v = e.security.value;
    const def = SEC_DEF.exec(v);
    if (def) {
      const id = def[1];
      if (issues.has(id))
        problems.push(
          `${id} is defined twice (${issues.get(id).entry.id} and ${e.id})`
        );
      else
        issues.set(id, {
          id,
          rating: def[2].toLowerCase(),
          attacker: def[3].trim(),
          entry: e,
          also: [],
        });
      continue;
    }
    const ns = NOT_SECURITY.exec(v);
    if (ns && !new RegExp(SEC_ID_SRC).test(v)) {
      reviewed.push({ entry: e, text: ns[1].trim() });
      continue;
    }
    const ids = v.match(new RegExp(SEC_ID_SRC, "g")) ?? [];
    if (!ids.length)
      problems.push(
        `${e.id}: **Security:** bullet names no SEC issue and is not "judged not a security issue: …"`
      );
    for (const id of new Set(ids)) refs.push({ id, entry: e });
  }
  for (const r of refs) {
    const issue = issues.get(r.id);
    if (!issue)
      problems.push(
        `${r.entry.id} references ${r.id}, which no entry defines ("**Security:** ${r.id} – <rating> – …")`
      );
    else if (!issue.also.includes(r.entry.id)) issue.also.push(r.entry.id);
  }
  return { issues, problems, reviewed };
}

function testLine(e) {
  const p = e.provenText ?? "";
  if (e.proven.length) {
    const files = new Map();
    for (const t of e.proven) {
      const f = t.split("›")[0].trim();
      files.set(f, (files.get(f) ?? 0) + 1);
    }
    const list = [...files].map(([f, n]) => `\`${f}\` (${n})`).join(", ");
    return `${e.proven.length} failing \`[BUG] ${e.id}\` test${e.proven.length === 1 ? "" : "s"} in ${list}`;
  }
  return p ? p : "no test yet";
}

function fixLine(e) {
  if (e.security.fix) return e.security.fix;
  const should = e.bullets["what it should do"];
  const intended = Object.entries(e.bullets).find(([k]) =>
    k.startsWith("intended")
  );
  const parts = [];
  if (should) parts.push(`intended behaviour: ${should}`);
  if (intended)
    parts.push(
      `${intended[0].replace(/^intended/, "Intended")}: ${intended[1]}`
    );
  return parts.length ? parts.join(" ") : "not decided";
}

/** Render docs/known-security-issues.md from the joined text of docs/known-bugs/ (loadKnownBugs().text). */
export function generateSecurityList(knownBugsText) {
  const entries = parseSecurityEntries(knownBugsText);
  const { issues, reviewed } = collectIssues(entries);
  const out = [
    "# Known security issues",
    "",
    "Generated from `docs/known-bugs/` by `node scripts/test/security-view.mjs` – do not edit.",
    "",
    "Each issue lives in its main bug entry in `docs/known-bugs/` (the module file or `cross-cutting.md`; `**Security:** SEC-n – <rating> – <what an attacker can do>`, policy `docs/testing/bug-policy.md` §3.1 and §3.7). To change an issue, edit that entry and run the script again; `node scripts/test/check-bugs.mjs --final` reports this file when it is out of date. Counts: `node scripts/test/check-bugs.mjs --summary`.",
    "",
    "Rating (README scale): **Critical** = exploitable anonymously with serious impact, or an account that gains full administrator rights. **High** = needs an account or a precondition, or anonymous with limited impact. **Medium** = limited impact. **Low** = edge case or latent. The rating can differ from the severity of the bug entry.",
    "Verification: **tested** = confirmed by failing `[BUG]` tests (listed under Test); **inferred** = follows from the code but not confirmed; **read** = confirmed by reading the code.",
    "",
  ];
  for (const rating of RATINGS) {
    const list = [...issues.values()]
      .filter((i) => i.rating === rating)
      .sort((a, b) => compareSecIds(a.id, b.id));
    out.push("---", "", `## ${rating[0].toUpperCase()}${rating.slice(1)}`, "");
    if (!list.length) out.push("None.", "");
    for (const i of list) {
      const e = i.entry;
      out.push(`### ${i.id} ${e.title}`);
      out.push(
        `- **Bug entry:** ${e.id}${i.also.length ? ` (also: ${i.also.join(", ")})` : ""}`
      );
      out.push(`- **Attacker can:** ${i.attacker}`);
      if (e.security.verified)
        out.push(`- **Verified:** ${e.security.verified}`);
      out.push(`- **Test:** ${testLine(e)}`);
      out.push(`- **Fix:** ${fixLine(e)}`);
      out.push("");
    }
  }
  out.push("---", "", "## Reviewed, not security issues", "");
  out.push(
    "Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.",
    ""
  );
  if (!reviewed.length) out.push("None.");
  for (const r of reviewed)
    out.push(`- **${r.entry.id} ${r.entry.title}:** ${r.text}`);
  out.push("");
  return out.join("\n");
}

/** Problems that make the view unreliable (an SEC defined twice, a reference to an undefined SEC). */
export function securityProblems(knownBugsText) {
  return collectIssues(parseSecurityEntries(knownBugsText)).problems;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : dflt;
  };
  const bugsPath = opt("--bugs", KNOWN_BUGS_PATH);
  const outPath = opt("--out", KNOWN_SEC_PATH);
  const { text } = loadKnownBugs(bugsPath);
  const problems = securityProblems(text);
  for (const p of problems) console.error(`security-view: ERROR: ${p}`);
  const generated = generateSecurityList(text);
  if (args.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(outPath, "utf8");
    } catch {
      /* missing file = out of date */
    }
    const upToDate = current === generated;
    console.log(
      `security-view: ${outPath} is ${upToDate ? "up to date" : "OUT OF DATE – run node scripts/test/security-view.mjs"}`
    );
    process.exit(upToDate && !problems.length ? 0 : 1);
  }
  writeFileSync(outPath, generated);
  const n = (generated.match(/^### SEC-/gm) ?? []).length;
  console.log(`security-view: wrote ${n} issues to ${outPath}`);
  process.exit(problems.length ? 1 : 0);
}
