#!/usr/bin/env node
/**
 * clean-results – removes the test-run folders and Vite caches of a closed round.
 *
 *   node scripts/test/clean-results.mjs [<round> …] [--except <prefix> …] [--stale-caches <days>] [--yes]
 *
 * A round's runs use run ids `<round>` or `<round>-<step…>` (CM_TEST_RUN_ID). Two places hold
 * folders named after the run id, and both are cleaned:
 *   - test-results/<round> and test-results/<round>-*
 *   - node_modules/.vite/vitest-<round> and node_modules/.vite/vitest-<round>-* (the Vite cache of
 *     the run id, see cacheDir in vitest.config.ts)
 * Without --yes the script only lists them with their sizes (dry run); with --yes it deletes them.
 * It never touches files directly in test-results/ (flake-history.jsonl stays), the cache of runs
 * without a run id (node_modules/.vite/vitest), the e2e cache (node_modules/.vite/e2e) or any other
 * folder in node_modules/.vite.
 *
 * --stale-caches <days> additionally takes every node_modules/.vite/vitest-* folder that no run has
 * used for that many days, whatever its run id (ids such as `orch` or `rev` name no round). It works
 * without a round name too. A cache counts as used when any file or folder inside it was modified
 * within the period: a run writes into the cache's subfolders, which does not change the top
 * folder's own modification time. Without the flag nothing beyond the round's own folders is
 * touched. --except applies to the stale caches as well.
 *
 * Run it when the round is closed: after the handover is committed and no run of the round is
 * still going.
 * A shorter round name also matches a longer one (`admin` matches `admin-deps-wp1`): check the dry
 * run and exclude the other round with --except <prefix> (same matching rule).
 * CLEAN_RESULTS_ROOT points the script at another base directory (the repo check uses a temporary one).
 */
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CACHE_PREFIX = "vitest-";
const DAY_MS = 24 * 60 * 60 * 1000;

const belongsTo = (name, prefix) =>
  name === prefix || name.startsWith(`${prefix}-`);

/** The folder names of the given rounds (`<round>` itself or `<round>-…`), minus the excluded prefixes. */
export function roundFolders(names, rounds, except = []) {
  return names.filter(
    (name) =>
      rounds.some((round) => belongsTo(name, round)) &&
      !except.some((prefix) => belongsTo(name, prefix))
  );
}

/** The `vitest-<id>` cache folder names of the given rounds, minus the excluded prefixes. The default `vitest` cache has no id and never matches. */
export function roundCaches(names, rounds, except = []) {
  const ids = names
    .filter((name) => name.startsWith(CACHE_PREFIX))
    .map((name) => name.slice(CACHE_PREFIX.length));
  return roundFolders(ids, rounds, except).map((id) => `${CACHE_PREFIX}${id}`);
}

function sizeOf(path) {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce(
    (sum, entry) => sum + sizeOf(join(path, entry)),
    0
  );
}

/** True when nothing in the folder (itself included) was modified after the cutoff; stops at the first newer entry. */
export function isUnusedSince(path, cutoffMs) {
  const stat = statSync(path);
  if (stat.mtimeMs > cutoffMs) return false;
  if (!stat.isDirectory()) return true;
  return readdirSync(path).every((entry) =>
    isUnusedSince(join(path, entry), cutoffMs)
  );
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const subfolders = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).filter((name) => statSync(join(dir, name)).isDirectory())
    : [];

function main(argv) {
  const usage =
    "usage: node scripts/test/clean-results.mjs [<round> …] [--except <prefix> …] [--stale-caches <days>] [--yes]\n" +
    "       a round name or --stale-caches is required";
  const root = process.env.CLEAN_RESULTS_ROOT
    ? resolve(process.env.CLEAN_RESULTS_ROOT)
    : resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const results = join(root, "test-results");
  const caches = join(root, "node_modules/.vite");
  let yes = false;
  let staleDays;
  const rounds = [];
  const except = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--yes") yes = true;
    else if (argv[i] === "--except") except.push(argv[++i] ?? "");
    else if (argv[i] === "--stale-caches") {
      const value = argv[++i];
      if (
        value === undefined ||
        !/^\d+(\.\d+)?$/.test(value) ||
        Number(value) <= 0
      ) {
        console.error(
          `--stale-caches needs a number of days greater than 0, got ${value === undefined ? "nothing" : JSON.stringify(value)}`
        );
        return 2;
      }
      staleDays = Number(value);
    } else rounds.push(argv[i]);
  }
  const invalid = [...rounds, ...except].filter(
    (r) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(r)
  );
  if (invalid.length > 0) {
    console.error(`invalid round name: ${invalid.join(", ")}`);
    console.error(usage);
    return 2;
  }
  if (rounds.length === 0 && staleDays === undefined) {
    console.error(usage);
    return 2;
  }

  const found = [];
  const add = (dir, names) => {
    for (const name of names) found.push({ dir, name });
  };
  add(results, roundFolders(subfolders(results), rounds, except).sort());
  const cacheNames = subfolders(caches);
  const cacheHits = new Set(roundCaches(cacheNames, rounds, except));
  if (staleDays !== undefined) {
    const cutoff = Date.now() - staleDays * DAY_MS;
    for (const name of cacheNames) {
      if (
        name.startsWith(CACHE_PREFIX) &&
        !except.some((prefix) =>
          belongsTo(name.slice(CACHE_PREFIX.length), prefix)
        ) &&
        isUnusedSince(join(caches, name), cutoff)
      )
        cacheHits.add(name);
    }
  }
  add(caches, [...cacheHits].sort());
  if (found.length === 0) {
    console.log(
      `nothing to clean: no run folders or caches of ${rounds.join(", ") || "any round"}${staleDays === undefined ? "" : " and no stale caches"}`
    );
    return 0;
  }

  let total = 0;
  for (const { dir, name } of found) {
    const size = sizeOf(join(dir, name));
    total += size;
    console.log(
      `  ${dir === results ? "test-results" : "node_modules/.vite"}/${name}  ${mb(size)}`
    );
  }
  if (!yes) {
    console.log(
      `${found.length} folders, ${mb(total)} – dry run; add --yes to delete them`
    );
    return 0;
  }
  for (const { dir, name } of found)
    rmSync(join(dir, name), { recursive: true, force: true });
  console.log(`deleted ${found.length} folders, ${mb(total)}`);
  return 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
