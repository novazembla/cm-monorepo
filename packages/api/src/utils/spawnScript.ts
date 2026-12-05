import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { logger } from "../services/serviceLogging.js";

/**
 * Where a script's stderr is kept while it runs (relative to the working directory,
 * like the winston log files). A file of a run that ended is read into the error log
 * and removed; a file that stays behind belongs to a run whose end the API did not see
 * (for example because the API was restarted meanwhile).
 */
export const SCRIPT_OUTPUT_DIR = "logs/scripts";

// the end of a long stderr output is the part that explains the failure
const MAX_OUTPUT_BYTES = 64 * 1024;

export interface ScriptEnd {
  /** true when the script exited with code 0 */
  ok: boolean;
  /** "exit code 1", "signal SIGKILL" or the reason it could not be started */
  reason: string;
}

export interface SpawnScriptOptions {
  /** tag of the log lines, for example "CRON:dbHousekeeping" */
  label: string;
  /** absolute path of the script */
  script: string;
  args?: string[];
  /** called once when the run has ended, however it ended (also when it could not start) */
  onEnd?: (end: ScriptEnd) => unknown;
}

const readTail = (file: string): string => {
  try {
    const { size } = fs.statSync(file);
    if (size === 0) return "";
    const length = Math.min(size, MAX_OUTPUT_BYTES);
    const buffer = Buffer.alloc(length);
    const fd = fs.openSync(file, "r");
    try {
      fs.readSync(fd, buffer, 0, length, size - length);
    } finally {
      fs.closeSync(fd);
    }
    return `${size > length ? "…" : ""}${buffer.toString("utf8")}`.trim();
  } catch {
    return "";
  }
};

const removeQuietly = (file: string) => {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // a file that cannot be removed only costs disk space
  }
};

/**
 * Starts `node <script> <args>` as a detached child process that survives a restart
 * of the API:
 * - no pipes to the API process (a pipe closes with the API and the child's next write
 *   ends it); stdout is dropped, as the scripts write their log through winston into
 *   the log files themselves; stderr (crashes, `console.error`, Node's fatal errors such
 *   as running out of memory) goes to a file in SCRIPT_OUTPUT_DIR;
 * - the API does not wait for the child (`unref`);
 * - a failed start, a non-zero exit code or a signal is logged as an error together
 *   with the captured stderr, and `onEnd` lets the caller update the record the run
 *   was working on.
 */
export const spawnScript = ({
  label,
  script,
  args = [],
  onEnd,
}: SpawnScriptOptions): ChildProcess => {
  const name = path.basename(script).replace(/\.[cm]?[jt]s$/, "");
  const dir = path.resolve(SCRIPT_OUTPUT_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const outputFile = path.join(
    dir,
    `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.stderr.log`
  );

  const fd = fs.openSync(outputFile, "a");
  let child: ChildProcess;
  try {
    child = spawn("node", [script, ...args], {
      detached: true,
      stdio: ["ignore", "ignore", fd],
    });
  } catch (err) {
    fs.closeSync(fd);
    removeQuietly(outputFile);
    throw err;
  }
  // the child has its own copy of the descriptor
  fs.closeSync(fd);

  let ended = false;
  const end = (result: ScriptEnd) => {
    if (ended) return;
    ended = true;

    const output = readTail(outputFile);
    removeQuietly(outputFile);

    const run = `${name}${child.pid ? ` (pid ${child.pid})` : ""}`;
    if (!result.ok) {
      logger.error(
        `[${label}]: ${run} ended with ${result.reason}${
          output ? `. Its error output:\n${output}` : ""
        }`
      );
    } else if (output) {
      logger.error(`[${label}]: ${run} wrote to its error output:\n${output}`);
    }

    if (onEnd) {
      Promise.resolve()
        .then(() => onEnd(result))
        .catch((err: unknown) =>
          logger.error(
            `[${label}]: could not record the end of ${run}: ${
              (err as { message?: string } | null)?.message ?? err
            }`
          )
        );
    }
  };

  child.on("error", (err) =>
    end({ ok: false, reason: `a failed start: ${err.message}` })
  );
  child.on("exit", (code, signal) =>
    end(
      code === 0
        ? { ok: true, reason: "exit code 0" }
        : {
            ok: false,
            reason: signal ? `signal ${signal}` : `exit code ${code}`,
          }
    )
  );
  child.unref();

  return child;
};
