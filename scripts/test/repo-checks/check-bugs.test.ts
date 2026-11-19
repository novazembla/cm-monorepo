/**
 * Repo-check smoke (round-two WP0): the check-bugs parser on fixtures and on the real
 * docs/known-bugs/ folder, plus the read-only repo helpers. Writes nothing.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error – plain .mjs module without types
import { parseKnownBugs, parseProvenBy, parseSecurity, checkBugs, summarize } from "../check-bugs.mjs";
// @ts-expect-error – plain .mjs module without types
import { SCOPES, scopeMatcher, scopeTestPattern, wpScope } from "../bug-scopes.mjs";
// @ts-expect-error – plain .mjs module without types
import { loadKnownBugs, placementProblems } from "../known-bugs-files.mjs";
import { REPO_ROOT, gitConfigGet, lintFiles, prettierConfigFor, readRepoJson, repoPath, resolvesFrom } from "./support";

const FIXTURE = `
## Area one

### EV-1 Inline proven
- **Severity:** medium
- **Class:** DATETIME, ASYNC
- **Module:** events
- **Where:** \`packages/api/src/dao/event.ts:122\`; \`packages/api/src/dao/shared.ts\` › \`daoSharedGenerateFullText\`
- **Proven by:** \`a/x.test.ts › [BUG] EV-1 does a thing\`

### S1 List form (rest)
- **Severity:** critical
- **Security:** Security issue, see SEC-1 in \`docs/known-security-issues.md\`.
- **Proven by:**
  - \`a/x.test.ts › [BUG] S1 first\`
  - \`a/y.test.ts › [BUG] S1 second\`

### F18 Prose with a characterisation test
- **Severity:** low
- **Proven by:** no \`[BUG]\` test. Pinned by \`a/z.test.ts › CSV-c15 normal test\`.

### KB-301 Pending
- **Severity:** low
- **Proven by:** pending – needs seam N3

### KB-302 Exempt
- **Severity:** low
- **Security:** SEC-301 – medium – an attacker can do a thing
- **Proven by:** exempt – cannot be tested (owner decision Q99)

### D4 Odd prose
- **Severity:** medium
- **Proven by:** no test for the race itself. The ERROR overwrite is proven by CSV-4.

## Decided as intended, not bugs

- **F19:** not a bug.
`;

describe("check-bugs parser", () => {
  const { entries } = parseKnownBugs(FIXTURE);
  const byId = Object.fromEntries(entries.map((e: any) => [e.id, e]));

  it("reads both Proven-by forms, prose, pending and exempt", () => {
    expect(entries.map((e: any) => e.id)).toEqual(["EV-1", "S1", "F18", "KB-301", "KB-302", "D4"]);
    expect(byId["EV-1"].proven).toMatchObject({ state: "proven", tests: [{ file: "a/x.test.ts", title: "[BUG] EV-1 does a thing", id: "EV-1" }] });
    expect(byId.S1.proven.tests.map((t: any) => t.title)).toEqual(["[BUG] S1 first", "[BUG] S1 second"]);
    expect(byId.F18.proven).toMatchObject({ state: "none", tests: [] });
    expect(byId.D4.proven.state).toBe("none");
    expect(byId["KB-301"].proven).toMatchObject({ state: "pending", reason: "needs seam N3" });
    expect(byId["KB-302"].proven).toMatchObject({ state: "exempt", valid: true });
    expect(byId["EV-1"]).toMatchObject({ hasClass: true, classes: ["DATETIME", "ASYNC"], modules: ["events"], severity: "medium" });
    expect(byId.S1.secRefs).toEqual(["SEC-1"]);
    expect(byId["KB-302"].securityDefines).toEqual({ id: "SEC-301", rating: "medium" });
    expect(byId["EV-1"].where).toMatchObject([
      { file: "packages/api/src/dao/event.ts", line: "122", symbol: null },
      { file: "packages/api/src/dao/shared.ts", line: null, symbol: "daoSharedGenerateFullText" },
    ]);
  });

  it("--summary counts severity, proof, security, class and module", () => {
    const sum = summarize(entries);
    expect(sum.total).toBe(6);
    expect(sum.proof).toEqual(expect.arrayContaining([["no test yet", 2], ["proven", 2], ["pending", 1], ["exempt", 1]]));
    expect(sum.security).toEqual(expect.arrayContaining([["security", 2]]));
    expect(sum.module).toEqual(expect.arrayContaining([["events", 1]]));
  });

  it("rejects an unparseable Proven by and an exemption without owner decision", () => {
    expect(parseProvenBy("maybe later").state).toBe("invalid");
    expect(parseProvenBy("exempt – too hard").valid).toBe(false);
  });

  it("SEC parser reads only bug-test tokens and README ID lists (not plan case IDs)", () => {
    const sec = parseSecurity("### SEC-3 X\n- **Test:** D20, D21 `[BUG] IO-5`; D12 `[BUG] IO-1`. README S1, S2.\n");
    expect(sec[0].bugRefs.map((r: any) => r.id)).toEqual(["IO-5", "IO-1", "S1", "S2"]);
    expect(sec[0].testBugIds).toEqual(["IO-5", "IO-1"]);
  });

  it("scopes: ranges, ids, patterns, excludes, --wp alias and the test pattern", () => {
    const wp4 = scopeMatcher(SCOPES["r2-wp4"]);
    expect(["KB-401", "KB-419", "SEC-405", "CSV-6", "D4"].every((id) => wp4(id))).toBe(true);
    expect(["KB-4x", "KB-420", "KB-1", "F19", "CSV-5"].some((id) => wp4(id))).toBe(false);
    expect(scopeMatcher(SCOPES["r2-wp1"])("KB-1")).toBe(true);
    expect(scopeMatcher(SCOPES["r2-wp1"])("KB-101")).toBe(true);
    expect(scopeMatcher(SCOPES["r1-wp3"])("BD-13")).toBe(true);
    expect(scopeMatcher({ modules: ["events"] })("X-1", ["events"])).toBe(true);
    expect(wpScope("WP3")).toBe("r2-wp3");
    const re = new RegExp(scopeTestPattern(["r2-wp1"]));
    expect(re.test("[BUG] KB-1 login keeps the session")).toBe(true);
    expect(re.test("[BUG] KB-101 x")).toBe(true);
    expect(re.test("[BUG] KB-10 x")).toBe(false);
    expect(re.test("[BUG] S1 x")).toBe(false);
  });
});

describe("check-bugs with a report", () => {
  const vitestReport = (tests: { file: string; title: string; status: string; msg?: string }[]) => {
    const byFile = new Map<string, any[]>();
    for (const t of tests) {
      const list = byFile.get(t.file) ?? [];
      list.push({ title: t.title, fullName: `suite ${t.title}`, ancestorTitles: ["suite"], status: t.status, failureMessages: t.msg ? [t.msg] : [] });
      byFile.set(t.file, list);
    }
    const path = join(process.cwd(), `report-${Math.random().toString(36).slice(2)}.json`); // sandbox cwd
    writeFileSync(path, JSON.stringify({ testResults: [...byFile].map(([f, a]) => ({ name: join(REPO_ROOT, f), assertionResults: a })) }));
    return path;
  };
  const bugsFile = () => {
    const path = join(process.cwd(), `bugs-${Math.random().toString(36).slice(2)}.md`);
    writeFileSync(path, FIXTURE);
    return path;
  };
  const run = (report: string) => checkBugs({ reports: [report], scopes: [], modules: [], only: ["EV-1", "S1"], level: "default", bugs: bugsFile(), sec: "/nonexistent" });

  it("a Proven-by file that did not run is a warning (partial run); a missing title in a file that ran is an error", () => {
    const fail = "AssertionError: expected 1 to be 2";
    const partial = run(vitestReport([{ file: "a/x.test.ts", title: "[BUG] EV-1 does a thing", status: "failed", msg: fail }, { file: "a/x.test.ts", title: "[BUG] S1 first", status: "failed", msg: fail }]));
    expect(partial.errors.filter((e: string) => !e.includes("SEC-1"))).toEqual([]); // SEC-1 is not in the (absent) fixture security list
    expect(partial.warnings.some((w: string) => w.includes("test file not in the run") && w.includes("a/y.test.ts"))).toBe(true);
    const missing = run(vitestReport([{ file: "a/x.test.ts", title: "[BUG] EV-1 does a thing", status: "failed", msg: fail }, { file: "a/y.test.ts", title: "other", status: "passed" }]));
    expect(missing.errors.some((e: string) => e.includes("not found in the run") && e.includes("[BUG] S1 first"))).toBe(true);
  });

  it("a passing Proven-by test and a crash are errors", () => {
    const r = run(vitestReport([
      { file: "a/x.test.ts", title: "[BUG] EV-1 does a thing", status: "passed" },
      { file: "a/x.test.ts", title: "[BUG] S1 first", status: "failed", msg: "TypeError: x is undefined" },
      { file: "a/y.test.ts", title: "[BUG] S1 second", status: "failed", msg: "AssertionError: expected 1 to be 2" },
    ]));
    expect(r.errors.some((e: string) => e.startsWith("[BUG] test passes"))).toBe(true);
    expect(r.errors.some((e: string) => e.includes("must fail by assertion"))).toBe(true);
  });
});

describe("check-bugs on the real lists (no reports)", () => {
  // No pinned counts: the list changes whenever a bug is proven, found or fixed (policy §3.7).
  it("parses docs/known-bugs/: unique heading IDs, F19 moved to 'Decided as intended', every Proven by parses", () => {
    const { files } = loadKnownBugs(repoPath("docs/known-bugs"));
    const entries = files.flatMap((f: any) => parseKnownBugs(f.text).entries.map((e: any) => ({ ...e, file: f.name })));
    const ids = entries.map((e: any) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("F19");
    expect(entries.filter((e: any) => e.proven.state === "invalid")).toEqual([]);
    expect(entries.filter((e: any) => e.proven.state === "proven").length).toBeGreaterThan(0);
  });

  it("every entry sits in the file its **Module:** bullet names (one module → <module>.md, several → cross-cutting.md)", () => {
    const { files } = loadKnownBugs(repoPath("docs/known-bugs"));
    const entries = files.flatMap((f: any) => parseKnownBugs(f.text).entries.map((e: any) => ({ ...e, file: f.name })));
    expect(placementProblems(entries)).toEqual([]);
    expect(placementProblems([{ id: "KB-1", file: "events", modules: ["events", "tours"], hasModule: true }])[0]).toMatch(/cross-cutting\.md/);
    expect(placementProblems([{ id: "KB-1", file: "cross-cutting", modules: ["tours"], hasModule: true }])[0]).toMatch(/tours\.md/);
  });

  it("the SEC cross-check resolves every referenced bug ID (heading or README alias)", () => {
    const r = checkBugs({ reports: [], noReports: true, scopes: [], modules: [], only: null, level: "default" });
    expect(r.errors).toEqual([]);
  });
});

describe("repo-check helpers (read-only)", () => {
  it("reads repo files by absolute path although the cwd is the sandbox", () => {
    expect(process.cwd()).not.toBe(REPO_ROOT);
    expect(readRepoJson("package.json").scripts["test:all"]).toBe("node scripts/test/run-suite.mjs --all");
  });

  it("git config --get, Prettier config resolution and module resolution work without writing", async () => {
    expect(gitConfigGet("cm.repo-check.smoke.unset")).toBeNull();
    const cfg = await prettierConfigFor("packages/api/src/app.ts");
    expect(cfg === null || typeof cfg === "object").toBe(true);
    expect(resolvesFrom("express", "packages/api/src/app.ts")).toBe(true);
    expect(resolvesFrom("cm-package-that-does-not-exist", "packages/api/src/app.ts")).toBe(false);
  });

  it("ESLint runs programmatically on one file (no fix, no cache)", async () => {
    const [res] = await lintFiles(["packages/api/src/utils/isMainModule.ts"]);
    expect(res.filePath).toBe(repoPath("packages/api/src/utils/isMainModule.ts"));
    expect(Array.isArray(res.messages)).toBe(true);
    expect(res.messages.filter((m: { fatal?: boolean }) => m.fatal)).toEqual([]);
    expect(res.output).toBeUndefined();
  }, 60_000);
});
