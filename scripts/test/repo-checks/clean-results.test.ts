/**
 * Repo check: which test-results folders and Vite caches the round cleaner
 * (scripts/test/clean-results.mjs) picks. The pure functions delete nothing; the script runs
 * only against a temporary directory (CLEAN_RESULTS_ROOT), never the real test-results/ or node_modules/.vite.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error – plain .mjs module without types
import { roundCaches, roundFolders } from "../clean-results.mjs";

const NAMES = [
  "admin",
  "admin-wp1",
  "admin-deps-wp1",
  "admin-deps",
  "administration-x",
  "api-wp17",
  "e2e",
  "local",
];

describe("clean-results › roundFolders", () => {
  it("picks the round's own folder and its `<round>-…` runs, nothing that only starts with the same letters", () => {
    expect(roundFolders(NAMES, ["admin-deps"])).toEqual([
      "admin-deps-wp1",
      "admin-deps",
    ]);
    expect(roundFolders(NAMES, ["api"])).toEqual(["api-wp17"]);
  });

  it("a shorter round name also matches a longer round; --except leaves that round alone", () => {
    expect(roundFolders(NAMES, ["admin"])).toEqual([
      "admin",
      "admin-wp1",
      "admin-deps-wp1",
      "admin-deps",
    ]);
    expect(roundFolders(NAMES, ["admin"], ["admin-deps"])).toEqual([
      "admin",
      "admin-wp1",
    ]);
  });

  it("several rounds at once; unknown rounds pick nothing", () => {
    expect(roundFolders(NAMES, ["api", "admin-deps"])).toEqual([
      "admin-deps-wp1",
      "admin-deps",
      "api-wp17",
    ]);
    expect(roundFolders(NAMES, ["nope"])).toEqual([]);
  });
});

describe("clean-results › roundCaches", () => {
  const CACHES = [
    "vitest",
    "vitest-admin",
    "vitest-admin-wp1",
    "vitest-admin-deps-wp1",
    "vitest-api-wp17",
    "vitest-administration-x",
    "e2e",
    "vite",
  ];

  it("picks vitest-<round> and vitest-<round>-…, never the default or e2e cache", () => {
    expect(roundCaches(CACHES, ["admin"])).toEqual([
      "vitest-admin",
      "vitest-admin-wp1",
      "vitest-admin-deps-wp1",
    ]);
    expect(roundCaches(CACHES, ["vitest"])).toEqual([]);
    expect(roundCaches(CACHES, ["e2e"])).toEqual([]);
  });

  it("--except applies to caches with the same matching rule", () => {
    expect(roundCaches(CACHES, ["admin"], ["admin-deps"])).toEqual([
      "vitest-admin",
      "vitest-admin-wp1",
    ]);
  });
});

describe("clean-results › script on a temporary directory", () => {
  const script = join(
    dirname(fileURLToPath(import.meta.url)),
    "../clean-results.mjs"
  );
  let root: string;
  const DAY = 24 * 60 * 60 * 1000;

  const make = (rel: string, ageDays = 0) => {
    const dir = join(root, rel);
    mkdirSync(join(dir, "deps"), { recursive: true });
    const file = join(dir, "deps", "chunk.js");
    writeFileSync(file, "x".repeat(2048));
    const when = new Date(Date.now() - ageDays * DAY);
    for (const path of [file, join(dir, "deps"), dir])
      utimesSync(path, when, when);
  };
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], {
      env: { ...process.env, CLEAN_RESULTS_ROOT: root },
      encoding: "utf8",
    });
  const left = (rel: string) => existsSync(join(root, rel));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "clean-results-"));
    make("test-results/rnd-wp1");
    make("node_modules/.vite/vitest-rnd");
    make("node_modules/.vite/vitest-rnd-wp1");
    make("node_modules/.vite/vitest-rndx");
    make("node_modules/.vite/vitest-other-wp1");
    make("node_modules/.vite/vitest");
    make("node_modules/.vite/e2e");
    make("node_modules/.vite/deps_temp");
    writeFileSync(join(root, "test-results/flake-history.jsonl"), "{}\n");
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("lists the round's run folders and caches in a dry run and removes nothing", () => {
    const result = run("rnd");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("test-results/rnd-wp1");
    expect(result.stdout).toContain("node_modules/.vite/vitest-rnd ");
    expect(result.stdout).toContain("node_modules/.vite/vitest-rnd-wp1");
    expect(result.stdout).toContain("dry run");
    expect(result.stdout).not.toMatch(
      /vitest-rndx|vitest-other|\.vite\/vitest |\.vite\/e2e|deps_temp/
    );
    expect(left("node_modules/.vite/vitest-rnd")).toBe(true);
    expect(left("test-results/rnd-wp1")).toBe(true);
  });

  it("--yes removes the round's folders and caches and nothing else", () => {
    const result = run("rnd", "--yes");
    expect(result.status).toBe(0);
    expect(left("test-results/rnd-wp1")).toBe(false);
    expect(left("node_modules/.vite/vitest-rnd")).toBe(false);
    expect(left("node_modules/.vite/vitest-rnd-wp1")).toBe(false);
    for (const kept of [
      "test-results/flake-history.jsonl",
      "node_modules/.vite/vitest-rndx",
      "node_modules/.vite/vitest-other-wp1",
      "node_modules/.vite/vitest",
      "node_modules/.vite/e2e",
      "node_modules/.vite/deps_temp",
    ])
      expect(left(kept), kept).toBe(true);
  });

  it("--except keeps the excluded round's caches", () => {
    run("rnd", "--except", "rnd-wp1", "--yes");
    expect(left("node_modules/.vite/vitest-rnd")).toBe(false);
    expect(left("node_modules/.vite/vitest-rnd-wp1")).toBe(true);
    expect(left("test-results/rnd-wp1")).toBe(true);
  });

  it("--stale-caches without a round lists only old vitest-<id> caches, never the default or e2e cache", () => {
    make("node_modules/.vite/vitest-old", 30);
    make("node_modules/.vite/vitest-oldtop", 30);
    // a run wrote deep inside an old-looking cache: it is in use
    const active = join(root, "node_modules/.vite/vitest-active");
    make("node_modules/.vite/vitest-active", 30);
    utimesSync(join(active, "deps/chunk.js"), new Date(), new Date());
    make("node_modules/.vite/vitest", 30);
    make("node_modules/.vite/e2e", 30);
    make("node_modules/.vite/deps_temp", 30);

    const dry = run("--stale-caches", "7");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("vitest-old ");
    expect(dry.stdout).toContain("vitest-oldtop");
    expect(dry.stdout).not.toMatch(
      /vitest-active|vitest-rnd|vitest-other|\.vite\/vitest |\.vite\/e2e|deps_temp|test-results/
    );
    expect(left("node_modules/.vite/vitest-old")).toBe(true);

    run("--stale-caches", "7", "--except", "oldtop", "--yes");
    expect(left("node_modules/.vite/vitest-old")).toBe(false);
    expect(left("node_modules/.vite/vitest-oldtop")).toBe(true);
    for (const kept of [
      "node_modules/.vite/vitest-active",
      "node_modules/.vite/vitest-rnd",
      "node_modules/.vite/vitest",
      "node_modules/.vite/e2e",
      "node_modules/.vite/deps_temp",
      "test-results/rnd-wp1",
    ])
      expect(left(kept), kept).toBe(true);
  });

  it("without --stale-caches old caches of other ids stay", () => {
    make("node_modules/.vite/vitest-old", 30);
    run("rnd", "--yes");
    expect(left("node_modules/.vite/vitest-old")).toBe(true);
  });

  it.each([[[]], [["abc"]], [["-1"]], [["0"]], [["--yes"]]])(
    "refuses a bad --stale-caches value %j",
    (value: string[]) => {
      const result = run("rnd", "--stale-caches", ...value);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("--stale-caches needs a number of days");
      expect(left("node_modules/.vite/vitest-rnd")).toBe(true);
    }
  );

  it("refuses a call with neither a round nor --stale-caches", () => {
    const result = run("--yes");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("usage");
  });
});
