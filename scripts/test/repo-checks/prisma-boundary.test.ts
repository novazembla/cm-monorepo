/**
 * The Prisma boundary (docs/architecture.md, "Code and dependency rules": a lint rule enforces it): outside `packages/api/src/db` and
 * `packages/api/src/dao` no value import of `@prisma/client`, `@prisma/client/*` or `**\/generated/prisma/**`
 * (type-only imports are fine, including `import { type X }`), and `new PrismaClient` only in `src/db`.
 * Virtual snippets are linted at paths under `packages/api/src`; nothing is written to the repo.
 * Only the lint helper below is tool-specific; the case table and the tests stay as they are when the linter changes.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { repoPath } from "./support";

// ---- lint helper (tool-specific) ----
type Snippet = { path: string; code: string }; // path: repo-relative, virtual (never written to the repo)
type Finding = { kind: "prisma-import" | "prisma-client"; line: number };
type Linted = { fatal: string | null; findings: Finding[] }; // fatal: parse or config error text

const PLUGIN_KIND: Record<string, Finding["kind"]> = {
  "Use the data access layer in src/dao.": "prisma-import",
  "Use the shared client or createPrismaClient from src/db/client;":
    "prisma-client",
};

/** Biome with the repo's config (biome.json and biome/) copied to a temp folder; the snippets are written there. */
async function lintSnippets(snippets: Snippet[]): Promise<Map<string, Linted>> {
  const tmp = mkdtempSync(join(tmpdir(), "cm-prisma-boundary-"));
  try {
    copyFileSync(repoPath("biome.json"), join(tmp, "biome.json"));
    cpSync(repoPath("biome"), join(tmp, "biome"), { recursive: true });
    for (const s of snippets) {
      const file = join(tmp, s.path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, s.code);
    }
    let stdout: string;
    try {
      stdout = execFileSync(
        repoPath("node_modules/.bin/biome"),
        [
          "lint",
          "--reporter=json",
          "--max-diagnostics=none",
          "--vcs-enabled=false",
          "--config-path",
          tmp,
          tmp,
        ],
        {
          cwd: tmp,
          encoding: "utf8",
          maxBuffer: 64 << 20,
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
    } catch (err) {
      // exit code 1: errors were found; the report is on stdout
      stdout = (err as { stdout?: string }).stdout ?? "";
      if (!stdout) throw err;
    }
    const report = JSON.parse(stdout) as {
      diagnostics: {
        category: string;
        message: string;
        location?: { path?: string; start?: { line: number } };
      }[];
    };
    const out = new Map<string, Linted>(
      snippets.map((s) => [s.path, { fatal: null, findings: [] }])
    );
    for (const d of report.diagnostics) {
      const rel = d.location?.path
        ? relative(tmp, resolve(tmp, d.location.path))
        : "";
      const entry = out.get(rel);
      if (!entry) continue;
      if (d.category === "parse") entry.fatal = d.message;
      else if (d.category === "plugin") {
        const kind = Object.entries(PLUGIN_KIND).find(([text]) =>
          d.message.startsWith(text)
        )?.[1];
        if (kind)
          entry.findings.push({ kind, line: d.location?.start?.line ?? 0 });
      }
    }
    return out;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
// ---- end lint helper ----

type Loc = "services" | "dao" | "db";
const LOCS: Loc[] = ["services", "dao", "db"];
const LOC_DIR: Record<Loc, string> = {
  services: "services",
  dao: "dao",
  db: "db",
};

type Case = {
  id: string;
  code: string;
  kind: Finding["kind"];
  flagged: Record<Loc, boolean>;
};
const IMPORT_FLAGGED = { services: true, dao: false, db: false };
const IMPORT_ALLOWED = { services: false, dao: false, db: false };
const NEW_FLAGGED = { services: true, dao: true, db: false };

const CASES: Case[] = [
  {
    id: "value-client",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { PrismaClient } from "@prisma/client";\nexport const x = PrismaClient;',
  },
  {
    id: "value-subpath",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { Decimal } from "@prisma/client/runtime/client";\nexport const x = Decimal;',
  },
  {
    id: "value-generated",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { Prisma } from "../generated/prisma/client.js";\nexport const x = Prisma;',
  },
  {
    id: "value-generated-models",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { User } from "../generated/prisma/models.js";\nexport const x = User;',
  },
  {
    id: "value-after-comment",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: '// leading comment\nimport { Prisma } from "../generated/prisma/client.js";\nexport const x = Prisma;',
  },
  {
    id: "namespace-value",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import * as P from "../generated/prisma/client.js";\nexport const x = P;',
  },
  {
    id: "mixed-inline-type",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import { type User, Prisma } from "../generated/prisma/client.js";\nexport const x: User | typeof Prisma | null = null;',
  },
  {
    id: "reexport-value",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'export { Prisma } from "../generated/prisma/client.js";',
  },
  {
    id: "bare-import-client",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import "@prisma/client";',
  },
  {
    id: "bare-import-generated",
    kind: "prisma-import",
    flagged: IMPORT_FLAGGED,
    code: 'import "../generated/prisma/client.js";',
  },
  {
    id: "type-import",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'import type { User } from "../generated/prisma/client.js";\nexport type T = User;',
  },
  {
    id: "type-import-client",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'import type { PrismaClient } from "@prisma/client";\nexport type T = PrismaClient;',
  },
  {
    id: "inline-type-only",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'import { type User } from "../generated/prisma/client.js";\nexport type T = User;',
  },
  {
    id: "type-namespace",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'import type * as Prisma from "../generated/prisma/client.js";\nexport type T = Prisma.User;',
  },
  {
    id: "type-reexport",
    kind: "prisma-import",
    flagged: IMPORT_ALLOWED,
    code: 'export type { User } from "../generated/prisma/client.js";',
  },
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

const virtualPath = (loc: Loc, id: string) =>
  `packages/api/src/${LOC_DIR[loc]}/__boundary_${id}.ts`;

describe("Prisma boundary", () => {
  let linted: Map<string, Linted>;

  beforeAll(async () => {
    const snippets = CASES.flatMap((c) =>
      LOCS.map((loc) => ({ path: virtualPath(loc, c.id), code: c.code }))
    );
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
        if (expected)
          expect([...new Set(r.findings.map((f) => f.kind))]).toEqual([c.kind]);
      });
    }
  }
});
