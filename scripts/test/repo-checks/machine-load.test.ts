/**
 * Repo check: the machine snapshot of a full run (scripts/test/machine-load.mjs): parsing `ps`,
 * leaving out the run's own process tree, picking the heavy processes, shortening and masking the
 * command, and surviving a failing `ps`. Pure functions on fixture text; `ps` itself is faked.
 */
import { describe, expect, it } from "vitest";
import {
  MAX_COMMAND_LENGTH,
  isHeavy,
  ownTree,
  parseElapsed,
  parsePs,
  pickHeavy,
  shortCommand,
  snapshotMachine,
} from "../machine-load.mjs";

const PS = `
    1     0  0.0   9000  10-02:03:04 /sbin/launchd
  100     1  0.1  20000     05:00:00 -zsh
  200   100  1.0  80000     04:00:00 npm run test:all
  210   200  0.5  70000     03:59:00 node scripts/test/run-suite.mjs --all
  220   210 90.0 900000     03:00:00 node /r/node_modules/vitest/vitest.mjs run --project unit
  300     1 55.5 600000     12:34:56 node /other/repo/node_modules/.bin/vitest run
  310     1 30.0 500000        45:10 /other/repo/node_modules/.bin/tsc -b tsconfig.json
  320     1  2.0 300000        01:10 npm install --no-audit
  330     1 12.0 200000        00:30 /x/ms-playwright/chromium-1/chrome-headless-shell --headless
  340     1  0.0  10000     02:00:00 vim vitest.config.ts
  350     1  0.2  30000     01:00:00 /usr/bin/ssh-agent -l
  360     1 40.0 100000     00:20 /usr/libexec/someindexer --scan
  370     1  0.0 3000000     00:20 /Applications/Big.app/Contents/MacOS/Big
  380     1  0.3  40000     00:10 node /r2/node_modules/@biomejs/biome/bin/biome lint
  not a ps line
`;

/** A machine snapshot: the process list is missing when ps failed, the error when it worked. */
type Snapshot = {
  at: string;
  load: number[];
  cpus: number;
  omitted?: number;
  processes?: { pid: number }[];
  error?: string;
};

describe("machine-load", () => {
  it("parses elapsed times", () => {
    expect(
      ["04:05", "01:02:03", "2-01:02:03", "x", ""].map(parseElapsed)
    ).toEqual([245, 3723, 176523, 0, 0]);
  });

  it("parses ps lines and skips the ones that do not fit", () => {
    const procs = parsePs(PS);
    expect(procs).toHaveLength(14);
    expect(procs.find((p) => p.pid === 300)).toEqual({
      pid: 300,
      ppid: 1,
      cpu: 55.5,
      rssMb: 586,
      elapsedSecs: 12 * 3600 + 34 * 60 + 56,
      args: "node /other/repo/node_modules/.bin/vitest run",
    });
  });

  it("reads a decimal comma in the CPU column", () => {
    expect(parsePs("  7  1 77,9  2048 01:00 /usr/bin/thing")[0]).toMatchObject({
      pid: 7,
      cpu: 77.9,
      rssMb: 2,
    });
  });

  it("finds the own tree: the process, its children and its parents", () => {
    const own = ownTree(parsePs(PS), 210);
    expect([...own].sort((a, b) => a - b)).toEqual([1, 100, 200, 210, 220]);
  });

  it("picks the heavy processes of other trees, busiest first, never the own tree", () => {
    const { processes, omitted } = pickHeavy(parsePs(PS), 210);
    expect(processes.map((p: { pid: number }) => p.pid)).toEqual([
      300, 360, 310, 330, 320, 380, 370,
    ]);
    expect(omitted).toBe(0);
    expect(processes[0]).toMatchObject({
      pid: 300,
      cpu: 55.5,
      rssMb: 586,
      command: expect.stringContaining("vitest run"),
    });
  });

  it("does not count quiet programs or idle ordinary processes", () => {
    const procs = parsePs(PS);
    const heavy = (pid: number) =>
      isHeavy(
        procs.find((p: { pid: number }) => p.pid === pid) ?? {
          pid,
          ppid: 0,
          cpu: 0,
          rssMb: 0,
          elapsedSecs: 0,
          args: "missing",
        }
      );
    expect(heavy(340)).toBe(false); // vim on a file named like a tool
    expect(heavy(350)).toBe(false);
    expect(heavy(100)).toBe(false);
    expect(heavy(320)).toBe(true); // npm install
    expect(heavy(330)).toBe(true); // headless browser
    expect(heavy(370)).toBe(true); // memory
    expect(heavy(360)).toBe(true); // cpu
  });

  it("limits the list and counts what it left out", () => {
    const many = Array.from(
      { length: 20 },
      (_, i) => `${1000 + i} 1 ${40 + i}.0 1000 00:10 node tool${i}`
    ).join("\n");
    const r = pickHeavy(parsePs(many), 999, { limit: 5 });
    expect(r.processes).toHaveLength(5);
    expect(r.omitted).toBe(15);
    expect(r.processes[0].pid).toBe(1019);
  });

  it("cuts the command to a fixed length, shortens paths and masks secrets", () => {
    expect(shortCommand("node /a/b/c/d/e/vitest.mjs run")).toBe(
      "node …/d/e/vitest.mjs run"
    );
    const long = shortCommand(`node ${"x".repeat(400)}`);
    expect(long).toHaveLength(MAX_COMMAND_LENGTH);
    expect(shortCommand("psql postgres://u:hunter2@host/db")).not.toContain(
      "hunter2"
    );
    expect(shortCommand("tool --api-key abc123 run")).toBe(
      "tool --api-key *** run"
    );
    expect(shortCommand("tool --token=abc123")).toBe("tool --token=***");
    expect(shortCommand("env SECRET_KEY=abc node x")).not.toContain("abc");
  });

  it("snapshots load and heavy processes", () => {
    const s: Snapshot = snapshotMachine({
      exec: (() => PS) as never,
      selfPid: 210,
      now: () => new Date("2026-11-29T10:00:00.000Z"),
      load: () => [1.234, 2, 3.999],
      cpuCount: () => 10,
    });
    expect(s).toMatchObject({
      at: "2026-11-29T10:00:00.000Z",
      load: [1.23, 2, 4],
      cpus: 10,
      omitted: 0,
    });
    expect(s.processes?.length).toBe(7);
    expect(s).not.toHaveProperty("error");
  });

  it("survives a failing ps", () => {
    const s: Snapshot = snapshotMachine({
      exec: (() => {
        throw new Error("spawn ps ENOENT\nmore");
      }) as never,
      load: () => [0, 0, 0],
      cpuCount: () => 4,
    });
    expect(s.error).toBe("ps failed: spawn ps ENOENT");
    expect(s.load).toEqual([0, 0, 0]);
    expect(s).not.toHaveProperty("processes");
  });

  it("really runs ps here (smoke): no throw, the own process is left out", () => {
    const s: Snapshot = snapshotMachine();
    expect(s.load).toHaveLength(3);
    for (const p of s.processes ?? []) expect(p.pid).not.toBe(process.pid);
  });
});
