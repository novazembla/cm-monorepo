/**
 * Run import/export jobs explicitly (no cron jobs run in the e2e API, so a test decides when a job runs).
 * Spawns `tsx packages/api/src/scripts/<script>.ts <args>` with cwd e2e/.cwd and
 * env = TEST_ENV + API_ENV (API_PORT, BASE_URL_API=http://localhost:4499, BASE_URL_FRONTEND –
 * the same values the API webServer gets, so export file URLs point at the e2e API) +
 * the e2e container URL (URL guard applied).
 *
 *   const r = await runJob("processEventDataExportFile", [`--exportId=${id}`]);   // { code, stdout, stderr }
 *   expect(r.code).toBe(0);
 *   await runImportJob(7); await runExportJob(3);   // throw unless exit code 0
 *
 * Location jobs (`processLocationDataImportFile`, `processLocationDataExportFile`) run through
 * support/job-entry.ts: same process setup, plus the geocoder stubs of the stack (base URLs,
 * both provider keys "here", HERE_API_KEY, throttle 0) applied before the script loads; exit
 * code as the script's CLI (0 / 1).
 *   await runLocationImportJob(7); await runLocationExportJob(3);
 */
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { TEST_ENV } from "../../packages/api/test/support/env";
import { readState } from "./db";
import { E2E_HERE_API_KEY } from "./geocoder";
import { API_ENV, CWD_DIR, REPO_ROOT } from "../paths";

export type JobScript =
  | "processEventDataImportFile"
  | "processEventDataExportFile"
  | "processLocationDataImportFile"
  | "processLocationDataExportFile";

const isLocationScript = (s: JobScript) =>
  s === "processLocationDataImportFile" ||
  s === "processLocationDataExportFile";

export function runJob(
  script: JobScript,
  args: string[] = [],
  timeoutMs = 60_000
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const { databaseUrl } = readState();
  const tsxCli = resolve(REPO_ROOT, "node_modules/tsx/dist/cli.mjs");
  const file = resolve(REPO_ROOT, "packages/api/src/scripts", `${script}.ts`);
  const cmd = isLocationScript(script)
    ? [resolve(REPO_ROOT, "e2e/support/job-entry.ts"), script, ...args]
    : [file, ...args];
  const extraEnv = isLocationScript(script)
    ? { HERE_API_KEY: E2E_HERE_API_KEY }
    : {};
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, [tsxCli, ...cmd], {
      cwd: CWD_DIR,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        ...TEST_ENV,
        ...API_ENV,
        DATABASE_URL: databaseUrl,
        ...extraEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      fail(new Error(`${script} timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      ok({ code, stdout, stderr });
    });
  });
}

const mustSucceed = async (script: JobScript, args: string[]) => {
  const r = await runJob(script, args);
  if (r.code !== 0)
    throw new Error(
      `${script} ${args.join(" ")} exited ${r.code}\n${r.stdout}\n${r.stderr}`
    );
  return r;
};

export const runImportJob = (importId: number) =>
  mustSucceed("processEventDataImportFile", [`--importId=${importId}`]);
export const runExportJob = (exportId: number) =>
  mustSucceed("processEventDataExportFile", [`--exportId=${exportId}`]);
export const runLocationImportJob = (importId: number) =>
  mustSucceed("processLocationDataImportFile", [`--importId=${importId}`]);
export const runLocationExportJob = (exportId: number) =>
  mustSucceed("processLocationDataExportFile", [`--exportId=${exportId}`]);
