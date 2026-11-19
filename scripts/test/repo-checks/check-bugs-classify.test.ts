/**
 * Repo-check: check-bugs classifies Vitest's `.rejects` mismatch ("promise resolved … instead of
 * rejecting") as an assertion failure, end to end through a Vitest JSON report. Writes only into the sandbox cwd.
 */
import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error – plain .mjs module without types
import { checkBugs, classifyFailure } from "../check-bugs.mjs";
import { REPO_ROOT } from "./support";

// First lines as Vitest 5's JSON reporter writes them (failureMessages = the serialised error's stack).
const STACK =
  "\n    at _Assertion.__VITEST_REJECTS__ (file:///x/node_modules/vitest/dist/chunks/index.js:2179:33)\n    at processTicksAndRejections (node:internal/process/task_queues:105:5)";
const RESOLVED_UNDEFINED = `Error: promise resolved "undefined" instead of rejecting${STACK}`;
const RESOLVED_OBJECT = `Error: promise resolved "{ ok: true, errors: [] }" instead of rejecting${STACK}`;
const RESOLVED_CRASH_WORDS = `Error: promise resolved "'TypeError in afterAll: unhandled rejection'" instead of rejecting${STACK}`;

const FIXTURE = `
## Area one

### EV-1 A script must reject
- **Severity:** medium
- **Module:** scripts-jobs
- **Proven by:** \`a/x.test.ts › [BUG] EV-1 run() rejects when the run failed\`
`;

describe("check-bugs: a rejects-expectation that meets a resolved promise", () => {
  it("is classified as an assertion, also when the resolved value contains crash words", () => {
    expect(classifyFailure(RESOLVED_UNDEFINED)).toBe("assertion");
    expect(classifyFailure(RESOLVED_OBJECT)).toBe("assertion");
    expect(classifyFailure(RESOLVED_CRASH_WORDS)).toBe("assertion");
    expect(
      classifyFailure(
        `AssertionError: promise resolved "{\n  a: 1\n}" instead of rejecting`
      )
    ).toBe("assertion");
  });

  it("the message Vitest really produces is classified as an assertion", async () => {
    const err = await expect(Promise.resolve({ exitCode: 0 }))
      .rejects.toThrow()
      .then(
        () => undefined,
        (e: Error) => e
      );
    expect(err?.message).toMatch(/^promise resolved .* instead of rejecting$/);
    expect(classifyFailure(err?.stack ?? "")).toBe("assertion");
    expect(classifyFailure(`Error: ${err?.message}`)).toBe("assertion");
  });

  it("other failures keep their class (crash, unknown, the opposite .resolves mismatch)", () => {
    expect(classifyFailure("TypeError: x is undefined")).toBe("crash");
    expect(
      classifyFailure(
        'Error: run failed: "promise resolved" instead of rejecting'
      )
    ).toBe("unknown");
    expect(
      classifyFailure(
        'Error: promise rejected "Error: boom" instead of resolving'
      )
    ).toBe("unknown");
  });

  it("a [BUG] test failing with it counts as failing by assertion in a report (no error)", () => {
    const sandbox = process.cwd();
    const report = join(
      sandbox,
      `report-${Math.random().toString(36).slice(2)}.json`
    );
    const title = "[BUG] EV-1 run() rejects when the run failed";
    writeFileSync(
      report,
      JSON.stringify({
        testResults: [
          {
            name: join(REPO_ROOT, "a/x.test.ts"),
            assertionResults: [
              {
                title,
                fullName: `suite ${title}`,
                ancestorTitles: ["suite"],
                status: "failed",
                failureMessages: [RESOLVED_UNDEFINED],
              },
            ],
          },
        ],
      })
    );
    const bugs = join(
      sandbox,
      `bugs-${Math.random().toString(36).slice(2)}.md`
    );
    writeFileSync(bugs, FIXTURE);
    const r = checkBugs({
      reports: [report],
      scopes: [],
      modules: [],
      only: ["EV-1"],
      level: "default",
      bugs,
      sec: "/nonexistent",
    });
    expect(r.errors).toEqual([]);
  });
});
