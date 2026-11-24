/**
 * The Prisma boundary (constitution: a lint rule enforces it): outside `packages/api/src/db` and
 * `packages/api/src/dao` no value import of `@prisma/client`, `@prisma/client/*` or `**\/generated/prisma/**`
 * (type-only imports are fine, including `import { type X }`), and `new PrismaClient` only in `src/db`.
 * Virtual snippets are linted at paths under `packages/api/src`; nothing is written to the repo.
 * Only the lint helper below is tool-specific; the case table and the tests stay as they are when the linter changes.
 */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { REPO_ROOT, repoPath } from "./support";

// ---- lint helper (tool-specific) ----
type Snippet = { path: string; code: string }; // path: repo-relative, virtual (never written)
type Finding = { kind: "prisma-import" | "prisma-client"; line: number };
type Linted = { fatal: string | null; findings: Finding[] }; // fatal: parse or config error text

/** ESLint with the boundary blocks of the real config only (syntax-only rules, so no type-aware project). */
async function lintSnippets(snippets: Snippet[]): Promise<Map<string, Linted>> {
  const req = createRequire(repoPath("package.json"));
  const { ESLint } = req("eslint");
  const tseslint = req("typescript-eslint");
  const repoConfig: any[] = (await import(pathToFileURL(repoPath("eslint.config.mjs")).href)).default;
  const boundaryBlocks = repoConfig.filter(
    (b) => (Array.isArray(b.files) && b.files.some((g: unknown) => typeof g === "string" && g.startsWith("packages/api/src/"))) || (b.ignores && !b.files)
  );
  const eslint = new ESLint({
    cwd: REPO_ROOT,
    cache: false,
    fix: false,
    overrideConfigFile: true,
    overrideConfig: [
      { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser, parserOptions: { project: null, projectService: false } } },
      ...boundaryBlocks,
    ],
    ruleFilter: ({ ruleId }: { ruleId: string }) => ruleId === "no-restricted-imports" || ruleId === "no-restricted-syntax",
  });
  const out = new Map<string, Linted>();
  for (const s of snippets) {
    const [r] = await eslint.lintText(s.code, { filePath: repoPath(s.path) });
    const messages: { fatal?: boolean; severity: number; line: number; ruleId: string | null; message: string }[] = r.messages;
    const fatal = messages.find((m) => m.fatal)?.message ?? null;
    const findings: Finding[] = [];
    for (const m of messages) {
      if (m.fatal || m.severity !== 2) continue;
      if (m.ruleId === "no-restricted-imports") findings.push({ kind: "prisma-import", line: m.line });
      else if (m.ruleId === "no-restricted-syntax" && /PrismaClient|src\/db\/client/.test(m.message)) findings.push({ kind: "prisma-client", line: m.line });
    }
    out.set(s.path, { fatal, findings });
  }
  return out;
}
// ---- end lint helper ----

type Loc = "services" | "dao" | "db";
const LOCS: Loc[] = ["services", "dao", "db"];
const LOC_DIR: Record<Loc, string> = { services: "services", dao: "dao", db: "db" };

type Case = { id: string; code: string; kind: Finding["kind"]; flagged: Record<Loc, boolean> };
const IMPORT_FLAGGED = { services: true, dao: false, db: false };
const IMPORT_ALLOWED = { services: false, dao: false, db: false };
const NEW_FLAGGED = { services: true, dao: true, db: false };

const CASES: Case[] = [
  { id: "value-client", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'import { PrismaClient } from "@prisma/client";\nexport const x = PrismaClient;' },
  { id: "value-subpath", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'import { Decimal } from "@prisma/client/runtime/client";\nexport const x = Decimal;' },
  { id: "value-generated", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'import { Prisma } from "../generated/prisma/client.js";\nexport const x = Prisma;' },
  { id: "value-generated-models", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'import { User } from "../generated/prisma/models.js";\nexport const x = User;' },
  {
    id: "value-after-comment",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: '// leading comment\nimport { Prisma } from "../generated/prisma/client.js";\nexport const x = Prisma;',
  },
  { id: "namespace-value", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'import * as P from "../generated/prisma/client.js";\nexport const x = P;' },
  {
    id: "mixed-inline-type",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { type User, Prisma } from "../generated/prisma/client.js";\nexport const x: User | typeof Prisma | null = null;',
  },
  { id: "reexport-value", kind: "prisma-import", flagged: IMPORT_FLAGGED, code: 'export { Prisma } from "../generated/prisma/client.js";' },
  { id: "type-import", kind: "prisma-import", flagged: IMPORT_ALLOWED, code: 'import type { User } from "../generated/prisma/client.js";\nexport type T = User;' },
  { id: "type-import-client", kind: "prisma-import", flagged: IMPORT_ALLOWED, code: 'import type { PrismaClient } from "@prisma/client";\nexport type T = PrismaClient;' },
  { id: "inline-type-only", kind: "prisma-import", flagged: IMPORT_ALLOWED, code: 'import { type User } from "../generated/prisma/client.js";\nexport type T = User;' },
  {
    id: "type-namespace",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'import type * as Prisma from "../generated/prisma/client.js";\nexport type T = Prisma.User;',
  },
  { id: "type-reexport", kind: "prisma-import", flagged: IMPORT_ALLOWED, code: 'export type { User } from "../generated/prisma/client.js";' },
  {
    id: "new-client",
    kind: "prisma-client",
    flagged: NEW_FLAGGED,
    code: "declare const PrismaClient: new () => object;\nexport const c = new PrismaClient();",
  },
  {
    id: "new-member-client",
    kind: "prisma-client",
    flagged: NEW_FLAGGED,
    code: "declare const prisma: { PrismaClient: new () => object };\nexport const c = new prisma.PrismaClient();",
  },
];

/** Cases the current linter gets wrong: case id -> "<KB id> <intended behaviour>" (bug policy; never an allowlist). */
const LINTER_BUG: Record<string, string> = {};

const virtualPath = (loc: Loc, id: string) => `packages/api/src/${LOC_DIR[loc]}/__boundary_${id}.ts`;

describe("Prisma boundary", () => {
  let linted: Map<string, Linted>;

  beforeAll(async () => {
    const snippets = CASES.flatMap((c) => LOCS.map((loc) => ({ path: virtualPath(loc, c.id), code: c.code })));
    linted = await lintSnippets(snippets);
  }, 120_000);

  for (const c of CASES) {
    for (const loc of LOCS) {
      const expected = c.flagged[loc];
      const title = `Prisma boundary: ${c.id} in src/${loc} is ${expected ? "flagged" : "allowed"}`;
      const bug = LINTER_BUG[c.id];
      it(bug ? `[BUG] ${bug} – ${title}` : title, () => {
        const r = linted.get(virtualPath(loc, c.id));
        expect(r).toBeDefined();
        if (!r) return;
        expect(r.fatal).toBeNull();
        expect(r.findings.length > 0).toBe(expected);
        if (expected) expect([...new Set(r.findings.map((f) => f.kind))]).toEqual([c.kind]);
      });
    }
  }
});
