/**
 * Repo-check: check-bugs, security-view and the bug scopes accept five-digit IDs (the tours
 * round's blocks KB-10n01…10n19 / SEC-10n01…10n19). Fixture bug list and report are written
 * only into the sandbox cwd.
 */
import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error – plain .mjs module without types
import {
  BUG_IN_TITLE,
  ID_RE,
  checkBugs,
  parseKnownBugs,
} from "../check-bugs.mjs";
// @ts-expect-error – plain .mjs module without types
import { generateSecurityList, securityProblems } from "../security-view.mjs";
import { SCOPES, scopeMatcher, scopeTestPattern } from "../bug-scopes.mjs";
import { REPO_ROOT } from "./support";

const TITLE =
  "[BUG] KB-10101 a contributor cannot create a tour owned by another user (T-A16)";

const FIXTURE = `
## Tour API

### KB-10101 tourCreate takes the owner from the client
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **What the code does:** stores the owner the client sends.
- **What it should do:** the owner is the caller.
- **Where:** \`packages/api/src/nexus-graphql/types/nexusTypesTour.ts › tourCreate\`
- **Security:** SEC-10101 – high – a contributor creates tours in another user's name
- **Proven by:** \`a/tours.test.ts › ${TITLE}\`
`;

describe("five-digit IDs", () => {
  it("check-bugs reads KB-10101 as an ID, in headings and in [BUG] titles", () => {
    expect(ID_RE.test("KB-10101")).toBe(true);
    expect(BUG_IN_TITLE.exec(TITLE)?.[1]).toBe("KB-10101");
    expect(BUG_IN_TITLE.exec("[BUG] KB-10101x title")).toBeNull();
    const { entries } = parseKnownBugs(FIXTURE);
    expect(entries.map((e: { id: string }) => e.id)).toEqual(["KB-10101"]);
  });

  it("check-bugs proves KB-10101 with SEC-10101 from a report, without errors", () => {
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
      only: ["KB-10101"],
      level: "strict",
      bugs,
      sec: "/nonexistent",
    });
    expect(r.errors).toEqual([]);
  });

  it("security-view defines SEC-10101 from the entry's Security bullet", () => {
    expect(securityProblems(FIXTURE)).toEqual([]);
    const list = generateSecurityList(FIXTURE);
    expect(list).toContain(
      "### SEC-10101 tourCreate takes the owner from the client"
    );
    expect(list).toContain("- **Bug entry:** KB-10101");
  });

  it("the tours scopes and their test pattern match five-digit IDs exactly", () => {
    const wp1 = scopeMatcher(SCOPES["tours-wp1"]);
    expect(["KB-10101", "KB-10119", "SEC-10101"].every((id) => wp1(id))).toBe(
      true
    );
    expect(
      ["KB-1010", "KB-101010", "KB-10120", "KB-10201"].some((id) => wp1(id))
    ).toBe(false);
    const pattern = scopeTestPattern(["tours-wp1"]);
    if (pattern === null)
      throw new Error("scopeTestPattern returned no pattern for tours-wp1");
    const re = new RegExp(pattern);
    expect(re.test(TITLE)).toBe(true);
    expect(re.test("[BUG] KB-101010 x")).toBe(false);
    expect(re.test("[BUG] KB-1010 x")).toBe(false);
  });
});
