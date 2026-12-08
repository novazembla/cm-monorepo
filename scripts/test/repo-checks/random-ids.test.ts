/**
 * Repo-check: new bugs and security issues carry a random ID (`KB-` / `SEC-` + 6 characters), so
 * branches never claim the same number. check-bugs, security-view and the bug scopes read the new
 * form next to the legacy numeric IDs; scripts/test/new-bug-id.mjs makes fresh ones; `--wp` is gone.
 * Fixture bug lists and reports are written only into the sandbox cwd.
 */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUG_IN_TITLE,
  ID_RE,
  checkBugs,
  parseArgs,
  parseKnownBugs,
  parseSecurity,
} from "../check-bugs.mjs";
import { generateSecurityList, securityProblems } from "../security-view.mjs";
import {
  SCOPES,
  onlyTestPattern,
  scopeMatcher,
  scopeTestPattern,
} from "../bug-scopes.mjs";
import { REPO_ROOT } from "./support";

const TITLE =
  "[BUG] KB-YH76TX a contributor cannot create a tour owned by another user (T-A16)";

const entry = (id: string, sec: string, title = TITLE) => `
### ${id} tourCreate takes the owner from the client
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **What the code does:** stores the owner the client sends.
- **What it should do:** the owner is the caller.
- **Where:** \`packages/api/src/nexus-graphql/types/nexusTypesTour.ts › tourCreate\`
- **Security:** ${sec} – high – a contributor creates tours in another user's name
- **Proven by:** \`a/tours.test.ts › ${title}\`
`;

const FIXTURE = `
## Tour API
${entry("KB-YH76TX", "SEC-4M9QRA")}
### KB-12 A legacy entry
- **Severity:** low
- **Class:** LOGIC
- **Module:** tours
- **What the code does:** x.
- **What it should do:** y.
- **Where:** \`packages/api/src/a.ts › f\`
- **Security:** see SEC-4M9QRA (main entry KB-YH76TX): same cause
- **Proven by:** no test yet
`;

const asId = (e: { id: string }) => e.id;

describe("random IDs", () => {
  it("check-bugs reads KB-YH76TX in headings and [BUG] titles, with the terminator rule", () => {
    expect(ID_RE.test("KB-YH76TX")).toBe(true);
    expect(ID_RE.test("KB-12345")).toBe(true);
    expect(ID_RE.test("KB-YH76T")).toBe(false);
    expect(ID_RE.test("KB-YH76TXA")).toBe(false);
    expect(BUG_IN_TITLE.exec(TITLE)?.[1]).toBe("KB-YH76TX");
    expect(BUG_IN_TITLE.exec("[BUG] KB-YH76TXx title")).toBeNull();
    expect(BUG_IN_TITLE.exec("[BUG] KB-YH76TX-2 title")).toBeNull();
    expect(BUG_IN_TITLE.exec("[BUG] KB-10101 title")?.[1]).toBe("KB-10101");
    expect(BUG_IN_TITLE.exec("[BUG] S4 title")?.[1]).toBe("S4");
    const { entries } = parseKnownBugs(FIXTURE);
    expect(entries.map(asId)).toEqual(["KB-YH76TX", "KB-12"]);
  });

  it("check-bugs reads SEC-4M9QRA in the Security bullet, in 'see' references and in the security list", () => {
    const { entries } = parseKnownBugs(FIXTURE);
    expect(entries[0].securityDefines).toEqual({
      id: "SEC-4M9QRA",
      rating: "high",
    });
    expect(entries[0].secRefs).toEqual(["SEC-4M9QRA"]);
    expect(entries[1].secRefs).toEqual(["SEC-4M9QRA"]);
    const sec = parseSecurity(
      "## High\n\n### SEC-4M9QRA tourCreate\n- **Test:** 1 failing `[BUG] KB-YH76TX` test\n"
    );
    expect(sec.map(asId)).toEqual(["SEC-4M9QRA"]);
    expect(sec[0].testBugIds).toEqual(["KB-YH76TX"]);
  });

  it("check-bugs proves KB-YH76TX with SEC-4M9QRA from a report, without errors", () => {
    const sandbox = process.cwd();
    const tag = Math.random().toString(36).slice(2);
    const report = join(sandbox, `report-${tag}.json`);
    writeFileSync(
      report,
      JSON.stringify({
        testResults: [
          {
            name: join(REPO_ROOT, "a/tours.test.ts"),
            assertionResults: [
              {
                title: TITLE,
                fullName: `suite ${TITLE}`,
                ancestorTitles: ["suite"],
                status: "failed",
                failureMessages: ["AssertionError: expected 3 to be 2"],
              },
            ],
          },
        ],
      })
    );
    const bugs = join(sandbox, `bugs-${tag}.md`);
    writeFileSync(bugs, FIXTURE);
    const r = checkBugs({
      reports: [report],
      scopes: [],
      modules: [],
      only: ["KB-YH76TX"],
      level: "strict",
      bugs,
      sec: "/nonexistent",
    });
    expect(r.errors).toEqual([]);
    expect(r.scopedEntries.map(asId)).toEqual(["KB-YH76TX"]);
  });

  it("security-view defines SEC-4M9QRA and sorts mixed IDs with legacy numbers first", () => {
    expect(securityProblems(FIXTURE)).toEqual([]);
    const list = generateSecurityList(FIXTURE);
    expect(list).toContain(
      "### SEC-4M9QRA tourCreate takes the owner from the client"
    );
    expect(list).toContain("- **Bug entry:** KB-YH76TX (also: KB-12)");
    const mixed =
      entry("KB-YH76TX", "SEC-4M9QRA") +
      entry("KB-ZZ22AA", "SEC-AB23CD") +
      entry("KB-101", "SEC-101") +
      entry("KB-9", "SEC-9");
    const order = [
      ...generateSecurityList(`## Area\n${mixed}`).matchAll(/^### (SEC-\S+)/gm),
    ].map((m) => m[1]);
    expect(order).toEqual(["SEC-9", "SEC-101", "SEC-4M9QRA", "SEC-AB23CD"]);
  });

  it("security-view reports an undefined new-form reference and a duplicate definition", () => {
    const undefinedRef = `## A\n${entry("KB-YH76TX", "see SEC-4M9QRA (main entry KB-ZZ22AA)")}`;
    expect(securityProblems(undefinedRef).join("\n")).toContain("SEC-4M9QRA");
    const twice = `## A\n${entry("KB-YH76TX", "SEC-4M9QRA")}${entry("KB-ZZ22AA", "SEC-4M9QRA")}`;
    expect(securityProblems(twice).join("\n")).toContain(
      "SEC-4M9QRA is defined twice"
    );
  });

  it("scopes and --only: legacy IDs still match, a new ID selects itself", () => {
    expect(scopeMatcher(SCOPES["r2-wp4"])("KB-401")).toBe(true);
    expect(scopeMatcher(SCOPES["r2-wp4"])("KB-YH76TX")).toBe(false);
    const pattern = scopeTestPattern(["tours-wp1"]);
    if (pattern === null) throw new Error("no pattern for tours-wp1");
    expect(new RegExp(pattern).test("[BUG] KB-YH76TX x")).toBe(false);
    expect(parseArgs(["--only", "KB-YH76TX,SEC-4M9QRA"]).only).toEqual([
      "KB-YH76TX",
      "SEC-4M9QRA",
    ]);
  });

  it("--wp is rejected with a hint to --only", () => {
    expect(() => parseArgs(["--wp", "WP1"])).toThrow(/--only <IDs>/);
    const r = spawnSync(
      process.execPath,
      [join(REPO_ROOT, "scripts/test/run-suite.mjs"), "--bugs", "--wp", "WP1"],
      { encoding: "utf8" }
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/--wp.*--only <IDs>/);
  });
});

describe("new-bug-id generator", () => {
  it("makes IDs of the right format: alphabet, length, at least one letter", async () => {
    const m = await import("../new-bug-id.mjs");
    expect(m.ID_ALPHABET).toBe("23456789ABCDEFGHJKMNPQRSTUVWXYZ");
    for (const prefix of ["KB", "SEC"]) {
      for (let i = 0; i < 300; i += 1) {
        const id = m.newId(prefix);
        expect(id).toMatch(
          new RegExp(`^${prefix}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$`)
        );
        expect(id.slice(prefix.length + 1)).toMatch(/[A-Z]/);
        expect(m.isNewId(id)).toBe(true);
      }
    }
    expect(m.isNewId("KB-123456")).toBe(false);
    expect(m.isNewId("KB-1H76TX")).toBe(false);
    expect(m.isNewId("KB-YH76TXx")).toBe(false);
    expect(m.isNewId("SEC-4M9QRA")).toBe(true);
  });

  it("never returns an all-digit code, even when the random source yields digits", async () => {
    const m = await import("../new-bug-id.mjs");
    const digits = [0, 1, 2, 3, 4, 5]; // "234567"
    const letters = [8, 9, 10, 11, 12, 13]; // "ABCDEF"
    const seq = [...digits, ...letters];
    let i = 0;
    expect(m.newId("KB", () => seq[i++])).toBe("KB-ABCDEF");
  });

  it("skips IDs that already exist and repeats within one output", async () => {
    const m = await import("../new-bug-id.mjs");
    const idx = (code: string) =>
      [...code].map((c) => m.ID_ALPHABET.indexOf(c));
    const seq = [
      ...idx("YH76TX"), // taken
      ...idx("4M9QRA"), // fine
      ...idx("4M9QRA"), // duplicate within the output
      ...idx("BCD234"),
    ];
    let i = 0;
    const ids = m.freshIds({
      prefix: "KB",
      count: 2,
      isTaken: (id: string) => id === "KB-YH76TX",
      random: () => seq[i++],
    });
    expect(ids).toEqual(["KB-4M9QRA", "KB-BCD234"]);
  });

  it("the default check finds an ID that occurs in a tracked file", async () => {
    const m = await import("../new-bug-id.mjs");
    expect(m.occursInTrackedFiles("[BUG] KB-10101")).toBe(true);
    // built from parts so this file does not contain it
    expect(m.occursInTrackedFiles(["KB", "ZZZ", "ZZZ"].join("-"))).toBe(false);
  });

  it("the command prints --count fresh IDs, SEC ones with --sec", () => {
    const script = join(REPO_ROOT, "scripts/test/new-bug-id.mjs");
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], {
        cwd: REPO_ROOT,
        encoding: "utf8",
      });
    const kb = run("--count", "3");
    expect(kb.status).toBe(0);
    const kbLines = kb.stdout.trim().split("\n");
    expect(kbLines).toHaveLength(3);
    expect(new Set(kbLines).size).toBe(3);
    for (const l of kbLines) expect(l).toMatch(/^KB-[2-9A-HJKMNP-Z]{6}$/);
    const sec = run("--sec");
    expect(sec.stdout.trim()).toMatch(/^SEC-[2-9A-HJKMNP-Z]{6}$/);
    expect(run("--count", "0").status).not.toBe(0);
  });
});

describe("--only test selection", () => {
  it("builds a [BUG] title pattern from the listed IDs with the terminator rule", () => {
    const pattern = onlyTestPattern(["KB-YH76TX", "S4"]);
    if (pattern === null) throw new Error("no pattern");
    const re = new RegExp(pattern);
    expect(re.test("[BUG] KB-YH76TX a title")).toBe(true);
    expect(re.test("[BUG] S4 a title")).toBe(true);
    expect(re.test("[BUG] KB-YH76TXx a title")).toBe(false);
    expect(re.test("[BUG] KB-YH76TX-2 a title")).toBe(false);
    expect(re.test("[BUG] KB-4M9QRA a title")).toBe(false);
    expect(onlyTestPattern([])).toBeNull();
  });
});

describe("SEC ID terminator rule", () => {
  const refs = (text: string) =>
    parseKnownBugs(`## A\n\n### KB-12 t\n- **Security:** ${text}\n`).entries[0]
      .secRefs;

  it("a malformed SEC reference is not read as a shorter ID", () => {
    for (const bad of [
      "see SEC-4M9QRAx (main entry KB-1)",
      "see SEC-4M9QR (typo)",
      "see SEC-4M9QRA-2 (main entry KB-1)",
      "see SEC-12AB (main entry KB-1)",
    ])
      expect(refs(bad)).toEqual([]);
  });

  it("legacy and new references followed by punctuation still match", () => {
    expect(refs("see SEC-12) and SEC-13, SEC-14.")).toEqual([
      "SEC-12",
      "SEC-13",
      "SEC-14",
    ]);
    expect(refs("see SEC-4M9QRA, SEC-AB23CD)")).toEqual([
      "SEC-4M9QRA",
      "SEC-AB23CD",
    ]);
    expect(
      securityProblems("## A\n### KB-1 t\n- **Security:** SEC-12 – high – x\n")
    ).toEqual([]);
  });
});

describe("check-bugs --only typos", () => {
  it("warns when an --only ID matches no entry and no [BUG] test", () => {
    const sandbox = process.cwd();
    const tag = Math.random().toString(36).slice(2);
    const bugs = join(sandbox, `bugs-${tag}.md`);
    writeFileSync(bugs, FIXTURE);
    const r = checkBugs({
      reports: [],
      scopes: [],
      modules: [],
      only: ["KB-YH76TX", "KB-ZZ22AA"],
      level: "default",
      bugs,
      sec: "/nonexistent",
    });
    const w = r.warnings.filter((x: string) => x.includes("--only"));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("KB-ZZ22AA");
    expect(w[0]).not.toContain("KB-YH76TX");
  });
});

describe("run-suite run id with --only", () => {
  it("is not the shared default, so parallel --only runs do not clash", async () => {
    const m = await import("../bug-scopes.mjs");
    expect(m.onlyRunId(["KB-YH76TX", "S4"])).toBe("bugs-only-KB-YH76TX+S4");
    expect(m.onlyRunId(["KB-YH76TX", "S4"])).not.toBe("bugs");
    const long = Array.from({ length: 30 }, (_, i) => `KB-AB${i}CDE`);
    const id = m.onlyRunId(long);
    expect(id.length).toBeLessThan(60);
    expect(id).toMatch(/^bugs-only-[\w.+-]+$/);
    expect(m.onlyRunId(long)).toBe(id);
  });
});
