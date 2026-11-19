/**
 * Typegen guard (setupFile, unit + integration, 06 §2): nexus 1.1 writes
 * `nexus-typegen.ts` and `schema.graphql` whenever NODE_ENV !== "production".
 * Force `shouldGenerateArtifacts: false`. The sandbox cwd is a second barrier.
 */
import { vi } from "vitest";

vi.mock("nexus", async (importOriginal) => {
  const orig: any = await importOriginal();
  return {
    ...orig,
    makeSchema: (cfg: any) => orig.makeSchema({ ...cfg, shouldGenerateArtifacts: false }),
  };
});
