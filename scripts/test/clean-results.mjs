#!/usr/bin/env node
/**
 * clean-results – removes the test-run folders of a closed round from test-results/.
 *
 *   node scripts/test/clean-results.mjs <round> [<round> …] [--except <prefix> …] [--yes]
 *
 * A round's runs use run ids `<round>` or `<round>-<step…>` (CM_TEST_RUN_ID), so the folders
 * test-results/<round> and test-results/<round>-* belong to it. Without --yes the script only lists
 * them with their sizes (dry run); with --yes it deletes them. It never touches files directly in
 * test-results/ (flake-history.jsonl stays) and never anything outside test-results/.
 * Run it when the round is closed: after the handover is committed and no run of the round is
 * still going.
 * A shorter round name also matches a longer one (`admin` matches `admin-deps-wp1`): check the dry
 * run and exclude the other round with --except <prefix> (same matching rule).
 */
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RESULTS = join(REPO_ROOT, "test-results");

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

function sizeOf(path) {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce(
    (sum, entry) => sum + sizeOf(join(path, entry)),
    0
  );
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function main(argv) {
  const usage =
    "usage: node scripts/test/clean-results.mjs <round> [<round> …] [--except <prefix> …] [--yes]";
  let yes = false;
  const rounds = [];
  const except = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--yes") yes = true;
    else if (argv[i] === "--except") except.push(argv[++i] ?? "");
    else rounds.push(argv[i]);
  }
  const invalid = [...rounds, ...except].filter(
    (r) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(r)
  );
  if (rounds.length === 0 || invalid.length > 0) {
    if (invalid.length > 0)
      console.error(`invalid round name: ${invalid.join(", ")}`);
    console.error(usage);
    return 2;
  }
  if (!existsSync(RESULTS)) {
    console.log("no test-results/ folder: nothing to clean");
    return 0;
  }

  const folders = roundFolders(
    readdirSync(RESULTS).filter((name) =>
      statSync(join(RESULTS, name)).isDirectory()
    ),
    rounds,
    except
  ).sort();
  if (folders.length === 0) {
    console.log(`no run folders of ${rounds.join(", ")} in test-results/`);
    return 0;
  }

  let total = 0;
  for (const name of folders) {
    const size = sizeOf(join(RESULTS, name));
    total += size;
    console.log(`  ${name}  ${mb(size)}`);
  }
  if (!yes) {
    console.log(
      `${folders.length} folders, ${mb(total)} – dry run; add --yes to delete them`
    );
    return 0;
  }
  for (const name of folders)
    rmSync(join(RESULTS, name), { recursive: true, force: true });
  console.log(`deleted ${folders.length} folders, ${mb(total)}`);
  return 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
