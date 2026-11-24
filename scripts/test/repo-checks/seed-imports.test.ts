/**
 * Seed scripts: every module they import must resolve, otherwise the seed fails before it touches
 * the database. Read-only: resolves specifiers, imports nothing.
 */
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importSpecifiers, specifierResolves } from "./imports";
import { repoPath } from "./support";

const seedFiles = [
  ...readdirSync(repoPath("packages/api/src/db/seed"), {
    recursive: true,
    encoding: "utf8",
  })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => `packages/api/src/db/seed/${f}`),
  ...readdirSync(repoPath("packages/api/prisma"))
    .filter((f) => /^manually\.seed.*\.ts$/.test(f))
    .map((f) => `packages/api/prisma/${f}`),
].sort();

describe("seed scripts", () => {
  it("are found (the seed folder and the manual seeds exist)", () => {
    expect(seedFiles).toContain("packages/api/src/db/seed/init.ts");
    expect(seedFiles).toContain("packages/api/src/db/seed/dev/index.ts");
    expect(seedFiles).toContain("packages/api/prisma/manually.seed.ts");
  });

  it("every import in the seed scripts resolves", () => {
    const unresolved = seedFiles.flatMap((file) =>
      importSpecifiers(file)
        .filter((spec) => !specifierResolves(spec, file))
        .map((spec) => `${file}: "${spec}"`)
    );
    expect(unresolved).toEqual([]);
  });
});
