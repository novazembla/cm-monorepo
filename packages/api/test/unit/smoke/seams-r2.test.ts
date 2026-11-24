/**
 * Round-two WP0 unit smoke for the seams N1, N3, N5 (direct-run path unchanged) and
 * N6 (process handlers installable on a fake process). The scripts are run directly with
 * tsx in a child process (cwd = sandbox, env = TEST_ENV with the unreachable dummy
 * DATABASE_URL), exactly like `node dist/scripts/<name>.js` from the cron: the
 * isMainModule branch must still run the job. Imported (below / in integration smokes)
 * they must not run or exit.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "../../support/paths";
import { TEST_ENV } from "../../support/env";
import { sandboxDir, sandboxPath } from "../../support/sandbox";

const TSX = resolve(REPO_ROOT, "node_modules/.bin/tsx");

const runDirect = (script: string, args: string[] = []) => {
  const r = spawnSync(
    TSX,
    [resolve(REPO_ROOT, "packages/api/src/scripts", `${script}.ts`), ...args],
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
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
};

describe("R2 WP0 smoke: script seams keep their direct-run path", () => {
  it("generateSitemaps run directly still runs the job (N1)", () => {
    const r = runDirect("generateSitemaps");
    expect(r.out).toContain("Sitemap(s): starting generation");
    expect(r.out).toContain("Sitemap(s): removing old sitemaps");
    // the dummy DB is unreachable: the script logs the error and exits 0, as before the seam
    expect(r.code).toBe(0);
  }, 60_000);

  it("dbConvertImages run directly still runs the job (N3)", () => {
    const r = runDirect("dbConvertImages");
    expect(r.out).toContain("Creating prisma client");
    expect(r.out).toMatch(/DbConvertImages: done|Failed to run worker/);
  }, 60_000);

  it("processLocationDataImportFile run directly still reads argv and exits 1 without --importId (N5)", () => {
    const r = runDirect("processLocationDataImportFile");
    expect(r.code).toBe(1);
    expect(r.out).toContain("please set an import id via --importId");
  }, 60_000);

  it("processLocationDataExportFile run directly still reads argv and exits 1 without --exportId", () => {
    const r = runDirect("processLocationDataExportFile");
    expect(r.code).toBe(1);
    expect(r.out).toContain("--exportId");
  }, 60_000);

  it("importing the guarded scripts runs nothing and exits nothing (N1, N3, N5, location export)", async () => {
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as any);
    try {
      const sitemaps = await import("../../../src/scripts/generateSitemaps");
      const convert = await import("../../../src/scripts/dbConvertImages");
      const locations = await import(
        "../../../src/scripts/processLocationDataImportFile"
      );
      const locationExport = await import(
        "../../../src/scripts/processLocationDataExportFile"
      );
      expect(typeof locationExport.run).toBe("function");
      expect(typeof sitemaps.generateSitemaps).toBe("function");
      expect(typeof sitemaps.removeOldSitemaps).toBe("function");
      expect(typeof sitemaps.buildSitemaps).toBe("function");
      expect(typeof convert.convertImages).toBe("function");
      expect(typeof locations.run).toBe("function");
      await new Promise((ok) => setTimeout(ok, 50));
      expect(exit).not.toHaveBeenCalled();
    } finally {
      exit.mockRestore();
    }
  });

  it("removeOldSitemaps can be called on its own (N1)", async () => {
    const { mkdirSync, writeFileSync, readdirSync } = await import("node:fs");
    const dir = sandboxPath("sitemap-delete-step");
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "sitemap_pages_1.xml"), "<x/>");
    writeFileSync(resolve(dir, "index.html"), "keep");
    const { removeOldSitemaps } = await import(
      "../../../src/scripts/generateSitemaps"
    );
    removeOldSitemaps(dir);
    expect(readdirSync(dir)).toEqual(["index.html"]);
  });
});

describe("R2 WP0 smoke: process handlers (N6)", () => {
  const fakeProcess = () => {
    const p: any = new EventEmitter();
    p.pid = 4242;
    p.stderr = { write: vi.fn() };
    p.exit = vi.fn();
    return p;
  };

  it("installProcessHandlers installs the five handlers on a fake process only", async () => {
    const real = [
      "uncaughtException",
      "unhandledRejection",
      "exit",
      "SIGTERM",
      "SIGINT",
    ].map((e) => process.listenerCount(e));
    const { installProcessHandlers } = await import(
      "../../../../../apps/api/src/processHandlers"
    );
    const p = fakeProcess();
    installProcessHandlers(p);
    for (const e of [
      "uncaughtException",
      "unhandledRejection",
      "exit",
      "SIGTERM",
      "SIGINT",
    ])
      expect(p.listenerCount(e)).toBe(1);
    expect(
      [
        "uncaughtException",
        "unhandledRejection",
        "exit",
        "SIGTERM",
        "SIGINT",
      ].map((e) => process.listenerCount(e))
    ).toEqual(real);
    p.emit("unhandledRejection", new Error("smoke"), Promise.resolve());
    expect(p.stderr.write).toHaveBeenCalledTimes(1);
  });

  it("apps/api/src/index.ts installs them on the real process before start() (direct path)", () => {
    const src = readFileSync(
      resolve(REPO_ROOT, "apps/api/src/index.ts"),
      "utf8"
    );
    expect(src).toContain(
      'import { installProcessHandlers } from "./processHandlers.js";'
    );
    expect(src.indexOf("installProcessHandlers(process);")).toBeGreaterThan(-1);
    expect(src.indexOf("installProcessHandlers(process);")).toBeLessThan(
      src.lastIndexOf("start();")
    );
    expect(src).not.toMatch(/process\.on\(/);
  });
});
