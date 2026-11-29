/**
 * machine-load – what else runs on the machine while a full run does (scripts/test/run-suite.mjs).
 *
 * `snapshotMachine()` takes the load averages and the heavy processes from ANY repo (Vitest,
 * Playwright and its headless browsers, tsc, Vite, npm install/ci, the Prisma CLI, Biome, ... and
 * every process that uses a lot of CPU or memory whatever it is), without the calling process, its
 * children and its parents. Per process: pid, CPU %, memory (MB), elapsed seconds and a short
 * command: the program and its first telling arguments, cut to a fixed length, with secret-looking
 * values masked. Never the environment (`ps` is asked for the argument list only).
 *
 * `ps` is the only source (macOS and Linux). A failing `ps` gives `{ error }` instead of a list and
 * never throws. The parsing and the filter are pure functions (tests:
 * scripts/test/repo-checks/machine-load.test.ts). On macOS `ps` reports a decayed CPU average, not
 * the instant value: good enough to tell "busy" from "idle".
 */
import { execFileSync } from "node:child_process";
import { cpus, loadavg } from "node:os";

export const MAX_COMMAND_LENGTH = 110;
export const MAX_PROCESSES = 15;
/** A process counts as heavy by itself above these, whatever its name. */
export const HEAVY_CPU_PERCENT = 25;
export const HEAVY_RSS_MB = 2048;

const PS_ARGS = ["-Ao", "pid=,ppid=,pcpu=,rss=,etime=,args="];

/** `[[dd-]hh:]mm:ss` -> seconds (NaN-safe: 0 for anything else). */
export function parseElapsed(text) {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(`${text}`.trim());
  if (!m) return 0;
  const [, d = 0, h = 0, mi, s] = m;
  return ((Number(d) * 24 + Number(h)) * 60 + Number(mi)) * 60 + Number(s);
}

/** Parse the output of `ps -Ao pid=,ppid=,pcpu=,rss=,etime=,args=`; lines that do not fit are skipped. */
export function parsePs(text) {
  const out = [];
  for (const line of `${text ?? ""}`.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.,]+)\s+(\d+)\s+(\S+)\s+(.*\S)\s*$/.exec(
      line
    );
    if (!m) continue;
    out.push({
      pid: Number(m[1]),
      ppid: Number(m[2]),
      cpu: Number(m[3].replace(",", ".")), // some locales print a decimal comma
      rssMb: Math.round(Number(m[4]) / 1024),
      elapsedSecs: parseElapsed(m[5]),
      args: m[6],
    });
  }
  return out;
}

/** pids of `selfPid`, all its descendants and all its ancestors. */
export function ownTree(procs, selfPid) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const children = new Map();
  for (const p of procs) {
    const list = children.get(p.ppid) ?? [];
    list.push(p.pid);
    children.set(p.ppid, list);
  }
  const own = new Set([selfPid]);
  const stack = [selfPid];
  while (stack.length) {
    for (const c of children.get(stack.pop()) ?? []) {
      if (!own.has(c)) {
        own.add(c);
        stack.push(c);
      }
    }
  }
  let up = byPid.get(selfPid)?.ppid;
  while (up && up > 0 && !own.has(up)) {
    own.add(up);
    up = byPid.get(up)?.ppid;
  }
  return own;
}

const TOOLS =
  "vitest|playwright|tsc|tsserver|vite|esbuild|rollup|webpack|prisma|biome|jest|tsx|eslint|prettier|next|nodemon|turbo|nx";
// A tool name as program, script or `.bin` entry within the first words of the command line:
// `node …/node_modules/vitest/vitest.mjs run`, `…/.bin/tsc -b`, `npm install`.
const TOOL_WORD = new RegExp(`(^|[\\s/])(${TOOLS})(\\.m?c?js)?(\\s|$|/)`);
const NPM_HEAVY =
  /(^|[\s/])(npm|npx|pnpm|yarn)\s+(install|ci|i|add|update|up|dedupe|rebuild|exec\s+playwright\s+install)(\s|$)/;
const BROWSER =
  /ms-playwright|chrome-headless-shell|--headless|playwright[_-]chromiumdev/i;
const QUIET_PROGRAMS = new Set([
  "vim",
  "nvim",
  "less",
  "more",
  "tail",
  "head",
  "cat",
  "grep",
  "rg",
  "ps",
  "man",
  "ssh",
]);

const programOf = (args) => {
  const first = args.trim().split(/\s+/)[0] ?? "";
  return first.split("/").pop() ?? first;
};

/** Heavy by name (a known tool, a headless browser, a package install) or by use of CPU or memory. */
export function isHeavy(p) {
  if (QUIET_PROGRAMS.has(programOf(p.args))) return false;
  if (p.cpu >= HEAVY_CPU_PERCENT || p.rssMb >= HEAVY_RSS_MB) return true;
  const head = p.args.trim().split(/\s+/).slice(0, 4).join(" ");
  return TOOL_WORD.test(head) || NPM_HEAVY.test(head) || BROWSER.test(p.args);
}

const SECRET_NAME = /(token|secret|passw|pwd|key|auth|credential|cookie)/i;

/** The program and its first telling arguments, secrets masked, paths shortened, cut to `max`. */
export function shortCommand(args, max = MAX_COMMAND_LENGTH) {
  const home = process.env.HOME;
  const tokens = args.trim().split(/\s+/);
  const kept = [];
  let masked = false;
  for (const raw of tokens.slice(0, 7)) {
    let t = raw;
    if (masked) {
      masked = false;
      t = "***";
    } else if (/^--?[\w-]+$/.test(t) && SECRET_NAME.test(t)) {
      masked = true; // the next word is the value
    } else if (/^[\w.-]+=/.test(t) && SECRET_NAME.test(t.split("=")[0])) {
      t = `${t.split("=")[0]}=***`;
    } else if (/^--?[\w-]+=/.test(t) && SECRET_NAME.test(t.split("=")[0])) {
      t = `${t.split("=")[0]}=***`;
    } else if (/:\/\/[^/\s]*:[^@\s]*@/.test(t)) {
      t = t.replace(/(:\/\/[^/\s:]*:)[^@\s]*@/, "$1***@");
    } else if (t.startsWith("/")) {
      const parts = t.split("/").filter(Boolean);
      t = parts.length > 3 ? `…/${parts.slice(-3).join("/")}` : t;
    }
    kept.push(home && t.startsWith(home) ? `~${t.slice(home.length)}` : t);
  }
  const line = kept.join(" ");
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/**
 * The heavy processes outside the own tree, busiest first, at most `limit`.
 * Returns { processes, omitted }.
 */
export function pickHeavy(procs, selfPid, { limit = MAX_PROCESSES } = {}) {
  const own = ownTree(procs, selfPid);
  const heavy = procs
    .filter((p) => !own.has(p.pid) && isHeavy(p))
    .sort((a, b) => b.cpu - a.cpu || b.rssMb - a.rssMb || a.pid - b.pid);
  return {
    processes: heavy.slice(0, limit).map((p) => ({
      pid: p.pid,
      cpu: p.cpu,
      rssMb: p.rssMb,
      elapsedSecs: p.elapsedSecs,
      command: shortCommand(p.args),
    })),
    omitted: Math.max(0, heavy.length - limit),
  };
}

/**
 * { at, load: [1, 5, 15 min], cpus, processes, omitted } or, when `ps` fails, the same without the
 * process list and with `error`. Never throws.
 */
export function snapshotMachine({
  exec = execFileSync,
  selfPid = process.pid,
  now = () => new Date(),
  load = loadavg,
  cpuCount = () => cpus().length,
} = {}) {
  const base = {
    at: now().toISOString(),
    load: load().map((n) => Math.round(n * 100) / 100),
    cpus: cpuCount(),
  };
  try {
    const text = exec("ps", PS_ARGS, {
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C" },
      timeout: 10_000,
      maxBuffer: 64 << 20,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return { ...base, ...pickHeavy(parsePs(text), selfPid) };
  } catch (err) {
    return {
      ...base,
      error: `ps failed: ${`${err?.message ?? err}`.split("\n")[0].slice(0, 120)}`,
    };
  }
}
