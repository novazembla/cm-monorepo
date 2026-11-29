/**
 * Repo check: flake-report shows the load and the other heavy processes of the runs with an
 * unexpected result (record field `machine`), and old records without it keep working.
 */
import { describe, expect, it } from "vitest";
import {
  describeSnapshot,
  parseHistory,
  renderReport,
  summariseHistory,
} from "../flake-report.mjs";

const snap = (
  load: number[],
  processes: Record<string, unknown>[],
  omitted = 0
) => ({
  at: "2026-11-11T10:00:00.000Z",
  load,
  cpus: 10,
  processes,
  omitted,
});
const VITEST = {
  pid: 4242,
  cpu: 88.5,
  rssMb: 700,
  elapsedSecs: 60,
  command: "node …/vitest/vitest.mjs run",
};
const rec = (n: number, extra: Record<string, unknown>, failing = true) =>
  JSON.stringify({
    date: `2026-11-1${n}T10:00:00.000Z`,
    runId: `r${n}`,
    e2e: true,
    result: failing ? "FAILED" : "OK",
    unexpected: failing
      ? [
          {
            kind: "failed",
            project: "unit",
            file: "a.test.ts",
            title: "t",
            error: "boom",
          },
        ]
      : [],
    ...extra,
  });

describe("flake-report machine section", () => {
  it("describes a snapshot: load, other heavy processes, nothing, failed ps, missing", () => {
    expect(describeSnapshot(snap([1.5, 1, 0.5], []))).toBe(
      "load 1.5/1/0.5 of 10 cpus, no other heavy processes"
    );
    const busy = describeSnapshot(snap([9.123, 8, 7], [VITEST], 2));
    expect(busy).toContain(
      "load 9.12/8/7 of 10 cpus, 3 other heavy process(es)"
    );
    expect(busy).toContain(
      "node …/vitest/vitest.mjs run [pid 4242, 88.5% cpu, 700 MB]"
    );
    expect(
      describeSnapshot({ load: [1, 1, 1], cpus: 4, error: "ps failed: x" })
    ).toContain("other processes unknown (ps failed: x)");
    expect(describeSnapshot(undefined)).toBe("not recorded");
    expect(describeSnapshot("garbage")).toBe("not recorded");
    expect(describeSnapshot({ processes: "no" })).toContain(
      "other processes unknown"
    );
  });

  it("lists start and end of the runs with an unexpected result only; old records say not recorded", () => {
    const text = [
      rec(1, {
        machine: { start: snap([9, 8, 7], [VITEST]), end: snap([1, 1, 1], []) },
      }),
      rec(2, {}),
      rec(3, {}, false),
      rec(
        4,
        {
          machine: {
            start: snap([0.5, 0.5, 0.5], []),
            end: snap([0.5, 0.5, 0.5], []),
          },
        },
        false
      ),
    ].join("\n");
    const sum = summariseHistory(parseHistory(text).records);
    expect(sum.machine).toHaveLength(2);
    expect(sum.machine[0].start).toContain("1 other heavy process(es)");
    expect(sum.machine[0].end).toContain("no other heavy processes");
    expect(sum.machine[1]).toMatchObject({
      start: "not recorded",
      end: "not recorded",
    });
    const out = renderReport(sum);
    expect(out).toContain("Machine during the runs with an unexpected result:");
    expect(out).toContain("r1");
    expect(out).toContain("start: load 9/8/7 of 10 cpus");
    expect(out).not.toContain("r3");
  });

  it("prints no machine section when every run is clean", () => {
    const sum = summariseHistory(parseHistory(rec(1, {}, false)).records);
    expect(renderReport(sum)).not.toContain("Machine during");
  });
});
