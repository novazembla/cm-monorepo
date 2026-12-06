/**
 * `npm run e2e:serve-api` – the API from source on a throwaway Postgres, seeded with the dev seed,
 * for the frontend's e2e (values for the frontend: packages/api/src/db/seed/dev/README.md).
 *
 * 1. Refuses to start when an earlier run is alive or the port is busy; cleans up after a dead run.
 * 2. Builds @culturemap/core when its dist is missing or older than its source.
 * 3. Claims e2e/.serve-api.state.json (a second start is refused), starts Postgres (own container), migrates.
 * 4. Sets the environment and the working directory (a fresh temp dir with no `.env`) BEFORE the
 *    first import of any API module, runs the dev seed in-process, then starts the API.
 * 5. Prints `READY http://127.0.0.1:4599` on stdout only after a real GraphQL request to itself
 *    succeeded. Everything else it says goes to stderr, prefixed `[serve-api]`.
 * 6. SIGTERM, SIGINT and SIGHUP stop the container and remove the state file before exit. A failing
 *    exit stops the container too but keeps the state file and the working directory; the next
 *    start reads them and cleans both up.
 *
 * Differences between branches are in ./serve-api-branch.ts only.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createConnection, createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  BASE_ENV,
  afterExpress,
  assertDbUrl,
  configureApi,
  ensurePrerequisites,
  migrate,
  startPostgres,
  type BranchPostgres,
} from "./serve-api-branch";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const PORT = 4599;
const API_URL = `http://127.0.0.1:${PORT}`;
const FRONTEND_ORIGIN = "http://127.0.0.1:4502";
const STATE_FILE = resolve(REPO_ROOT, "e2e/.serve-api.state.json");
const DB_NAME = "cm_e2e";
const TMP_PREFIX = "cm-serve-api-";
const SHUTDOWN_DEADLINE_MS = 20_000;
const READY_TIMEOUT_MS = 30_000;

const SERVE_ENV: Record<string, string> = {
  NODE_ENV: "test",
  API_PORT: String(PORT),
  BASE_URL_API: API_URL,
  BASE_URL_FRONTEND: FRONTEND_ORIGIN,
  BASE_URL_BACKEND: "http://127.0.0.1:9",
  CORS_ALLOWED_ORIGINS: FRONTEND_ORIGIN,
  JWT_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
  // the same value as the website's e2e API
  PREVIEW_KEY:
    "7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57",
  CRON_JOBS_DISABLED: "1",
};

const log = (msg: string) => console.error(`[serve-api] ${msg}`);

interface State {
  pid: number;
  apiUrl: string;
  port: number;
  containerId?: string;
  databaseUrl?: string;
  cwd?: string;
  branch: string;
  startedAt: string;
  readyAt?: string;
}

let state: State | undefined;
let pg: BranchPostgres | undefined;
let pgStart: Promise<unknown> | undefined;
let tmpCwd: string | undefined;
let stopping: Promise<never> | undefined;

const writeState = () => {
  if (state) writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
};

const git = (...args: string[]): string => {
  try {
    return execFileSync("git", args, { cwd: REPO_ROOT, stdio: "pipe" })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
};

/** True when `pid` is a live process whose command line names this entry point (not a reused pid). */
const isServeApi = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
  } catch (err) {
    if ((err as { code?: string }).code !== "EPERM") return false;
  }
  try {
    return execFileSync("ps", ["-o", "command=", "-p", String(pid)], {
      stdio: "pipe",
    })
      .toString()
      .includes("serve-api");
  } catch {
    return false;
  }
};

function shutdown(code: number): Promise<never> {
  if (stopping !== undefined) {
    log("already stopping");
    return stopping;
  }
  stopping = (async (): Promise<never> => {
    log(`stopping (exit ${code})`);
    setTimeout(() => {
      log("shutdown took too long, exiting");
      process.exit(1);
    }, SHUTDOWN_DEADLINE_MS).unref();
    try {
      await pgStart?.catch(() => undefined);
      if (pg) await pg.stop();
    } catch (err) {
      log(`container stop failed: ${(err as Error)?.message}`);
      code = code || 1;
    }
    try {
      // a failing exit keeps the state file (and the working directory): the next start reads both and cleans up
      if (code === 0 && existsSync(STATE_FILE)) {
        const onDisk = JSON.parse(readFileSync(STATE_FILE, "utf8"));
        if (onDisk.pid === process.pid) rmSync(STATE_FILE, { force: true });
      }
    } catch {
      // unreadable state file: leave it for the next start to clean up
    }
    if (tmpCwd) {
      process.chdir(REPO_ROOT);
      if (code === 0) rmSync(tmpCwd, { recursive: true, force: true });
      else
        log(`working directory and state file kept for debugging: ${tmpCwd}`);
    }
    process.exit(code);
  })();
  return stopping;
}

/** An earlier run: alive means refuse, dead means remove what it left behind. */
function checkEarlierRun(): void {
  if (!existsSync(STATE_FILE)) return;
  let old: Partial<State> = {};
  try {
    old = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    // unreadable: treated as stale
  }
  if (old.pid && isServeApi(old.pid)) {
    log(
      `already running (pid ${old.pid}, ${old.apiUrl ?? API_URL}, state file ${STATE_FILE}); stop it first`
    );
    process.exit(1);
  }
  log(
    `removing what a dead earlier run left behind (state file ${STATE_FILE})`
  );
  if (old.containerId && /^[0-9a-f]{12,64}$/.test(old.containerId)) {
    try {
      execFileSync("docker", ["rm", "-f", old.containerId], {
        stdio: "ignore",
      });
    } catch {
      // already gone
    }
  }
  if (
    old.cwd &&
    dirname(old.cwd) === tmpdir() &&
    basename(old.cwd).startsWith(TMP_PREFIX)
  ) {
    rmSync(old.cwd, { recursive: true, force: true });
  }
  rmSync(STATE_FILE, { force: true });
}

/** Claims the state file atomically; a second start in the same window finds it and is refused. */
function claimStateFile(): void {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(
        STATE_FILE,
        JSON.stringify({ pid: process.pid, startedAt: state?.startedAt }),
        { flag: "wx" }
      );
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== "EEXIST") throw err;
      checkEarlierRun();
    }
  }
  log(`could not claim the state file ${STATE_FILE}`);
  process.exit(1);
}

const connectable = (): Promise<boolean> =>
  new Promise((done) => {
    const socket = createConnection({ host: "127.0.0.1", port: PORT });
    socket.once("connect", () => {
      socket.destroy();
      done(true);
    });
    socket.once("error", () => done(false));
  });

const listenable = (): Promise<boolean> =>
  new Promise((done) => {
    const server = createServer();
    server.once("error", () => done(false));
    server.listen({ host: "127.0.0.1", port: PORT }, () =>
      server.close(() => done(true))
    );
  });

async function assertPortFree(): Promise<void> {
  if ((await connectable()) || !(await listenable())) {
    log(`port ${PORT} on 127.0.0.1 is in use; nothing started`);
    process.exit(1);
  }
}

const newestMtime = (dir: string): number => {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    newest = Math.max(
      newest,
      entry.isDirectory() ? newestMtime(path) : statSync(path).mtimeMs
    );
  }
  return newest;
};

/** Builds @culturemap/core when its dist is missing or older than its source (the API loads the dist). */
function ensureCoreBuilt(): void {
  const dist = resolve(REPO_ROOT, "packages/core/dist/index.js");
  const src = resolve(REPO_ROOT, "packages/core/src");
  if (existsSync(dist) && statSync(dist).mtimeMs >= newestMtime(src)) return;
  log("building @culturemap/core");
  execFileSync("npm", ["run", "package:core:build"], {
    cwd: REPO_ROOT,
    stdio: ["ignore", 2, 2],
  });
  if (!existsSync(dist))
    throw new Error("core build produced no dist/index.js");
}

/** READY only after the API answers a real GraphQL request with the frontend's CORS header. */
async function waitUntilServing(): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let last = "no answer";
  while (Date.now() < deadline) {
    if (stopping !== undefined) await stopping;
    try {
      const res = await fetch(`${API_URL}/graphql`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: FRONTEND_ORIGIN,
        },
        body: JSON.stringify({ query: "{ __typename }" }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        data?: { __typename?: string };
      };
      if (
        res.status === 200 &&
        body?.data?.__typename === "Query" &&
        res.headers.get("access-control-allow-origin") === FRONTEND_ORIGIN
      )
        return;
      last = `status ${res.status}`;
    } catch (err) {
      last = (err as Error)?.message ?? String(err);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `the API did not answer within ${READY_TIMEOUT_MS} ms (${last})`
  );
}

/** The parts of the dynamically imported API modules this entry point uses. */
type SeedModule = { run(args: string[]): Promise<unknown> };
type ApiConfigModule = {
  getApiConfig(): { db: { url: string } };
  updateApiConfig(update: Record<string, unknown>): unknown;
};
type ConfigModule = Pick<ApiConfigModule, "getApiConfig">;
type ExpressHandler = (
  req: unknown,
  res: { send(body: string): unknown }
) => unknown;
type ApiModule = {
  app: { get(path: string, handler: ExpressHandler): unknown };
  config: ApiConfigModule;
  initializeExpressApp(): void;
  startApi(): Promise<unknown>;
};

const SIGNAL_EVENTS = [
  "SIGTERM",
  "SIGINT",
  "SIGHUP",
  "uncaughtException",
  "unhandledRejection",
] as const;

async function main(): Promise<void> {
  checkEarlierRun();
  await assertPortFree();
  state = {
    pid: process.pid,
    apiUrl: API_URL,
    port: PORT,
    branch: "",
    startedAt: new Date().toISOString(),
  };
  claimStateFile();

  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"] as const)
    process.on(sig, () => {
      log(`received ${sig}`);
      void shutdown(0);
    });
  process.on("uncaughtException", (err) => {
    log(`uncaught exception: ${err?.stack ?? err}`);
    void shutdown(1);
  });

  const branch = `${git("rev-parse", "--abbrev-ref", "HEAD")} ${git("rev-parse", "--short", "HEAD")}`;
  log(`branch ${branch}`);
  state.branch = branch;
  writeState();

  ensureCoreBuilt();
  ensurePrerequisites();
  if (stopping !== undefined) await stopping;

  tmpCwd = mkdtempSync(join(tmpdir(), TMP_PREFIX));
  state.cwd = tmpCwd;
  for (const d of ["public", "csv", "logs"]) mkdirSync(join(tmpCwd, d));

  const started = startPostgres(DB_NAME);
  pgStart = started;
  pg = await started;
  state.containerId = pg.containerId;
  state.databaseUrl = pg.url;
  writeState();
  log(`postgres up (${pg.containerId.slice(0, 12)})`);
  if (stopping !== undefined) await stopping;
  const containerUrl = pg.url;
  assertDbUrl(pg.url, containerUrl);
  migrate(pg.url);
  if (stopping !== undefined) await stopping;

  Object.assign(process.env, BASE_ENV, SERVE_ENV, { DATABASE_URL: pg.url });
  assertDbUrl(process.env.DATABASE_URL, containerUrl);
  // config computes its paths from the cwd at load and the logger opens ./logs
  process.chdir(tmpCwd);

  const seed = (await import(
    resolve(REPO_ROOT, "packages/api/src/db/seed/dev/index.ts")
  )) as SeedModule;
  const config = (await import(
    resolve(REPO_ROOT, "packages/api/src/config/index.ts")
  )) as ConfigModule;
  assertDbUrl(config.getApiConfig().db.url, containerUrl);
  log("seeding");
  await seed.run(["--reset"]);
  if (stopping !== undefined) await stopping;

  const api = (await import(
    resolve(REPO_ROOT, "packages/api/src/index.ts")
  )) as ApiModule;
  await configureApi(api);
  assertDbUrl(api.config.getApiConfig().db.url, containerUrl);
  api.initializeExpressApp();
  api.app.get("/health", (_req, res) => res.send("ok"));
  api.app.get("/", (_req, res) => res.send("ok"));
  afterExpress(api);

  // startApi() installs the API's process lifetime (signals, uncaught errors), which would exit
  // before our shutdown could stop the container; only our own handlers stay
  const emitter: NodeJS.EventEmitter = process;
  const before = new Map(
    SIGNAL_EVENTS.map((e) => [e, new Set(emitter.listeners(e))])
  );
  await api.startApi();
  for (const e of SIGNAL_EVENTS)
    for (const l of emitter.listeners(e))
      if (!before.get(e)?.has(l))
        emitter.removeListener(e, l as (...args: unknown[]) => void);

  await waitUntilServing();
  state.readyAt = new Date().toISOString();
  writeState();
  console.log(`READY ${API_URL}`);
}

main().catch((err) => {
  log(`failed: ${err?.stack ?? err}`);
  void shutdown(1);
});
