/**
 * The API in a separate process, for tests of hangs and event-loop blocking (a request
 * that never ends, a huge upload that blocks the server, an unhandled rejection). With
 * the in-process startTestApi() such a test would hang or block the test runner itself.
 * Deadlines here are about hangs, not races: for orderings use support/interleave.ts.
 *
 *   const child = await startChildApi();                  // own process, own sandbox cwd, ephemeral loopback port
 *   child.url                                             // "http://127.0.0.1:54321"
 *   const res = await fetchWithDeadline(`${child.url}/graphql`, { method: "POST", … }, 2_000);
 *   res.timedOut                                          // true if no response within 2 s (request aborted)
 *   res.response?.status
 *   const r = await withDeadline(somePromise, 1_000);     // { timedOut: true } | { timedOut: false, value }
 *   await child.waitForOutput(/Unhandled Rejection/, 2_000)   // true when the child printed it
 *   child.stderr(); child.stdout(); child.alive()
 *   await child.stop();                                   // SIGTERM, then SIGKILL after 3 s; also in afterAll
 *
 * Options: startChildApi({ config, culturemapConfig: false, processHandlers: false, env, build: "dist" }).
 * - build: "dist" runs the BUILT code (packages/api/dist, apps/api/build/processHandlers.js) under plain Node, with
 *   no tsx loader and no tsconfig (entry support/child-api-dist-entry.mjs). Everything else is the same. Needs a
 *   fresh build (integration/build/ makes one).
 * - Same database as the test (the worker's cm_test_<n>, reset before each test as usual);
 *   the URL guard runs in the child too. TEST_ENV only; no .env is read.
 * - The child runs packages/api/src with tsx (like the e2e stack), but assembles the app
 *   like startTestApi(): no startApi(), no crons, no fixed ports, no e2e/.state.json, so
 *   it can run in parallel with other Vitest runs. `@culturemap/core` resolves to src.
 * - It installs the production process handlers and process lifetime
 *   (packages/api/src/processLifetime.ts), so an unhandled rejection is written to stderr with
 *   its stack and the child exits 1, as in production.
 * - Startup takes a few seconds (tsx transpiles the API): give the test a timeout ≥ 30 s.
 * - Teardown: every child is killed in the file's afterAll, after a failing test too, and
 *   on worker exit (SIGKILL), so no orphan survives.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inject } from "vitest";
import { TEST_ENV } from "./env";
import { REPO_ROOT } from "./paths";
import { onFileTeardown, testDbUrl } from "./db";
import { sandboxDir } from "./sandbox";

export interface ChildApi {
  url: string;
  pid: number;
  /** The child's own cwd (inside the test's sandbox): public/, csv/, logs/ land here. */
  cwd: string;
  stdout(): string;
  stderr(): string;
  /** Resolves true as soon as stdout+stderr match `re`, false after `ms`. */
  waitForOutput(re: RegExp, ms?: number): Promise<boolean>;
  alive(): boolean;
  stop(): Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

export type Deadline<T> = { timedOut: true } | { timedOut: false; value: T };

/** Race a promise against a deadline; never rejects because of the deadline. */
export async function withDeadline<T>(
  p: Promise<T>,
  ms: number
): Promise<Deadline<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Deadline<T>>((ok) => {
    timer = setTimeout(() => ok({ timedOut: true }), ms);
  });
  try {
    return await Promise.race([
      p.then((value) => ({ timedOut: false as const, value })),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** fetch with a deadline: aborts the request and resolves { timedOut: true } instead of hanging. */
export async function fetchWithDeadline(
  url: string,
  init: RequestInit = {},
  ms = 5_000
): Promise<{
  timedOut: boolean;
  response?: Response;
  body?: string;
  error?: unknown;
}> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("deadline")), ms);
  try {
    const response = await fetch(url, { ...init, signal: ctrl.signal });
    const body = await response.text();
    return { timedOut: false, response, body };
  } catch (error) {
    if (ctrl.signal.aborted) return { timedOut: true };
    return { timedOut: false, error };
  } finally {
    clearTimeout(timer);
  }
}

const ENTRY = resolve(
  REPO_ROOT,
  "packages/api/test/support/child-api-entry.ts"
);
const DIST_ENTRY = resolve(
  REPO_ROOT,
  "packages/api/test/support/child-api-dist-entry.mjs"
);
// node + the tsx loader in ONE process (the tsx CLI would add a wrapper process that a
// SIGKILL does not reach, leaving an orphan)
const TSX_LOADER = pathToFileURL(
  resolve(REPO_ROOT, "node_modules/tsx/dist/loader.mjs")
).href;
const live = new Set<ChildProcess>();
let exitHookInstalled = false;

export async function startChildApi(
  opts: {
    config?: Record<string, unknown>;
    culturemapConfig?: boolean;
    processHandlers?: boolean;
    env?: Record<string, string>;
    readyTimeoutMs?: number;
    build?: "dist";
  } = {}
): Promise<ChildApi> {
  const cwd = mkdtempSync(join(sandboxDir(), "child-api-"));
  for (const d of [
    "public",
    "csv",
    "logs",
    "packages/api/src/types",
    "packages/api/graphql",
  ])
    mkdirSync(join(cwd, d), { recursive: true });
  const dist = opts.build === "dist";
  // @culturemap/core from src (the in-process tests use src too; dist may be stale or missing)
  const tsconfig = join(cwd, "tsconfig.child.json");
  if (!dist) {
    writeFileSync(
      tsconfig,
      JSON.stringify({
        compilerOptions: {
          target: "es2022",
          module: "esnext",
          moduleResolution: "node",
          esModuleInterop: true,
          allowJs: true,
          baseUrl: REPO_ROOT,
          paths: { "@culturemap/core": ["packages/core/src/index.ts"] },
        },
      })
    );
  }

  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? cwd,
    ...TEST_ENV,
    DATABASE_URL: testDbUrl(),
    CM_CHILD_ADMIN_URL: inject("dbAdminUrl"),
    CM_CHILD_CULTUREMAP: opts.culturemapConfig === false ? "0" : "1",
    CM_CHILD_PROCESS_HANDLERS: opts.processHandlers === false ? "0" : "1",
    ...(opts.config ? { CM_CHILD_CONFIG: JSON.stringify(opts.config) } : {}),
    ...(opts.env ?? {}),
  };

  if (!dist) env.TSX_TSCONFIG_PATH = tsconfig;
  const child = spawn(
    process.execPath,
    dist ? [DIST_ENTRY] : ["--import", TSX_LOADER, ENTRY],
    { cwd, env, stdio: ["ignore", "pipe", "pipe"] }
  );
  live.add(child);
  if (!exitHookInstalled) {
    exitHookInstalled = true;
    process.on("exit", () => {
      for (const c of live) c.kill("SIGKILL");
    });
  }
  let out = "";
  let err = "";
  let exited: { code: number | null; signal: NodeJS.Signals | null } | null =
    null;
  const exitP = new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>((ok) =>
    child.on("exit", (code, signal) => {
      exited = { code, signal };
      live.delete(child);
      ok(exited);
    })
  );
  const { stdout, stderr } = child;
  if (!stdout || !stderr || child.pid === undefined)
    throw new Error("the child API did not start with piped output");
  const { pid } = child;
  stdout.on("data", (b) => {
    out += b.toString();
  });
  stderr.on("data", (b) => {
    err += b.toString();
  });

  const stop = async () => {
    if (exited) return exited;
    child.kill("SIGTERM");
    const r = await withDeadline(exitP, 3_000);
    if (r.timedOut) {
      child.kill("SIGKILL");
      return exitP;
    }
    return r.value;
  };
  onFileTeardown(async () => {
    await stop();
  });

  const ready = await withDeadline(
    new Promise<string>((ok, fail) => {
      const check = () => {
        const m = /CM_CHILD_API_READY (\S+)/.exec(out);
        if (m) ok(m[1]);
      };
      stdout.on("data", check);
      // the readiness promise is the consumer: a rejection reaches the caller through fail()
      void exitP.then((e) =>
        fail(
          new Error(
            `child API exited before ready (code ${e.code}, signal ${e.signal}):\n${err.slice(-2000)}`
          )
        )
      );
    }),
    opts.readyTimeoutMs ?? 60_000
  );
  if (ready.timedOut) {
    await stop();
    throw new Error(`child API not ready in time:\n${err.slice(-2000)}`);
  }

  const waitForOutput = async (re: RegExp, ms = 5_000) => {
    const deadline = performance.now() + ms;
    while (performance.now() < deadline) {
      if (re.test(out + err)) return true;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    return re.test(out + err);
  };

  return {
    url: ready.value,
    pid,
    cwd,
    stdout: () => out,
    stderr: () => err,
    waitForOutput,
    alive: () => !exited,
    stop,
  };
}
