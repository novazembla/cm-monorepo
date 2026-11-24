/**
 * known-bugs-files – reads the bug list `docs/known-bugs/` (one file per module, plus
 * `cross-cutting.md` and `README.md`) for check-bugs.mjs and security-view.mjs.
 *
 * Placement rule (docs/known-bugs/README.md, policy docs/testing/bug-policy.md §3.1):
 *   - an entry whose **Module:** bullet names exactly one module lives in `<module>.md`;
 *   - an entry whose **Module:** bullet names two or more modules lives in `cross-cutting.md`;
 *   - `README.md` holds the rules, "Decided as intended" and "Owner questions", no entries.
 *
 * `loadKnownBugs(path)` accepts the folder or a single markdown file (used by fixtures).
 * It returns { files: [{ path, rel, name, text }], text } where `text` joins all files in a
 * fixed order (cross-cutting, the modules in MODULES order, any other file, README last).
 * This module imports nothing from check-bugs.mjs or security-view.mjs (no import cycle).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MODULES } from "./bug-scopes.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const KNOWN_BUGS_DIR = resolve(REPO_ROOT, "docs/known-bugs");
export const CROSS_CUTTING = "cross-cutting";
export const README = "README";

const rank = (name) => {
  if (name === CROSS_CUTTING) return 0;
  const i = MODULES.indexOf(name);
  if (i >= 0) return 1 + i;
  if (name === README) return 1000;
  return 500;
};

export function loadKnownBugs(path = KNOWN_BUGS_DIR) {
  const abs = resolve(path);
  if (!existsSync(abs)) throw new Error(`bug list not found: ${abs}`);
  const paths = statSync(abs).isDirectory()
    ? readdirSync(abs)
        .filter((f) => f.endsWith(".md"))
        .map((f) => resolve(abs, f))
    : [abs];
  const files = paths
    .map((p) => ({
      path: p,
      rel: relative(REPO_ROOT, p).split("\\").join("/"),
      name: basename(p, ".md"),
      text: readFileSync(p, "utf8"),
    }))
    .sort(
      (a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)
    );
  const text = files.map((f) => f.text.replace(/\n*$/, "\n")).join("\n");
  return {
    files,
    text,
    isFolder: paths.length !== 1 || statSync(abs).isDirectory(),
  };
}

/**
 * Placement problems for entries parsed per file: [{ id, modules[], hasModule }] with `file`
 * set to the file name without `.md`. Returns error messages.
 */
export function placementProblems(entries) {
  const problems = [];
  for (const e of entries) {
    const where = `${e.id} is in ${e.file}.md`;
    if (e.file === README) {
      problems.push(
        `${where}: README.md holds no entries – move it to its module file or cross-cutting.md`
      );
      continue;
    }
    if (e.file !== CROSS_CUTTING && !MODULES.includes(e.file)) {
      problems.push(
        `${where}: unknown file – entries live in <module>.md (${MODULES.join(", ")}) or cross-cutting.md`
      );
      continue;
    }
    if (!e.hasModule || !e.modules.length) {
      problems.push(`${where} but has no **Module:** bullet`);
      continue;
    }
    const unknown = e.modules.filter((m) => !MODULES.includes(m));
    if (unknown.length)
      problems.push(
        `${e.id}: unknown module name(s) in **Module:** ${unknown.join(", ")}`
      );
    if (e.modules.length > 1 && e.file !== CROSS_CUTTING) {
      problems.push(
        `${where} but names ${e.modules.length} modules (${e.modules.join(", ")}) – move it to cross-cutting.md`
      );
    } else if (e.modules.length === 1 && e.file !== e.modules[0]) {
      problems.push(
        `${where} but its only module is ${e.modules[0]} – move it to ${e.modules[0]}.md`
      );
    }
  }
  return problems;
}
