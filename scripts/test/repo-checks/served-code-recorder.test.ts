/**
 * Repo check: the served-code recorder of the browser project (scripts/test/served-code-recorder.mjs):
 * hashing, the syntax check on good and broken module code, the report format written for a broken body,
 * the import-failure log and the plugin's pass-through of a response. Real files in a temporary folder,
 * no browser.
 */
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_REPORTS,
  checkModuleSyntax,
  collectImportFailures,
  createRecorder,
  graphUrl,
  hashBody,
  lineColumn,
  pathOf,
  reasonOf,
  safeName,
  servedCodeRecorder,
} from "../served-code-recorder.mjs";

const dirs: string[] = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "served-code-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const GOOD = 'import a from "/a.js";\nexport const x = await a;\n';
const BROKEN = 'import a from "/a.js";\nexport const x = a\nfoo(1,\n';

function info(url: string, over: Record<string, unknown> = {}) {
  return {
    url,
    status: 200,
    headers: { "content-type": "text/javascript" },
    bytes: 10,
    declaredLength: 10,
    finished: true,
    ...over,
  };
}

describe("served-code recorder: pure parts", () => {
  it("hashes equal bodies equally and different ones differently", () => {
    expect(hashBody(Buffer.from("a"))).toBe(hashBody("a"));
    expect(hashBody("a")).not.toBe(hashBody("b"));
    expect(hashBody("a")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("strips the cache buster from URLs and keeps other queries", () => {
    expect(pathOf("/x.ts?browserv=1&v=2")).toBe("/x.ts");
    expect(graphUrl("/x.ts?browserv=1")).toBe("/x.ts");
    expect(graphUrl("/x.ts?t=5&import&browserv=1")).toBe("/x.ts?import");
    expect(safeName("/@fs/a b/c.tsx?x=1")).toBe("fs_a_b_c.tsx");
  });

  it("takes the reason line of a parser message", () => {
    expect(reasonOf("Parse failed with 1 error:\nExpected `)`\n1: x")).toBe(
      "Expected `)`"
    );
    expect(reasonOf("boom")).toBe("boom");
  });

  it("finds line and column of an offset", () => {
    expect(lineColumn("ab\ncd", 4)).toEqual({ line: 2, column: 2 });
    expect(lineColumn("ab", 0)).toEqual({ line: 1, column: 1 });
  });

  it("accepts module code, including top-level await", () => {
    expect(checkModuleSyntax(GOOD)).toBeNull();
  });

  it("reports a broken module with message, position and snippet", () => {
    const r = checkModuleSyntax(BROKEN);
    expect(r?.message).toMatch(/Parse failed/);
    expect(r?.line).toBeGreaterThanOrEqual(2);
    expect(r?.snippet).toContain("foo(1,");
  });

  it("reports a statement outside a function as a syntax error", () => {
    expect(checkModuleSyntax("return 1;")?.message).toMatch(/return/);
  });

  it("collects only Failed-to-import errors of files", () => {
    const out = collectImportFailures([
      {
        filepath: "/a.test.tsx",
        projectName: "browser",
        result: {
          errors: [
            {
              message: "Failed to import test file /a.test.tsx",
              cause: { message: "SyntaxError: x" },
              stack: "s",
            },
          ],
        },
      },
      { filepath: "/b.test.tsx", result: { errors: [{ message: "boom" }] } },
      { filepath: "/c.test.tsx" },
    ]);
    expect(out).toEqual([
      {
        file: "/a.test.tsx",
        project: "browser",
        message: "Failed to import test file /a.test.tsx",
        cause: "SyntaxError: x",
        stack: "s",
      },
    ]);
  });
});

describe("served-code recorder: records", () => {
  it("writes nothing for good code and logs the response", () => {
    const dir = tmp();
    const lines: string[] = [];
    const rec = createRecorder({
      dir: join(dir, "served-code"),
      stderr: (l) => lines.push(l),
    });
    const out = rec.record(info("/a.js?browserv=1"), Buffer.from(GOOD));
    expect(out.syntax).toBeNull();
    expect(lines).toEqual([]);
    expect(existsSync(join(dir, "served-code"))).toBe(false);
    expect(rec.log).toHaveLength(1);
    expect(rec.log[0]).toMatchObject({
      url: "/a.js?browserv=1",
      status: 200,
      hash: hashBody(GOOD),
      finished: true,
    });
  });

  it("writes body, report and stored transforms for a broken body, and one stderr line", () => {
    const dir = join(tmp(), "served-code");
    const lines: string[] = [];
    let t = 0;
    const rec = createRecorder({
      dir,
      stderr: (l) => lines.push(l),
      now: () => (t += 100),
    });
    rec.record(info("/src/m.ts?browserv=1"), Buffer.from(GOOD));
    const out = rec.record(
      info("/src/m.ts?browserv=2", {
        finished: false,
        bytes: 7,
        declaredLength: 40,
      }),
      Buffer.from(BROKEN),
      () => [
        { environment: "client", code: GOOD },
        { environment: "ssr", code: null },
      ]
    );
    expect(out.syntax).not.toBeNull();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^\[served-code\] unparsable module served: \/src\/m\.ts\?browserv=2 .*finished=false, declared=40/
    );

    const [folder] = readdirSync(dir);
    expect(folder).toBe("01-src_m.ts");
    const files = readdirSync(join(dir, folder)).sort();
    expect(files).toEqual([
      "report.json",
      "served-body.js",
      "stored-transform-client.js",
    ]);
    expect(readFileSync(join(dir, folder, "served-body.js"), "utf8")).toBe(
      BROKEN
    );
    const report = JSON.parse(
      readFileSync(join(dir, folder, "report.json"), "utf8")
    );
    expect(report).toMatchObject({
      url: "/src/m.ts?browserv=2",
      status: 200,
      servedBytes: 7,
      declaredLength: 40,
      responseFinished: false,
      complete: false,
      servedHash: hashBody(BROKEN),
    });
    expect(report.syntaxError.message).toMatch(/Parse failed/);
    expect(report.storedTransform).toEqual([
      {
        environment: "client",
        bytes: Buffer.byteLength(GOOD),
        hash: hashBody(GOOD),
        sameAsServed: false,
        syntaxError: null,
        file: "stored-transform-client.js",
      },
      {
        environment: "ssr",
        bytes: null,
        hash: null,
        sameAsServed: null,
        syntaxError: null,
        file: null,
      },
    ]);
    expect(report.earlierResponsesForThisPath).toHaveLength(1);
    expect(report.earlierResponsesForThisPath[0]).toMatchObject({
      hash: hashBody(GOOD),
      ms: 100,
    });
  });

  it("parses a distinct body once and writes one report for repeats", () => {
    const dir = join(tmp(), "served-code");
    const lines: string[] = [];
    const rec = createRecorder({ dir, stderr: (l) => lines.push(l) });
    for (let i = 0; i < 3; i++)
      rec.record(info(`/m.js?browserv=${i}`), Buffer.from(BROKEN));
    expect(lines).toHaveLength(1);
    expect(readdirSync(dir)).toHaveLength(1);
    expect(rec.parseErrors).toBe(1);
    expect(rec.log).toHaveLength(3);
  });

  it("caps the number of written reports", () => {
    const dir = join(tmp(), "served-code");
    const rec = createRecorder({ dir, stderr: () => undefined });
    for (let i = 0; i < MAX_REPORTS + 5; i++)
      rec.record(info(`/m${i}.js`), Buffer.from(`${BROKEN}// ${i}`));
    expect(readdirSync(dir)).toHaveLength(MAX_REPORTS);
  });

  it("a failing writer prints a line and does not throw", () => {
    const lines: string[] = [];
    // a file where the folder should be: mkdir fails
    const dir = join(tmp(), "served-code");
    const rec = createRecorder({
      dir: join(dir, "x\0y"),
      stderr: (l) => lines.push(l),
    });
    expect(() => rec.record(info("/m.js"), Buffer.from(BROKEN))).not.toThrow();
    expect(lines.join("\n")).toMatch(/could not write the report/);
  });

  it("writes the import failures and the response log, and nothing when there are none", () => {
    const dir = join(tmp(), "served-code");
    const lines: string[] = [];
    const rec = createRecorder({ dir, stderr: (l) => lines.push(l) });
    rec.record(info("/a.js"), Buffer.from(GOOD));
    expect(rec.writeImportFailures([])).toBeNull();
    expect(existsSync(dir)).toBe(false);

    rec.writeImportFailures([
      {
        file: "/t.tsx",
        project: "browser",
        message: "Failed to import test file /t.tsx",
        cause: "SyntaxError",
        stack: "",
      },
    ]);
    const failures = JSON.parse(
      readFileSync(join(dir, "import-failures.json"), "utf8")
    );
    expect(failures.unparsableBodiesServed).toBe(0);
    expect(failures.note).toMatch(/browser side|after the server handed/);
    const log = JSON.parse(
      readFileSync(join(dir, "response-log.json"), "utf8")
    );
    expect(log.log).toHaveLength(1);
    expect(lines[0]).toMatch(
      /1 browser test file\(s\) failed to import; unparsable bodies served: 0/
    );
  });
});

describe("served-code recorder: the plugin", () => {
  function fakeResponse(type: string | null, statusCode = 200) {
    const res = new EventEmitter() as EventEmitter & {
      statusCode: number;
      writableFinished: boolean;
      getHeaders: () => Record<string, string>;
      setHeader: (k: string, v: string) => void;
      write: (chunk: string | Buffer) => boolean;
      end: (chunk?: string | Buffer) => void;
    };
    const headers: Record<string, string> = type
      ? { "content-type": type }
      : {};
    const sent: Buffer[] = [];
    res.statusCode = statusCode;
    res.writableFinished = false;
    res.getHeaders = () => ({ ...headers });
    res.setHeader = (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    };
    res.write = (chunk: string | Buffer) => {
      sent.push(Buffer.from(chunk));
      return true;
    };
    res.end = (chunk?: string | Buffer) => {
      if (chunk) sent.push(Buffer.from(chunk));
      res.writableFinished = true;
      res.emit("finish");
      res.emit("close");
    };
    return { res, sent };
  }

  function setup() {
    const reportDir = tmp();
    const plugin = servedCodeRecorder({ reportDir }) as unknown as {
      configureServer(server: unknown): void;
    };
    let mw: (
      req: { method: string; url: string },
      res: unknown,
      next: () => void
    ) => void = () => undefined;
    plugin.configureServer({
      middlewares: { use: (fn: typeof mw) => (mw = fn) },
      environments: {
        client: {
          moduleGraph: {
            urlToModuleMap: new Map([
              ["/m.js", { transformResult: { code: GOOD } }],
            ]),
          },
        },
      },
    });
    return { reportDir, mw };
  }

  it("passes the bytes through unchanged and reports a broken module", () => {
    const { reportDir, mw } = setup();
    const { res, sent } = fakeResponse("text/javascript");
    let nexted = false;
    mw({ method: "GET", url: "/m.js?browserv=1" }, res, () => {
      nexted = true;
    });
    expect(nexted).toBe(true);
    res.setHeader("content-length", String(Buffer.byteLength(BROKEN)));
    res.write(BROKEN.slice(0, 10));
    res.end(BROKEN.slice(10));
    expect(Buffer.concat(sent).toString()).toBe(BROKEN);
    const [folder] = readdirSync(join(reportDir, "served-code"));
    const report = JSON.parse(
      readFileSync(
        join(reportDir, "served-code", folder, "report.json"),
        "utf8"
      )
    );
    expect(report.complete).toBe(true);
    expect(report.storedTransform[0]).toMatchObject({
      environment: "client",
      sameAsServed: false,
    });
  });

  it("ignores non-JavaScript responses and non-GET requests", () => {
    const { reportDir, mw } = setup();
    const html = fakeResponse("text/html");
    mw({ method: "GET", url: "/" }, html.res, () => undefined);
    html.res.end("<html>return 1;");
    const post = fakeResponse("text/javascript");
    mw({ method: "POST", url: "/m.js" }, post.res, () => undefined);
    post.res.end(BROKEN);
    expect(existsSync(join(reportDir, "served-code"))).toBe(false);
  });

  it("keeps serving when the recorder itself fails", () => {
    const { mw } = setup();
    const { res, sent } = fakeResponse("text/javascript");
    res.getHeaders = () => {
      throw new Error("no headers");
    };
    mw({ method: "GET", url: "/m.js" }, res, () => undefined);
    expect(() => res.end(GOOD)).not.toThrow();
    expect(Buffer.concat(sent).toString()).toBe(GOOD);
  });
});
