/**
 * Build smoke: nothing else runs the compiled output under plain Node (Vitest, tsx and the e2e stack all
 * transform source), so a broken relative import in dist/build would pass every other test.
 * One file, so the build runs once per run and never races inside it. Writes packages/*\/dist and apps/api/build.
 * Never starts apps/api/build/index.js: only the process-lifetime tests do that, in a child process.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { repoPath } from "../../../../../scripts/test/repo-checks/support";
import { fetchWithDeadline, startChildApi } from "../../support/child-api";
import { getFactories } from "../../support/db";
import { TEST_ENV } from "../../support/env";
import { BUILT_DIRS, buildOnce, builtFiles, deployScriptPaths, linkErrors, relativeImportProblems } from "./build";

describe("build smoke: the compiled output under plain Node", () => {
  beforeAll(async () => {
    await buildOnce();
  }, 300_000);

  // the built dev seed has its own test: it is the one place today's build leaves a specifier without its extension
  const DEV_SEED_DIR = "packages/api/dist/db/seed/dev/";
  const allBuilt = () => BUILT_DIRS.flatMap(builtFiles);

  it(
    "every relative specifier in the emitted JS resolves to an existing file",
    () => {
      const files = allBuilt();
      expect(files.length).toBeGreaterThan(100);
      expect(relativeImportProblems(files.filter((f) => !f.startsWith(DEV_SEED_DIR)))).toEqual([]);
    },
    60_000
  );

  it(
    "every relative specifier in the built dev seed resolves to an existing file",
    () => {
      const files = allBuilt().filter((f) => f.startsWith(DEV_SEED_DIR));
      expect(files.length).toBeGreaterThan(0);
      expect(relativeImportProblems(files)).toEqual([]);
    },
    60_000
  );

  for (const entry of ["packages/core/dist/index.js", "packages/api/dist/index.js"]) {
    it(
      `${entry} links under plain Node`,
      () => {
        const href = pathToFileURL(repoPath(entry)).href;
        const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(href)}); process.exit(0);`], {
          cwd: process.cwd(),
          env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...TEST_ENV },
          encoding: "utf8",
          timeout: 45_000,
          killSignal: "SIGKILL",
        });
        // a hang must not read as "linked"
        expect(r.signal).toBeNull();
        // a config error or another non-zero exit is fine; a module-resolution error is not
        expect(linkErrors(r.stderr)).toEqual([]);
      },
      60_000
    );
  }

  it(
    "the compiled API answers GraphQL from the test DB under plain Node",
    async () => {
      await getFactories().event({ title: "Dist Event" });
      const child = await startChildApi({ build: "dist" });
      const res = await fetchWithDeadline(
        `${child.url}/graphql`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ events { totalCount } }" }) },
        10_000
      );
      expect(res.timedOut).toBe(false);
      expect(res.body).toBeDefined();
      expect(JSON.parse(res.body ?? "null").data.events.totalCount).toBe(1);
      await child.stop();
    },
    90_000
  );

  it(
    "every cron and deploy script path exists after the build",
    () => {
      const paths = deployScriptPaths();
      expect(paths.length).toBeGreaterThanOrEqual(11);
      expect(paths.filter((p) => !existsSync(repoPath(p)))).toEqual([]);
    },
    10_000
  );
});
