/**
 * `spawnScript` with real child processes (`node <script>` in the sandbox cwd): the
 * child's stderr reaches the error log, the run's end is reported once, the child has no
 * pipes to this process, and the capture file of a finished run is removed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SCRIPT_OUTPUT_DIR, spawnScript } from "../../../src/utils/spawnScript";
import type { ScriptEnd } from "../../../src/utils/spawnScript";
import { logger } from "../../../src/services/serviceLogging";

const scriptDir = mkdtempSync(join(tmpdir(), "cm-spawn-script-"));
const script = (name: string, code: string) => {
  const path = join(scriptDir, `${name}.js`);
  writeFileSync(path, code);
  return path;
};

// the logger call is replaced by a no-op that still returns the logger, as the real one does
const silentError = (() => logger) as unknown as typeof logger.error;

const run = (path: string) =>
  new Promise<{ end: ScriptEnd; child: ReturnType<typeof spawnScript> }>(
    (done) => {
      const child = spawnScript({
        label: "TEST",
        script: path,
        onEnd: (end) => done({ end, child }),
      });
    }
  );

const errors = () =>
  vi
    .mocked(logger.error)
    .mock.calls.map((c) => String(c[0]))
    .join("\n");
const captureFiles = () => readdirSync(resolve(SCRIPT_OUTPUT_DIR));

afterEach(() => vi.restoreAllMocks());

describe("spawnScript", () => {
  it("logs the stderr output and the exit code of a script that fails, and removes the capture file", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { end } = await run(
      script("fails", `console.error("boom: out of memory"); process.exit(3);`)
    );

    expect(end).toEqual({ ok: false, reason: "exit code 3" });
    expect(errors()).toMatch(/fails .*ended with exit code 3/);
    expect(errors()).toMatch(/boom: out of memory/);
    expect(captureFiles().filter((f) => f.startsWith("fails-"))).toEqual([]);
  });

  it("reports a script killed by a signal", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { end } = await run(
      script("killed", `process.kill(process.pid, "SIGKILL");`)
    );

    expect(end).toEqual({ ok: false, reason: "signal SIGKILL" });
    expect(errors()).toMatch(/killed .*ended with signal SIGKILL/);
  });

  it("a script that succeeds quietly logs no error", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { end } = await run(script("quiet", `console.log("only stdout");`));

    expect(end).toEqual({ ok: true, reason: "exit code 0" });
    expect(logger.error).not.toHaveBeenCalled();
    expect(captureFiles().filter((f) => f.startsWith("quiet-"))).toEqual([]);
  });

  it("a script that succeeds but writes to stderr has that output logged as an error", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { end } = await run(
      script("warns", `console.error("caught: sitemap folder missing");`)
    );

    expect(end.ok).toBe(true);
    expect(errors()).toMatch(/caught: sitemap folder missing/);
  });

  it("the child has no pipes to this process", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { child } = await run(script("nopipes", ``));

    expect(child.stdin).toBeNull();
    expect(child.stdout).toBeNull();
    expect(child.stderr).toBeNull();
  });

  it("a script that cannot be found is reported as a failed run", async () => {
    vi.spyOn(logger, "error").mockImplementation(silentError);
    const { end } = await run(join(scriptDir, "missing.js"));

    expect(end.ok).toBe(false);
    expect(errors()).toMatch(/Cannot find module/);
  });
});
