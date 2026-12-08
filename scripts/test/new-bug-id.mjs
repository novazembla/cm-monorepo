#!/usr/bin/env node
/**
 * new-bug-id – prints fresh bug IDs (policy docs/testing/bug-policy.md §3.3).
 *
 *   node scripts/test/new-bug-id.mjs [--sec] [--count n]
 *
 * Without --sec it prints `KB-` + 6 characters, with --sec `SEC-` + 6 characters (a security
 * issue's ID is independent of its bug's ID). Each ID is checked not to occur in any tracked or
 * untracked, not ignored, file of the repo (`git grep`) and not twice in one output. Nothing is
 * written; the IDs are taken by writing them into a bug entry. No network.
 */
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ID_ALPHABET, ID_CODE_LENGTH, isNewId } from "./bug-ids.mjs";

export { ID_ALPHABET, ID_CODE_LENGTH, isNewId };

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * One random ID. `random(max)` returns an integer in [0, max) (default: crypto). A code without a
 * letter is drawn again.
 */
export function newId(prefix, random = randomInt) {
  for (;;) {
    let code = "";
    for (let i = 0; i < ID_CODE_LENGTH; i += 1)
      code += ID_ALPHABET[random(ID_ALPHABET.length)];
    if (/[A-Z]/.test(code)) return `${prefix}-${code}`;
  }
}

/** True when the text occurs in a file of the repo that git knows (tracked, or untracked and not ignored). */
export function occursInTrackedFiles(text) {
  const r = spawnSync(
    "git",
    ["grep", "-F", "-q", "--untracked", "-e", text, "--", "."],
    { cwd: REPO_ROOT }
  );
  if (r.status === 0) return true;
  if (r.status === 1) return false;
  throw new Error(`git grep failed: ${String(r.stderr ?? r.error)}`);
}

/** `count` distinct IDs for `prefix` ("KB" or "SEC") that `isTaken` does not know. */
export function freshIds({
  prefix,
  count,
  isTaken = occursInTrackedFiles,
  random = randomInt,
}) {
  const out = [];
  while (out.length < count) {
    const id = newId(prefix, random);
    if (out.includes(id) || isTaken(id)) continue;
    out.push(id);
  }
  return out;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  let sec = false;
  let count = 1;
  const fail = (msg) => {
    console.error(`new-bug-id: ${msg}`);
    console.error(
      "usage: node scripts/test/new-bug-id.mjs [--sec] [--count n]"
    );
    process.exit(2);
  };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--sec") sec = true;
    else if (args[i] === "--count") {
      i += 1;
      count = Number(args[i]);
      if (!Number.isInteger(count) || count < 1 || count > 100)
        fail("--count needs a whole number from 1 to 100");
    } else fail(`unknown argument ${args[i]}`);
  }
  console.log(freshIds({ prefix: sec ? "SEC" : "KB", count }).join("\n"));
}
