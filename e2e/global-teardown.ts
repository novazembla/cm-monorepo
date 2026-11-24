/**
 * Stops the e2e container by id from e2e/.state.json (graceful stop first, then
 * forced removal) and deletes the state file. Ryuk would reap it after ~10 s anyway.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { STATE_FILE, type E2eState } from "./paths";

export default async function globalTeardown() {
  if (!existsSync(STATE_FILE)) return;
  const state = JSON.parse(readFileSync(STATE_FILE, "utf8")) as E2eState;
  // give the API (webServer) a moment to be stopped by Playwright first
  for (const args of [
    ["stop", "-t", "5", state.containerId],
    ["rm", "-f", state.containerId],
  ]) {
    try {
      execFileSync("docker", args, { stdio: "ignore" });
    } catch {
      // already gone
    }
  }
  rmSync(STATE_FILE, { force: true });
}
