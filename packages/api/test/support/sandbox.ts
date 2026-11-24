/**
 * Sandbox paths (unit + integration). The sandbox is the per-worker tmp cwd
 * created by setup/sandbox.ts.
 *
 *   sandboxDir()                 -> "/tmp/cm-test-w1-abc"
 *   sandboxPath("public/exports") -> "/tmp/cm-test-w1-abc/public/exports"
 *   listSandboxFiles("public/exports") -> ["export-xyz.xlsx"]  ([] if missing)
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const sandboxDir = (): string => {
  const dir = (globalThis as { __cmSandboxDir?: string }).__cmSandboxDir;
  if (!dir)
    throw new Error(
      "sandbox not initialised (setup/sandbox.ts missing from setupFiles?)"
    );
  return dir;
};

export const sandboxPath = (...parts: string[]): string =>
  join(sandboxDir(), ...parts);

export const listSandboxFiles = (...parts: string[]): string[] => {
  const p = sandboxPath(...parts);
  return existsSync(p) ? readdirSync(p) : [];
};
