/**
 * Repo-check smoke (round-two WP0): the check-bugs parser on fixtures and on the real
 * docs/known-bugs/ folder, plus the read-only repo helpers. Writes nothing.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseKnownBugs,
  parseProvenBy,
  parseSecurity,
  checkBugs,
  summarize,
  renderSummary,
  parsePatternCatalogue,
  patternCatalogueProblems,
  parseArgs,
} from "../check-bugs.mjs";
import {
  SCOPES,
  scopeMatcher,
  scopeTestPattern,
  wpScope,
} from "../bug-scopes.mjs";
import { loadKnownBugs, placementProblems } from "../known-bugs-files.mjs";
import {
  REPO_ROOT,
  formatSnippet,
  gitConfigGet,
  lintFiles,
  readRepoJson,
  repoPath,
  resolvesFrom,
} from "./support";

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

/** An entry of a parsed known-bugs list, as far as these tests read it. */
type BugEntry = {
  id: string;
  proven: { state: string; tests: { title: string }[] };
  [k: string]: unknown;
};

describe("check-bugs parser", () => {
  const { entries } = parseKnownBugs(FIXTURE);
  const byId = Object.fromEntries(entries.map((e: BugEntry) => [e.id, e]));

  it("reads both Proven-by forms, prose, pending and exempt", () => {
    expect(entries.map((e: BugEntry) => e.id)).toEqual([
      "EV-1",
      "S1",
      "F18",
      "KB-301",
      "KB-302",
      "D4",
    ]);
    expect(byId["EV-1"].proven).toMatchObject({
      state: "proven",
      tests: [
        { file: "a/x.test.ts", title: "[BUG] EV-1 does a thing", id: "EV-1" },
      ],
    });
    expect(byId.S1.proven.tests.map((t: { title: string }) => t.title)).toEqual(
      ["[BUG] S1 first", "[BUG] S1 second"]
    );
    expect(byId.F18.proven).toMatchObject({ state: "none", tests: [] });
    expect(byId.D4.proven.state).toBe("none");
    expect(byId["KB-301"].proven).toMatchObject({
      state: "pending",
      reason: "needs seam N3",
    });
    expect(byId["KB-302"].proven).toMatchObject({
      state: "exempt",
      valid: true,
    });
    expect(byId["EV-1"]).toMatchObject({
      hasClass: true,
      classes: ["DATETIME", "ASYNC"],
      modules: ["events"],
      severity: "medium",
    });
    expect(byId.S1.secRefs).toEqual(["SEC-1"]);
    expect(byId["KB-302"].securityDefines).toEqual({
      id: "SEC-301",
      rating: "medium",
    });
    expect(byId["EV-1"].where).toMatchObject([
      { file: "packages/api/src/dao/event.ts", line: "122", symbol: null },
      {
        file: "packages/api/src/dao/shared.ts",
        line: null,
        symbol: "daoSharedGenerateFullText",
      },
    ]);
  });

  it("--summary counts severity, proof, security, class and module", () => {
    const sum = summarize(entries);
    expect(sum.total).toBe(6);
    expect(sum.proof).toEqual(
      expect.arrayContaining([
        ["no test yet", 2],
        ["proven", 2],
        ["pending", 1],
        ["exempt", 1],
      ])
    );
    expect(sum.security).toEqual(expect.arrayContaining([["security", 2]]));
    expect(sum.module).toEqual(expect.arrayContaining([["events", 1]]));
  });

  it("rejects an unparseable Proven by and an exemption without owner decision", () => {
    expect(parseProvenBy("maybe later").state).toBe("invalid");
    expect(parseProvenBy("exempt – too hard").valid).toBe(false);
  });

  it("SEC parser reads only bug-test tokens and README ID lists (not plan case IDs)", () => {
    const sec = parseSecurity(
      "### SEC-3 X\n- **Test:** D20, D21 `[BUG] IO-5`; D12 `[BUG] IO-1`. README S1, S2.\n"
    );
    expect(sec[0].bugRefs.map((r: { id: string }) => r.id)).toEqual([
      "IO-5",
      "IO-1",
      "S1",
      "S2",
    ]);
    expect(sec[0].testBugIds).toEqual(["IO-5", "IO-1"]);
  });

  it("scopes: ranges, ids, patterns, excludes, --wp alias and the test pattern", () => {
    const wp4 = scopeMatcher(SCOPES["r2-wp4"]);
    expect(
      ["KB-401", "KB-419", "SEC-405", "CSV-6", "D4"].every((id) => wp4(id))
    ).toBe(true);
    expect(
      ["KB-4x", "KB-420", "KB-1", "F19", "CSV-5"].some((id) => wp4(id))
    ).toBe(false);
    expect(scopeMatcher(SCOPES["r2-wp1"])("KB-1")).toBe(true);
    expect(scopeMatcher(SCOPES["r2-wp1"])("KB-101")).toBe(true);
    expect(scopeMatcher(SCOPES["r1-wp3"])("BD-13")).toBe(true);
    expect(scopeMatcher({ modules: ["events"] })("X-1", ["events"])).toBe(true);
    expect(wpScope("WP1")).toBe("lint-recommended-wp1");
    const deps0 = scopeMatcher(SCOPES["admin-deps-wp0"]);
    expect(
      ["KB-17001", "KB-18219", "SEC-18301", "KB-18319"].every((id) => deps0(id))
    ).toBe(true);
    expect(["KB-17020", "KB-17101", "KB-18320"].some((id) => deps0(id))).toBe(
      false
    );
    const chakra3 = scopeMatcher(SCOPES["chakra-wp3"]);
    expect(
      ["KB-16101", "KB-16119", "SEC-16101", "A11", "KB-10403"].every((id) =>
        chakra3(id)
      )
    ).toBe(true);
    expect(
      ["KB-16120", "KB-16001", "A1", "KB-10404"].some((id) => chakra3(id))
    ).toBe(false);
    const users2 = scopeMatcher(SCOPES["users-wp2"]);
    expect(
      ["KB-10801", "KB-10819", "SEC-10801"].every((id) => users2(id))
    ).toBe(true);
    expect(["KB-10820", "KB-10701"].some((id) => users2(id))).toBe(false);
    const admin1 = scopeMatcher(SCOPES["admin-wp1"]);
    expect(
      ["KB-11501", "KB-11519", "SEC-11501", "KB-10412"].every((id) =>
        admin1(id)
      )
    ).toBe(true);
    expect(["KB-11520", "KB-11401", "KB-10411"].some((id) => admin1(id))).toBe(
      false
    );
    const api1 = scopeMatcher(SCOPES["api-wp1"]);
    expect(
      ["KB-12401", "KB-12419", "SEC-12401", "S5"].every((id) => api1(id))
    ).toBe(true);
    expect(["KB-12420", "KB-12301", "KB-11501"].some((id) => api1(id))).toBe(
      false
    );
    const tours2 = scopeMatcher(SCOPES["tours-wp2"]);
    expect(
      ["KB-10201", "KB-10219", "SEC-10201", "KB-812", "KB-813", "KB-802"].every(
        (id) => tours2(id)
      )
    ).toBe(true);
    expect(
      ["KB-10220", "KB-10101", "KB-1020", "KB-201"].some((id) => tours2(id))
    ).toBe(false);
    const users6 = scopeMatcher(SCOPES["users-wp6"]);
    expect(
      ["KB-11201", "KB-11001", "KB-11002", "KB-11004"].every((id) => users6(id))
    ).toBe(true);
    expect(["KB-11003", "KB-11101"].some((id) => users6(id))).toBe(false);
    const loc7 = scopeMatcher(SCOPES["loc-wp7"]);
    expect(
      ["KB-9701", "KB-9719", "SEC-9703", "D3", "KB-814"].every((id) => loc7(id))
    ).toBe(true);
    expect(
      ["KB-9101", "KB-9102", "KB-9501", "KB-701", "KB-9720"].some((id) =>
        loc7(id)
      )
    ).toBe(false);
    const re = new RegExp(scopeTestPattern(["r2-wp1"]) ?? "");
    expect(re.test("[BUG] KB-1 login keeps the session")).toBe(true);
    expect(re.test("[BUG] KB-101 x")).toBe(true);
    expect(re.test("[BUG] KB-10 x")).toBe(false);
    expect(re.test("[BUG] S1 x")).toBe(false);
  });
});

describe("check-bugs with a report", () => {
  const vitestReport = (
    tests: { file: string; title: string; status: string; msg?: string }[]
  ) => {
    const byFile = new Map<string, Record<string, unknown>[]>();
    for (const t of tests) {
      const list = byFile.get(t.file) ?? [];
      list.push({
        title: t.title,
        fullName: `suite ${t.title}`,
        ancestorTitles: ["suite"],
        status: t.status,
        failureMessages: t.msg ? [t.msg] : [],
      });
      byFile.set(t.file, list);
    }
    const path = join(
      process.cwd(),
      `report-${Math.random().toString(36).slice(2)}.json`
    ); // sandbox cwd
    writeFileSync(
      path,
      JSON.stringify({
        testResults: [...byFile].map(([f, a]) => ({
          name: join(REPO_ROOT, f),
          assertionResults: a,
        })),
      })
    );
    return path;
  };
  const bugsFile = () => {
    const path = join(
      process.cwd(),
      `bugs-${Math.random().toString(36).slice(2)}.md`
    );
    writeFileSync(path, FIXTURE);
    return path;
  };
  const run = (report: string) =>
    checkBugs({
      reports: [report],
      scopes: [],
      modules: [],
      only: ["EV-1", "S1"],
      level: "default",
      bugs: bugsFile(),
      sec: "/nonexistent",
    });

  it("a Proven-by file that did not run is a warning (partial run); a missing title in a file that ran is an error", () => {
    const fail = "AssertionError: expected 1 to be 2";
    const partial = run(
      vitestReport([
        {
          file: "a/x.test.ts",
          title: "[BUG] EV-1 does a thing",
          status: "failed",
          msg: fail,
        },
        {
          file: "a/x.test.ts",
          title: "[BUG] S1 first",
          status: "failed",
          msg: fail,
        },
      ])
    );
    expect(partial.errors.filter((e: string) => !e.includes("SEC-1"))).toEqual(
      []
    ); // SEC-1 is not in the (absent) fixture security list
    expect(
      partial.warnings.some(
        (w: string) =>
          w.includes("test file not in the run") && w.includes("a/y.test.ts")
      )
    ).toBe(true);
    const missing = run(
      vitestReport([
        {
          file: "a/x.test.ts",
          title: "[BUG] EV-1 does a thing",
          status: "failed",
          msg: fail,
        },
        { file: "a/y.test.ts", title: "other", status: "passed" },
      ])
    );
    expect(
      missing.errors.some(
        (e: string) =>
          e.includes("not found in the run") && e.includes("[BUG] S1 first")
      )
    ).toBe(true);
  });

  it("a passing Proven-by test and a crash are errors", () => {
    const r = run(
      vitestReport([
        {
          file: "a/x.test.ts",
          title: "[BUG] EV-1 does a thing",
          status: "passed",
        },
        {
          file: "a/x.test.ts",
          title: "[BUG] S1 first",
          status: "failed",
          msg: "TypeError: x is undefined",
        },
        {
          file: "a/y.test.ts",
          title: "[BUG] S1 second",
          status: "failed",
          msg: "AssertionError: expected 1 to be 2",
        },
      ])
    );
    expect(
      r.errors.some((e: string) => e.startsWith("[BUG] test passes"))
    ).toBe(true);
    expect(
      r.errors.some((e: string) => e.includes("must fail by assertion"))
    ).toBe(true);
  });
});

const PATTERN_FIXTURE = `
## Area one

### KB-901 Two patterns
- **Severity:** low
- **Module:** events
- **Pattern:** \`raw-date-parse\`, \`missing-owner-check\`
- **Where:** \`packages/api/src/dao/event.ts\` › \`daoEventUpdate\`
- **Proven by:** no test yet

### KB-902 One pattern
- **Severity:** low
- **Module:** tours
- **Pattern:** \`missing-owner-check\`
- **Proven by:** pending – needs a seam

### KB-903 No pattern
- **Severity:** medium
- **Module:** tours
- **Proven by:** no test yet

## Patterns

| Pattern | What goes wrong | Code (every copy) | Generic fix |
| --- | --- | --- | --- |
| \`raw-date-parse\` | dates parsed without a zone | \`a.ts\` › \`f\` \\| \`b.ts\` › \`g\` | one shared parser |
| \`missing-owner-check\` | no ownership check | \`dao/*.ts\` › update | a shared guard |
| \`never-used\` | nobody names it | \`c.ts\` | n/a |

## Owner questions

| Q | Answer |
| --- | --- |
| a | b |
`;

describe("check-bugs patterns", () => {
  const writeFixture = (text: string) => {
    const path = join(
      process.cwd(),
      `bugs-${Math.random().toString(36).slice(2)}.md`
    ); // sandbox cwd
    writeFileSync(path, text);
    return path;
  };
  const check = (text: string, extra: Record<string, unknown> = {}) =>
    checkBugs({
      reports: [],
      noReports: true,
      scopes: [],
      modules: [],
      only: null,
      level: "default",
      bugs: writeFixture(text),
      sec: "/nonexistent",
      ...extra,
    });
  // matches pattern messages only (not a run id or path that happens to contain "pattern")
  const isPatternMsg = (m: string) =>
    /\*\*Pattern:\*\*|pattern catalogue|--pattern/.test(m);
  const patternErrors = (r: { errors: string[] }) =>
    r.errors.filter(isPatternMsg);

  it("parses the **Pattern:** bullet without disturbing the other bullets", () => {
    const byId = Object.fromEntries(
      parseKnownBugs(PATTERN_FIXTURE).entries.map((e: BugEntry) => [e.id, e])
    );
    expect(byId["KB-901"]).toMatchObject({
      hasPattern: true,
      patterns: ["raw-date-parse", "missing-owner-check"],
      patternProblems: [],
      modules: ["events"],
      severity: "low",
    });
    expect(byId["KB-901"].where).toMatchObject([
      { file: "packages/api/src/dao/event.ts", symbol: "daoEventUpdate" },
    ]);
    expect(byId["KB-901"].proven.state).toBe("none");
    expect(byId["KB-902"]).toMatchObject({
      hasPattern: true,
      patterns: ["missing-owner-check"],
    });
    expect(byId["KB-902"].proven).toMatchObject({
      state: "pending",
      reason: "needs a seam",
    });
    expect(byId["KB-903"]).toMatchObject({ hasPattern: false, patterns: [] });
  });

  it("parses the ## Patterns catalogue (escaped pipes, section ends at the next ## heading)", () => {
    const cat = parsePatternCatalogue(PATTERN_FIXTURE);
    expect(cat.map((p: { slug: string }) => p.slug)).toEqual([
      "raw-date-parse",
      "missing-owner-check",
      "never-used",
    ]);
    expect(cat[0]).toMatchObject({
      what: "dates parsed without a zone",
      code: "`a.ts` › `f` \\| `b.ts` › `g`",
      fix: "one shared parser",
    });
    expect(typeof cat[0].line).toBe("number");
    expect(patternCatalogueProblems(PATTERN_FIXTURE)).toEqual([]);
    expect(
      parsePatternCatalogue("## Area\n\n### KB-1 x\n- **Severity:** low\n")
    ).toEqual([]);
  });

  it("a valid list has no pattern errors and warns once for a catalogue slug no entry uses", () => {
    const r = check(PATTERN_FIXTURE);
    expect(patternErrors(r)).toEqual([]);
    expect(
      r.warnings.filter((w: string) => w.includes("used by no entry"))
    ).toEqual(["pattern catalogue: `never-used` is used by no entry"]);
    // single-member patterns are fine
    expect(r.warnings.some((w: string) => w.includes("raw-date-parse"))).toBe(
      false
    );
  });

  it("no catalogue and no Pattern bullets: no pattern errors or warnings", () => {
    const text = PATTERN_FIXTURE.replace(
      /^- \*\*Pattern:\*\*.*\n/gm,
      ""
    ).replace(/## Patterns[\s\S]*?(?=## Owner questions)/, "");
    const r = check(text);
    expect(patternErrors(r)).toEqual([]);
    expect(r.warnings.filter(isPatternMsg)).toEqual([]);
  });

  it("errors: unknown slug, malformed slug, empty bullet", () => {
    const text = PATTERN_FIXTURE.replace(
      "- **Pattern:** `missing-owner-check`\n",
      "- **Pattern:** `not-catalogued`, Bad_Slug\n"
    ).replace(
      "- **Severity:** medium\n",
      "- **Severity:** medium\n- **Pattern:**\n"
    );
    const errs = patternErrors(check(text));
    expect(
      errs.some(
        (e: string) =>
          e.startsWith("KB-902:") &&
          e.includes("`not-catalogued` is not in the pattern catalogue")
      )
    ).toBe(true);
    expect(
      errs.some(
        (e: string) =>
          e.startsWith("KB-902:") &&
          e.includes('malformed **Pattern:** slug "Bad_Slug"')
      )
    ).toBe(true);
    expect(
      errs.some(
        (e: string) =>
          e.startsWith("KB-903:") && e.includes("empty **Pattern:** bullet")
      )
    ).toBe(true);
    expect(errs.some((e: string) => e.startsWith("KB-901:"))).toBe(false);
  });

  it("errors: duplicate catalogue slug, wrong cell count, unbackticked or non-kebab slug", () => {
    const text = PATTERN_FIXTURE.replace(
      "| `never-used` | nobody names it | `c.ts` | n/a |",
      [
        "| `never-used` | nobody names it | `c.ts` | n/a |",
        "| `never-used` | again | `d.ts` | n/a |",
        "| `short-row` | two | cells |",
        "| plain-slug | a | b | c |",
        "| `Not_Kebab` | a | b | c |",
      ].join("\n")
    );
    const errs = patternErrors(check(text));
    expect(errs).toEqual(
      expect.arrayContaining(["pattern catalogue: duplicate slug `never-used`"])
    );
    expect(
      errs.some(
        (e: string) =>
          e.includes("expected 4 cells, got 3") && e.includes("short-row")
      )
    ).toBe(true);
    expect(
      errs.some((e: string) => e.includes('malformed slug "plain-slug"'))
    ).toBe(true);
    expect(
      errs.some((e: string) => e.includes('malformed slug "`Not_Kebab`"'))
    ).toBe(true);
  });

  it("--pattern filters entries (repeatable = union, intersection with --module) and warns for an unknown slug", () => {
    expect(parseArgs(["--pattern", "a", "--pattern", "b"]).patterns).toEqual([
      "a",
      "b",
    ]);
    const ids = (r: { scopedEntries: BugEntry[] }) =>
      r.scopedEntries.map((e: BugEntry) => e.id);
    expect(
      ids(check(PATTERN_FIXTURE, { patterns: ["missing-owner-check"] }))
    ).toEqual(["KB-901", "KB-902"]);
    expect(
      ids(check(PATTERN_FIXTURE, { patterns: ["raw-date-parse"] }))
    ).toEqual(["KB-901"]);
    expect(
      ids(
        check(PATTERN_FIXTURE, {
          patterns: ["raw-date-parse", "missing-owner-check"],
        })
      )
    ).toEqual(["KB-901", "KB-902"]);
    expect(
      ids(
        check(PATTERN_FIXTURE, {
          patterns: ["missing-owner-check"],
          modules: ["tours"],
        })
      )
    ).toEqual(["KB-902"]);
    const unknown = check(PATTERN_FIXTURE, { patterns: ["no-such-pattern"] });
    expect(ids(unknown)).toEqual([]);
    expect(
      unknown.warnings.some((w: string) =>
        w.includes(
          "--pattern: `no-such-pattern` is not in the pattern catalogue"
        )
      )
    ).toBe(true);
  });

  it("--summary counts by pattern, with (no pattern) for entries without one", () => {
    const sum = summarize(parseKnownBugs(PATTERN_FIXTURE).entries);
    expect(sum.pattern).toEqual([
      ["missing-owner-check", 2],
      ["(no pattern)", 1],
      ["raw-date-parse", 1],
    ]);
    expect(renderSummary(sum)).toContain(
      "- By pattern: missing-owner-check 2, (no pattern) 1, raw-date-parse 1"
    );
  });
});

describe("check-bugs on the real lists (no reports)", () => {
  // No pinned counts: the list changes whenever a bug is proven, found or fixed (policy §3.7).
  it("parses docs/known-bugs/: unique heading IDs, F19 moved to 'Decided as intended', every Proven by parses", () => {
    const { files } = loadKnownBugs(repoPath("docs/known-bugs"));
    const entries = files.flatMap((f: { text: string; name: string }) =>
      parseKnownBugs(f.text).entries.map((e: BugEntry) => ({
        ...e,
        file: f.name,
      }))
    );
    const ids = entries.map((e: BugEntry) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("F19");
    expect(
      entries.filter((e: BugEntry) => e.proven.state === "invalid")
    ).toEqual([]);
    // the real module files were read, so the checks above did not run on nothing; the lists themselves may be empty
    expect(files.length).toBeGreaterThan(0);
  });

  it("every entry sits in the file its **Module:** bullet names (one module → <module>.md, several → cross-cutting.md)", () => {
    const { files } = loadKnownBugs(repoPath("docs/known-bugs"));
    const entries = files.flatMap((f: { text: string; name: string }) =>
      parseKnownBugs(f.text).entries.map((e: BugEntry) => ({
        ...e,
        file: f.name,
      }))
    );
    expect(placementProblems(entries)).toEqual([]);
    expect(
      placementProblems([
        {
          id: "KB-1",
          file: "events",
          modules: ["events", "tours"],
          hasModule: true,
        },
      ])[0]
    ).toMatch(/cross-cutting\.md/);
    expect(
      placementProblems([
        {
          id: "KB-1",
          file: "cross-cutting",
          modules: ["tours"],
          hasModule: true,
        },
      ])[0]
    ).toMatch(/tours\.md/);
  });

  it("the SEC cross-check resolves every referenced bug ID (heading or README alias)", () => {
    const r = checkBugs({
      reports: [],
      noReports: true,
      scopes: [],
      modules: [],
      only: null,
      level: "default",
    });
    expect(r.errors).toEqual([]);
  });
});

describe("repo-check helpers (read-only)", () => {
  it("reads repo files by absolute path although the cwd is the sandbox", () => {
    expect(process.cwd()).not.toBe(REPO_ROOT);
    expect(
      readRepoJson<{ scripts: Record<string, string> }>("package.json").scripts[
        "test:all"
      ]
    ).toBe("node scripts/test/run-suite.mjs --all");
  });

  it("git config --get, the Biome formatter and module resolution work without writing", () => {
    expect(gitConfigGet("cm.repo-check.smoke.unset")).toBeNull();
    expect(
      typeof formatSnippet("const a = 'x'\n", "packages/api/src/app.ts")
    ).toBe("string");
    expect(resolvesFrom("express", "packages/api/src/app.ts")).toBe(true);
    expect(
      resolvesFrom("cm-package-that-does-not-exist", "packages/api/src/app.ts")
    ).toBe(false);
  });

  it("Biome lints one file without writing it", () => {
    const file = "packages/api/src/utils/isMainModule.ts";
    const before = createHash("sha256")
      .update(readFileSync(repoPath(file)))
      .digest("hex");
    const {
      results: [res],
    } = lintFiles([file]);
    expect(res.filePath).toBe(repoPath(file));
    expect(Array.isArray(res.messages)).toBe(true);
    expect(res.messages.filter((m) => m.fatal)).toEqual([]);
    expect(
      createHash("sha256")
        .update(readFileSync(repoPath(file)))
        .digest("hex")
    ).toBe(before);
  }, 60_000);
});
