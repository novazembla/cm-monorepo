/**
 * Round two – the status check at the start of the export scripts.
 *
 * `PROCESS !== exportInDb.status ?? -1` parses as `(PROCESS !== status) ?? -1`: the
 * fallback can never apply. The `status` column is non-null, so no run behaves
 * differently today; the defect is only visible in the code. The test therefore reads
 * the two export scripts with the TypeScript parser and looks for a `??` whose left
 * side is a comparison (the comparison result is a boolean and never nullish).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../support/paths";

const SCRIPTS = [
  "packages/api/src/scripts/processEventDataExportFile.ts",
  "packages/api/src/scripts/processLocationDataExportFile.ts",
];

const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

/** Source text of every `a <cmp> b ?? c` expression (fallback applied to a comparison result). */
function deadFallbacks(file: string): string[] {
  const text = readFileSync(resolve(REPO_ROOT, file), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
      ts.isBinaryExpression(node.left) &&
      COMPARISONS.has(node.left.operatorToken.kind)
    )
      found.push(node.getText(source));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("export scripts: status check", () => {
  it("[BUG] F23 the export status check applies the ?? -1 fallback to the stored status, not to the comparison result", () => {
    const found = Object.fromEntries(SCRIPTS.map((f) => [f, deadFallbacks(f)]));

    expect(found).toEqual(Object.fromEntries(SCRIPTS.map((f) => [f, []])));
  });
});
