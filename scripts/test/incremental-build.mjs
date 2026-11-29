/**
 * incremental-build – the build step of a full run (scripts/test/run-suite.mjs --all).
 *
 * `tsc -b tsconfig.json` (the root solution file: core, api, apps/api) WITHOUT deleting the output
 * folders, so a run on an unchanged tree rewrites nothing in them. tsc only ever adds and
 * overwrites, so an output file whose source was deleted or renamed would stay behind; to rule
 * that out the step compares the list of source files that feed the build with the list of the
 * last successful build and builds CLEAN (output folders deleted first) when they differ.
 *
 * The list ("build inputs"): for each project the root file references, the files its
 * `include` / `files` / `exclude` select (the script's own reading of them, repo-relative, sorted), plus
 * the text of its tsconfig and of every config it extends (so an `exclude` that drops a file also
 * counts as a change). It does not see files that a program only reaches through an import outside
 * `include` (JSON, files of other packages), and not a change of content: that is tsc's
 * incremental job (`.tsbuildinfo`).
 *
 * The record (a hash of the list) is a small file in EACH output folder. `verify:build`, `rm -rf` of
 * one folder or a failed clean build therefore removes the record and the next run builds clean; a
 * missing, unreadable or differing record means "clean". It is written only after a successful build,
 * and only when its content changed.
 *
 * `decideBuild` and `hashInputs` are pure; `collectInputs` reads the tree; `runBuildStep` strings
 * them together with the effects injected (tests: scripts/test/repo-checks/incremental-build.test.ts).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export const RECORD_NAME = ".cm-build-inputs.json";
const RECORD_VERSION = 1;

/** Hash of the build inputs: file names and config texts, order independent. */
export function hashInputs({ files, configs }) {
  const h = createHash("sha256");
  h.update(
    JSON.stringify({
      v: RECORD_VERSION,
      files: [...files].sort(),
      configs: [...configs]
        .map((c) => [c.path, c.text])
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    })
  );
  return h.digest("hex");
}

/**
 * Clean or incremental? `records` holds, per output folder, the stored hash or null (missing,
 * unreadable, or of another version).
 */
export function decideBuild({ hash, records }) {
  if (records.length === 0 || records.some((r) => r == null))
    return { clean: true, reason: "clean: no record" };
  if (records.some((r) => r !== hash))
    return { clean: true, reason: "clean: source file list changed" };
  return { clean: false, reason: "incremental" };
}

export function parseRecord(text) {
  try {
    const r = JSON.parse(text);
    return r?.version === RECORD_VERSION && typeof r.hash === "string"
      ? r.hash
      : null;
  } catch {
    return null;
  }
}

export const recordText = (hash) =>
  `${JSON.stringify({ version: RECORD_VERSION, hash })}\n`;

const readOrNull = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

/** JSON with comments and trailing commas (tsconfig style) -> value. Throws on a syntax error. */
export function parseJsonc(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

const SOURCE_EXT = /\.(?:[cm]?ts|tsx)$/;
const JS_EXT = /\.(?:[cm]?js|jsx)$/;
const SKIPPED_DIRS = new Set([
  "node_modules",
  "bower_components",
  "jspm_packages",
]);

/** A tsconfig path pattern (`*`, `**`, `?`) as a regular expression over repo-relative "/" paths. */
export function patternToRegExp(pattern) {
  if (/[[\]{}]/.test(pattern))
    throw new Error(`unsupported tsconfig pattern ${JSON.stringify(pattern)}`);
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*" && pattern[i + 1] === "*") {
      i += pattern[i + 2] === "/" ? 2 : 1;
      re += pattern[i] === "/" ? "(?:.*/)?" : ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^$()|\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/**
 * The files a tsconfig selects, the way TypeScript reads `files` / `include` / `exclude`: an
 * `include` entry is a directory (all source files below it), a file or a wildcard pattern; an
 * `exclude` entry matches itself and everything below it. Without `include` and `files` the whole
 * directory counts. Without `exclude`, node_modules and the outDir are skipped. Returns
 * repo-relative "/" paths. JSON modules and files only reached through imports are not seen.
 */
export function selectFiles({
  dir,
  root,
  files,
  include,
  exclude,
  allowJs,
  outDir,
}) {
  const rel = (abs) => relative(root, abs).split(sep).join("/");
  const base = rel(dir);
  const at = (p) =>
    base ? `${base}/${p.replace(/^\.\//, "")}` : p.replace(/^\.\//, "");
  const excludePatterns = exclude
    ? exclude.map((p) => at(p).replace(/\/+$/, ""))
    : [...SKIPPED_DIRS.values()]
        .map((d) => at(d))
        .concat(outDir ? [rel(outDir)] : []);
  const excludes = excludePatterns.map(patternToRegExp);
  const isExcluded = (path) => {
    const parts = path.split("/");
    return parts.some((_, i) =>
      excludes.some((re) => re.test(parts.slice(0, i + 1).join("/")))
    );
  };
  const wanted = (name) =>
    SOURCE_EXT.test(name) || (allowJs && JS_EXT.test(name));
  const out = new Set();
  // explicit files are never excluded
  for (const f of files ?? []) out.add(at(f));
  const walk = (abs, matches) => {
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(abs, e.name);
      const r = rel(p);
      if (e.isDirectory()) {
        if (!SKIPPED_DIRS.has(e.name) && !isExcluded(r)) walk(p, matches);
      } else if (e.isFile() && wanted(e.name) && !isExcluded(r) && matches(r))
        out.add(r);
    }
  };
  const entries = include ?? (files ? [] : ["**/*"]);
  for (const entry of entries) {
    const pattern = at(entry).replace(/\/+$/, "");
    const last = pattern.split("/").pop() ?? "";
    const wildcard = /[*?]/.test(pattern);
    if (!wildcard && !last.includes(".")) {
      // a directory: everything below it
      const abs = resolve(root, pattern);
      walk(abs, () => true);
    } else if (!wildcard) {
      if (!isExcluded(pattern)) out.add(pattern);
    } else {
      const re = patternToRegExp(
        /[*?]/.test(last) && !last.includes(".") ? `${pattern}/**/*` : pattern
      );
      const fixed = pattern.split("/").findIndex((seg) => /[*?]/.test(seg));
      const start = resolve(
        root,
        pattern.split("/").slice(0, Math.max(fixed, 0)).join("/")
      );
      walk(start, (r) => re.test(r));
    }
  }
  return [...out];
}

/**
 * Read the build inputs of the projects referenced by `<root>/tsconfig.json`.
 * Returns { files, configs, outDirs } (files repo-relative with "/" separators, outDirs absolute).
 * TypeScript's own API is not used (the compiler is the native one and has no JS API).
 */
export function collectInputs(root) {
  const configTexts = new Map();
  const posix = (abs) => relative(root, abs).split(sep).join("/");
  // the config and its extends chain, nearest first
  const chain = (abs) => {
    const text = readFileSync(abs, "utf8");
    configTexts.set(abs, text);
    const cfg = parseJsonc(text);
    const parents = [cfg.extends]
      .flat()
      .filter((e) => typeof e === "string" && e.startsWith("."))
      .map((e) => resolve(dirname(abs), e.endsWith(".json") ? e : `${e}.json`));
    return [{ abs, cfg }, ...parents.flatMap(chain)];
  };
  const pick = (links, get) => {
    for (const l of links) {
      const v = get(l.cfg);
      if (v !== undefined) return { value: v, dir: dirname(l.abs) };
    }
    return { value: undefined, dir: undefined };
  };
  const rootConfig = join(root, "tsconfig.json");
  const rootLinks = chain(rootConfig);
  const files = new Set();
  const outDirs = [];
  for (const ref of rootLinks[0].cfg.references ?? []) {
    const p = resolve(root, ref.path);
    const configPath = p.endsWith(".json") ? p : join(p, "tsconfig.json");
    const links = chain(configPath);
    const dir = dirname(configPath);
    const out = pick(links, (c) => c.compilerOptions?.outDir);
    if (out.value === undefined) throw new Error(`${configPath} has no outDir`);
    const outDir = resolve(out.dir, out.value);
    outDirs.push(outDir);
    // each of files / include / exclude is relative to the config that defines it
    const set = (key) => {
      const r = pick(links, (c) => c[key]);
      return r.value === undefined
        ? undefined
        : r.value.map((v) =>
            r.dir === dir
              ? v
              : relative(dir, resolve(r.dir, v)).split(sep).join("/")
          );
    };
    for (const f of selectFiles({
      dir,
      root,
      files: set("files"),
      include: set("include"),
      exclude: set("exclude"),
      allowJs: pick(links, (c) => c.compilerOptions?.allowJs).value === true,
      outDir,
    }))
      files.add(f);
  }
  return {
    files: [...files].sort(),
    configs: [...configTexts].map(([abs, text]) => ({
      path: posix(abs),
      text,
    })),
    outDirs,
  };
}

/**
 * The build step. Effects are injected:
 *   ensureClient()   make the Prisma client current (throws on failure)
 *   runTsc()         `tsc -b tsconfig.json` -> { status, secs }
 *   log(line)
 * Returns { status, secs, detail } like the other steps ("detail" names the kind of build).
 */
export function runBuildStep({
  root,
  ensureClient,
  runTsc,
  log = console.log,
  inputs = collectInputs,
}) {
  const t0 = Date.now();
  const fail = (detail, err) => {
    log(`=== build: ${detail}: ${err?.message ?? err}`);
    return {
      status: 1,
      secs: ((Date.now() - t0) / 1000).toFixed(1),
      detail,
    };
  };
  let found;
  try {
    // The client first: its generated files are build inputs and are in the list below.
    ensureClient();
    found = inputs(root);
  } catch (err) {
    return fail("failed before tsc", err);
  }
  const hash = hashInputs(found);
  const recordFiles = found.outDirs.map((d) => join(d, RECORD_NAME));
  const decision = decideBuild({
    hash,
    records: recordFiles.map((f) => {
      const text = readOrNull(f);
      return text == null ? null : parseRecord(text);
    }),
  });
  log(`\n=== build: ${decision.reason}`);
  if (decision.clean) {
    for (const dir of found.outDirs) {
      if (!dir.startsWith(`${root}${sep}`)) {
        return fail(
          decision.reason,
          `refusing to delete ${dir}: outside ${root}`
        );
      }
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const r = runTsc();
  if (r.status === 0) {
    try {
      const text = recordText(hash);
      for (const f of recordFiles) {
        if (existsSync(f) && readOrNull(f) === text) continue;
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f, text);
      }
    } catch (err) {
      log(`=== build: record not written: ${err?.message ?? err}`);
    }
  }
  return { ...r, detail: decision.reason };
}
