/**
 * served-code-recorder – a Vite plugin for the browser project that watches every JavaScript module the
 * Vitest browser server sends and keeps the evidence if one of them cannot be parsed.
 *
 * Why: in full runs a browser test file sometimes fails with "Failed to import test file …/setup/browser.ts"
 * because of a SyntaxError that differs per run. The error names the setup file, not the module that failed
 * to parse, and nobody knows whether the server produced broken code or the browser got or cached it
 * broken. This recorder answers: which module, the code as the server handed it to the socket, whether the
 * server's own stored transform result of that module was broken too, whether the response was complete,
 * when it happened and what was served for that URL before.
 *
 * What it does (it never changes a response, a result or the exit code):
 *   - wraps `res.write` / `res.end` of every GET and copies the chunks of JavaScript responses; when the
 *     response is closed it keeps URL, time, status, size, a hash of the body, declared length and whether it
 *     finished. The body itself is dropped after the check.
 *   - parses each distinct body once (by hash) as an ES module with Vite's own parser. On a parse error it
 *     writes `test-results/<run id>/served-code/<n>-<name>/` (body, report.json, stored transform results)
 *     at once and prints one `[served-code] …` line on stderr.
 *   - at the end of the run, if a browser test file failed with "Failed to import test file" it writes
 *     `import-failures.json` (the errors, with the browser's own message) and `response-log.json` (every
 *     response of the run in short form), also when nothing unparsable was served: then the damage is on the
 *     browser side (cache or transport).
 *   - a failure inside the recorder prints one line and goes on.
 *
 * What it cannot see: bytes after they left the server (network, the browser's cache), responses the
 * server never routes through its middleware, and what the browser parsed. It records what the server
 * handed to the socket.
 *
 * The pure parts (hashing, the syntax check, the record format) are exported for
 * scripts/test/repo-checks/served-code-recorder.test.ts.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseAst } from "vite";

/** Longest body that is copied for a check; a bigger response is logged but not parsed. */
export const MAX_BODY_BYTES = 32 * 1024 * 1024;
/** Responses kept in the run's log (oldest dropped first). */
export const MAX_LOG_ENTRIES = 20000;
/** Earlier responses kept per path. */
export const MAX_HISTORY_PER_PATH = 30;
/** Distinct broken bodies written per run. */
export const MAX_REPORTS = 20;
/** Characters of code kept around the error position in report.json. */
export const SNIPPET_RADIUS = 300;

const JS_TYPE = /javascript|ecmascript/i;

/** sha-256 of the body, first 16 hex characters: enough to tell bodies apart within one run. */
export function hashBody(body) {
  return createHash("sha256").update(body).digest("hex").slice(0, 16);
}

/** URL without the per-import cache buster the browser client adds. */
export function pathOf(url) {
  const q = `${url}`.indexOf("?");
  return q === -1 ? `${url}` : `${url}`.slice(0, q);
}

/** The URL for module-graph lookups: `?browserv=` and `?t=` stripped, other queries kept. */
export function graphUrl(url) {
  const [path, query = ""] = `${url}`.split("?");
  const kept = query
    .split("&")
    .filter((p) => p && !/^(browserv|t)(=|$)/.test(p));
  return kept.length ? `${path}?${kept.join("&")}` : path;
}

/** Line and column (both 1-based, counted in UTF-16 units like `pos`) of an offset in `code`. */
export function lineColumn(code, pos) {
  const before = code.slice(0, Math.max(0, pos));
  const line = before.split("\n").length;
  return { line, column: pos - (before.lastIndexOf("\n") + 1) + 1 };
}

/**
 * Parse `code` as an ES module. Returns null when it parses, else
 * `{ message, pos, line, column, snippet }`. `parse` is injectable (Vite's `parseAst` by default).
 */
export function checkModuleSyntax(code, parse = parseAst) {
  try {
    parse(code, { lang: "js" });
    return null;
  } catch (err) {
    const message = `${err?.message ?? err}`;
    const pos = typeof err?.pos === "number" ? err.pos : null;
    const where = pos === null ? {} : lineColumn(code, pos);
    return {
      message,
      pos,
      line: where.line ?? null,
      column: where.column ?? null,
      snippet:
        pos === null
          ? code.slice(0, SNIPPET_RADIUS * 2)
          : code.slice(Math.max(0, pos - SNIPPET_RADIUS), pos + SNIPPET_RADIUS),
    };
  }
}

/** The reason line of a parser message ("Parse failed with 1 error:" comes first). */
export function reasonOf(message) {
  const lines = `${message}`.split("\n");
  return (
    /^Parse failed/.test(lines[0]) && lines[1] ? lines[1] : lines[0]
  ).trim();
}

/** File-system safe name of a URL path, for the report folder. */
export function safeName(url) {
  return (
    pathOf(url)
      .replace(/[^\w.-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(-80) || "root"
  );
}

/** One log entry in its short form. */
export function logEntry(info, ms, hash) {
  return {
    ms: Math.round(ms),
    url: info.url,
    status: info.status,
    bytes: info.bytes,
    declared: info.declaredLength,
    hash,
    finished: info.finished,
    ...(info.skipped ? { skipped: info.skipped } : {}),
  };
}

/**
 * The recorder without any server in it.
 * @param {{ dir: string, parse?: Function, now?: () => number, stderr?: (line: string) => void,
 *           startedAtIso?: string }} options  `now` returns milliseconds since the run's start.
 */
export function createRecorder({
  dir,
  parse = parseAst,
  now = () => performance.now(),
  stderr = (line) => process.stderr.write(`${line}\n`),
  startedAtIso = new Date().toISOString(),
}) {
  /** @type {any[]} */
  const log = [];
  /** @type {Map<string, any[]>} */
  const history = new Map();
  /** hash -> syntax result (null = parses). Bounded: a hash is 16 characters and a result is small. */
  const checked = new Map();
  let reports = 0;
  let parseErrors = 0;
  let reportsDropped = 0;

  function remember(entry) {
    log.push(entry);
    if (log.length > MAX_LOG_ENTRIES) log.shift();
    const key = pathOf(entry.url);
    const list = history.get(key) ?? [];
    list.push(entry);
    if (list.length > MAX_HISTORY_PER_PATH) list.shift();
    history.set(key, list);
  }

  /**
   * Record one finished (or closed) response. `body` is a Buffer or null (not JavaScript, too big).
   * `lookupStored(url)` returns `[{ environment, code }]`, the server's own stored transform results.
   * Returns the syntax error when the body does not parse.
   */
  function record(info, body, lookupStored = () => /** @type {any[]} */ ([])) {
    const ms = now();
    let hash = null;
    let syntax = null;
    if (body) {
      hash = hashBody(body);
      if (checked.has(hash)) syntax = checked.get(hash);
      else {
        syntax = checkModuleSyntax(body.toString("utf8"), parse);
        checked.set(hash, syntax);
        if (syntax) parseErrors += 1;
        if (syntax) {
          if (reports < MAX_REPORTS) {
            reports += 1;
            writeReport(info, body, hash, syntax, ms, lookupStored);
          } else reportsDropped += 1;
        }
      }
    }
    const entry = logEntry(info, ms, hash);
    if (syntax) entry.syntaxError = reasonOf(syntax.message);
    const earlier = [...(history.get(pathOf(info.url)) ?? [])];
    remember(entry);
    return { syntax, entry, earlier };
  }

  function writeReport(info, body, hash, syntax, ms, lookupStored) {
    const folder = join(
      dir,
      `${String(reports).padStart(2, "0")}-${safeName(info.url)}`
    );
    try {
      mkdirSync(folder, { recursive: true });
      const served = body.toString("utf8");
      const found = lookupStored(info.url) ?? [];
      const stored = found.map((s) => {
        const code = s.code ?? null;
        return {
          environment: s.environment,
          bytes: code === null ? null : Buffer.byteLength(code),
          hash: code === null ? null : hashBody(code),
          sameAsServed: code === null ? null : code === served,
          syntaxError:
            code === null
              ? null
              : (checkModuleSyntax(code, parse)?.message ?? null),
          file: code === null ? null : `stored-transform-${s.environment}.js`,
        };
      });
      for (const s of found) {
        if (typeof s.code === "string")
          writeFileSync(
            join(folder, `stored-transform-${s.environment}.js`),
            s.code
          );
      }
      writeFileSync(join(folder, "served-body.js"), body);
      writeFileSync(
        join(folder, "report.json"),
        `${JSON.stringify(
          {
            url: info.url,
            servedAt: new Date().toISOString(),
            msSinceProcessStart: Math.round(ms),
            status: info.status,
            headers: info.headers,
            servedBytes: info.bytes,
            declaredLength: info.declaredLength,
            responseFinished: info.finished,
            complete:
              info.finished &&
              (info.declaredLength === null ||
                info.declaredLength === info.bytes),
            servedHash: hash,
            syntaxError: syntax,
            storedTransform: stored,
            earlierResponsesForThisPath: history.get(pathOf(info.url)) ?? [],
          },
          null,
          2
        )}\n`
      );
      const where =
        syntax.line === null ? "" : ` at ${syntax.line}:${syntax.column}`;
      stderr(
        `[served-code] unparsable module served: ${info.url} (${info.bytes} bytes, status ${info.status}, finished=${info.finished}, declared=${info.declaredLength}, hash ${hash}, +${Math.round(ms)} ms): ${reasonOf(syntax.message)}${where} -> ${folder}`
      );
    } catch (err) {
      stderr(
        `[served-code] could not write the report for ${info.url}: ${err?.message ?? err}`
      );
    }
  }

  /**
   * At the end of the run: import failures of browser test files. Writes nothing when there are none.
   * `failures` is `[{ file, project, message, cause, stack }]`.
   */
  function writeImportFailures(failures) {
    if (!failures.length) return null;
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, "import-failures.json"),
        `${JSON.stringify(
          {
            startedAt: startedAtIso,
            unparsableBodiesServed: parseErrors,
            note:
              parseErrors === 0
                ? "No served body failed to parse: the damage happened after the server handed the code over (browser cache or transport), or in a module the middleware did not see."
                : "See the numbered folders for the unparsable bodies.",
            failures,
          },
          null,
          2
        )}\n`
      );
      writeFileSync(
        join(dir, "response-log.json"),
        `${JSON.stringify({ droppedReports: reportsDropped, log }, null, 1)}\n`
      );
      stderr(
        `[served-code] ${failures.length} browser test file(s) failed to import; unparsable bodies served: ${parseErrors}; log written to ${dir}`
      );
    } catch (err) {
      stderr(
        `[served-code] could not write the import failures: ${err?.message ?? err}`
      );
    }
    return { unparsableBodiesServed: parseErrors };
  }

  return {
    record,
    writeImportFailures,
    get parseErrors() {
      return parseErrors;
    },
    get log() {
      return log;
    },
  };
}

function toBuffer(chunk, encoding) {
  if (chunk === undefined || chunk === null || typeof chunk === "function")
    return null;
  if (typeof chunk === "string")
    return Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8");
  return Buffer.from(chunk.buffer ?? chunk, chunk.byteOffset, chunk.byteLength);
}

/** Failed-import errors of browser test files from Vitest's state (`vitest.state.getFiles()`). */
export function collectImportFailures(files) {
  const out = [];
  for (const file of files ?? []) {
    for (const err of file?.result?.errors ?? []) {
      if (!/Failed to import test file/.test(`${err?.message ?? ""}`)) continue;
      out.push({
        file: file.filepath,
        project: file.projectName,
        message: err.message,
        cause: err.cause?.message ?? err.cause ?? null,
        stack: `${err.stack ?? ""}`.split("\n").slice(0, 12).join("\n"),
      });
    }
  }
  return out;
}

/**
 * The Vite plugin. `reportDir` is the run's report folder (`test-results/<run id>`).
 * @param {{ reportDir: string }} options
 */
export function servedCodeRecorder({ reportDir }) {
  const dir = join(reportDir, "served-code");
  const recorder = createRecorder({ dir });
  const warn = (what, err) => {
    try {
      process.stderr.write(
        `[served-code] recorder error in ${what}: ${err?.message ?? err}\n`
      );
    } catch {
      // nothing left to do
    }
  };
  const registered = new WeakSet();
  return {
    name: "cm:served-code-recorder",
    configureVitest({ vitest }) {
      try {
        if (registered.has(vitest)) return;
        registered.add(vitest);
        vitest.onClose(() => {
          try {
            recorder.writeImportFailures(
              collectImportFailures(vitest.state.getFiles())
            );
          } catch (err) {
            warn("onClose", err);
          }
        });
      } catch (err) {
        warn("configureVitest", err);
      }
    },
    configureServer(server) {
      const lookupStored = (url) => {
        const found = [];
        try {
          const wanted = graphUrl(url);
          for (const [name, env] of Object.entries(server.environments ?? {})) {
            const mod =
              env.moduleGraph.urlToModuleMap?.get(wanted) ??
              env.moduleGraph.urlToModuleMap?.get(pathOf(wanted));
            if (mod)
              found.push({
                environment: name,
                code: mod.transformResult?.code ?? null,
              });
          }
        } catch (err) {
          warn("stored transform lookup", err);
        }
        return found;
      };
      server.middlewares.use((req, res, next) => {
        try {
          if (req.method !== "GET" || !req.url) return next();
          const url = req.url;
          /** @type {Buffer[] | null} */
          let chunks = null;
          let bytes = 0;
          let decided = false;
          let skipped = null;
          let headers = {};
          const decide = () => {
            if (decided) return;
            decided = true;
            try {
              headers = { ...res.getHeaders() };
              const type = `${headers["content-type"] ?? ""}`;
              if (JS_TYPE.test(type)) chunks = [];
              else return;
              // a compressed body cannot be parsed here: record it, skip the check
              if (headers["content-encoding"]) {
                skipped = `content-encoding ${headers["content-encoding"]}`;
                chunks = null;
              }
            } catch (err) {
              warn("response headers", err);
            }
          };
          const take = (chunk, encoding) => {
            try {
              decide();
              const buf = toBuffer(chunk, encoding);
              if (!buf) return;
              bytes += buf.length;
              if (chunks) {
                if (bytes > MAX_BODY_BYTES) {
                  skipped = `body over ${MAX_BODY_BYTES} bytes`;
                  chunks = null;
                } else chunks.push(buf);
              }
            } catch (err) {
              warn("response capture", err);
            }
          };
          const write = res.write;
          const end = res.end;
          res.write = function (chunk, encoding, ...rest) {
            take(chunk, encoding);
            return write.call(this, chunk, encoding, ...rest);
          };
          res.end = function (chunk, encoding, ...rest) {
            take(chunk, encoding);
            return end.call(this, chunk, encoding, ...rest);
          };
          res.once("close", () => {
            try {
              decide();
              if (!chunks && !skipped) return; // not JavaScript: not logged
              const declared = Number(headers["content-length"]);
              const body = chunks ? Buffer.concat(chunks) : null;
              chunks = null;
              recorder.record(
                {
                  url,
                  status: res.statusCode,
                  headers,
                  bytes,
                  declaredLength: Number.isFinite(declared) ? declared : null,
                  finished: res.writableFinished,
                  skipped,
                },
                body,
                lookupStored
              );
            } catch (err) {
              warn("record", err);
            }
          });
        } catch (err) {
          warn("middleware", err);
        }
        next();
      });
    },
  };
}
