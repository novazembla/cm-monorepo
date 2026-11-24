/**
 * Locations round WP0 unit smoke for the homepage highlights clean-up script: run directly
 * (tsx in a child process, cwd = sandbox, env = TEST_ENV with the unreachable dummy
 * DATABASE_URL, like `node dist/scripts/settings.homepage.highlights.clear.js`) it still runs
 * the job and exits as before; imported it runs nothing and exits nothing.
 */
import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { REPO_ROOT } from "../../support/paths";
import { TEST_ENV } from "../../support/env";
import { sandboxDir } from "../../support/sandbox";

const TSX = resolve(REPO_ROOT, "node_modules/.bin/tsx");

describe("Locations WP0 smoke: highlights clean-up script keeps its direct-run path", () => {
  it("run directly it still runs the job, logs the failed read and exits 0 as before", () => {
    const r = spawnSync(
      TSX,
      [
        resolve(
          REPO_ROOT,
          "packages/api/src/scripts/settings.homepage.highlights.clear.ts"
        ),
      ],
      {
        cwd: sandboxDir(),
        env: {
          PATH: process.env.PATH ?? "",
          HOME: process.env.HOME ?? "",
          ...TEST_ENV,
        },
        encoding: "utf8",
        timeout: 60_000,
      }
    );
    const out = `${r.stdout}\n${r.stderr}`;
    // the dummy DB is unreachable: the job catches the error, logs it and the CLI still exits 0
    expect(out).toMatch(/settings highlights clear: \w+/);
    expect(out).toContain(
      "settings highlights clear: errors: 1, warnings: 0, log: 0"
    );
    expect(out).toContain("settings highlights clear: done");
    expect(r.status).toBe(0);
  }, 60_000);

  it("importing the script runs nothing and exits nothing; run is exported", async () => {
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as any);
    try {
      const mod = await import(
        "../../../src/scripts/settings.homepage.highlights.clear"
      );
      expect(typeof mod.run).toBe("function");
      await new Promise((ok) => setTimeout(ok, 50));
      expect(exit).not.toHaveBeenCalled();
    } finally {
      exit.mockRestore();
    }
  });
});
