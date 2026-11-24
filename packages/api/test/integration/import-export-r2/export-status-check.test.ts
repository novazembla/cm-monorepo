/**
 * Round two – the status check at the start of the export scripts.
 *
 * `PROCESS !== exportInDb.status ?? -1` parses as `(PROCESS !== status) ?? -1`: the
 * fallback can never apply. The `status` column is non-null, so no run behaves
 * differently today; the defect is only visible in the code. The test therefore runs Biome's
 * `noConstantBinaryExpressions` rule on the two export scripts (a `??` whose left side is a
 * comparison: the comparison result is a boolean and never nullish). A probe with that very
 * mistake proves the check can find it.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../support/paths";

const SCRIPTS = [
  "packages/api/src/scripts/processEventDataExportFile.ts",
  "packages/api/src/scripts/processLocationDataExportFile.ts",
];

const RULE = "lint/suspicious/noConstantBinaryExpressions";

/** `"<line>: <message>"` of every finding of the rule in the given files (run in `cwd`). */
function deadFallbacks(files: string[], cwd: string): string[] {
  let stdout: string;
  try {
    stdout = execFileSync(
      join(REPO_ROOT, "node_modules/.bin/biome"),
      [
        "lint",
        "--only=suspicious/noConstantBinaryExpressions",
        "--reporter=json",
        "--max-diagnostics=none",
        ...files,
      ],
      {
        cwd,
        encoding: "utf8",
        maxBuffer: 64 << 20,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
  } catch (err) {
    stdout = (err as { stdout?: string }).stdout ?? "";
    if (!stdout) throw err;
  }
  const report = JSON.parse(stdout) as {
    diagnostics: {
      category: string;
      message: string;
      location?: { start?: { line: number } };
    }[];
  };
  // with --only the level may be "info" or "warn", so the findings are filtered by category
  return report.diagnostics
    .filter((d) => d.category === RULE)
    .map((d) => `${d.location?.start?.line ?? 0}: ${d.message}`);
}

describe("export scripts: status check", () => {
  it("the export status check has no dead ?? fallback on the comparison result", () => {
    const found = Object.fromEntries(
      SCRIPTS.map((f) => [f, deadFallbacks([f], REPO_ROOT)])
    );

    expect(found).toEqual(Object.fromEntries(SCRIPTS.map((f) => [f, []])));
  });

  it("the check finds a ?? fallback on a comparison result (probe)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-dead-fallback-"));
    try {
      mkdirSync(tmp, { recursive: true });
      writeFileSync(
        join(tmp, "biome.json"),
        JSON.stringify({ linter: { rules: { preset: "none" } } })
      );
      writeFileSync(
        join(tmp, "probe.ts"),
        "declare const a: number, b: number | null;\nexport const x = a !== b ?? -1;\n"
      );
      expect(deadFallbacks(["probe.ts"], tmp)).toHaveLength(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
