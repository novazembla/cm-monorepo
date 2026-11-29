/**
 * Repo check: `scripts/test/run-suite.mjs` deletes `test-results/<run id>/` before a run, so it must refuse
 * a run id that does not name one plain directory (empty, ".", "..", with a path separator, the name of an
 * existing file such as flake-history.jsonl) and must delete nothing outside `test-results/`.
 *
 * The script is never run against the real tree here: a temporary copy of `scripts/test/` sits in a
 * temporary "repo" (the script takes its root from its own location), with sentinel files around it.
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { repoPath } from "./support";

let root: string;

const runSuite = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(
    process.execPath,
    [join(root, "scripts/test/run-suite.mjs"), "--all", "--skip-e2e", ...args],
    {
      cwd: root,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", ...env },
      timeout: 60_000,
    }
  );

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cm-run-suite-guard-"));
  mkdirSync(join(root, "scripts/test"), { recursive: true });
  for (const f of readdirSync(repoPath("scripts/test")).filter((n) =>
    n.endsWith(".mjs")
  ))
    cpSync(repoPath("scripts/test", f), join(root, "scripts/test", f));
  mkdirSync(join(root, "test-results/other"), { recursive: true });
  writeFileSync(join(root, "test-results/other/keep.txt"), "keep");
  writeFileSync(join(root, "sentinel.txt"), "keep");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const untouched = () => {
  expect(existsSync(join(root, "sentinel.txt"))).toBe(true);
  expect(existsSync(join(root, "scripts/test/run-suite.mjs"))).toBe(true);
  expect(existsSync(join(root, "test-results/other/keep.txt"))).toBe(true);
};

describe("run-suite run id guard", () => {
  it.each([
    ["..", [".."]],
    [".", ["."]],
    ["an empty id", [""]],
    ["a forward slash", ["a/b"]],
    ["a leading separator", ["/etc"]],
    ["a parent path", ["../x"]],
    ["a backslash", ["a\\b"]],
  ])("refuses %s as run id and deletes nothing", (_name, [id]) => {
    const r = runSuite(["--run-id", id as string]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("refusing run id");
    untouched();
  });

  it("refuses the same ids from CM_TEST_RUN_ID", () => {
    for (const id of ["..", ".", ""]) {
      const r = runSuite([], { CM_TEST_RUN_ID: id });
      expect(r.status, `CM_TEST_RUN_ID=${JSON.stringify(id)}`).not.toBe(0);
      expect(r.stderr).toContain("refusing run id");
      untouched();
    }
  });

  it("refuses the name of an existing file in test-results (the flake history) and keeps it", () => {
    const history = join(root, "test-results/flake-history.jsonl");
    writeFileSync(history, '{"runId":"old"}\n');
    for (const args of [["--run-id", "flake-history.jsonl"]]) {
      const r = runSuite(args);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain("refusing run id");
      expect(r.stderr).toContain("existing file");
      expect(readFileSync(history, "utf8")).toBe('{"runId":"old"}\n');
    }
    const fromEnv = runSuite([], { CM_TEST_RUN_ID: "flake-history.jsonl" });
    expect(fromEnv.status).toBe(2);
    expect(readFileSync(history, "utf8")).toBe('{"runId":"old"}\n');
    untouched();
  });

  it("a plain run id clears only its own directory under test-results", () => {
    mkdirSync(join(root, "test-results/mine"), { recursive: true });
    writeFileSync(join(root, "test-results/mine/old.txt"), "old");
    const r = runSuite(["--run-id", "mine"]); // the run itself fails here (no vitest in the temporary tree); only the deletion matters
    expect(r.stderr).not.toContain("refusing");
    expect(existsSync(join(root, "test-results/mine/old.txt"))).toBe(false);
    expect(existsSync(join(root, "test-results/mine"))).toBe(true);
    untouched();
  });
});
