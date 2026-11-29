/**
 * Repo check: the build step of a full run (scripts/test/incremental-build.mjs) decides between an
 * incremental and a clean `tsc -b` from the list of source files. Pure decisions, plus the step on
 * temporary trees with the effects (Prisma client, tsc) replaced by fakes: no build runs here and
 * nothing in the real output folders is touched.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  RECORD_NAME,
  collectInputs,
  decideBuild,
  hashInputs,
  parseRecord,
  recordText,
  runBuildStep,
} from "../incremental-build.mjs";
import { repoPath } from "./support";

const cfg = (path: string, text = "{}") => ({ path, text });

describe("incremental-build: decisions", () => {
  it("hashes the same inputs the same way, in any order, and notices a changed list or config", () => {
    const a = hashInputs({
      files: ["b.ts", "a.ts"],
      configs: [cfg("x.json", "1"), cfg("y.json")],
    });
    expect(
      hashInputs({
        files: ["a.ts", "b.ts"],
        configs: [cfg("y.json"), cfg("x.json", "1")],
      })
    ).toBe(a);
    expect(
      hashInputs({
        files: ["a.ts"],
        configs: [cfg("x.json", "1"), cfg("y.json")],
      })
    ).not.toBe(a);
    expect(
      hashInputs({
        files: ["a.ts", "c.ts"],
        configs: [cfg("x.json", "1"), cfg("y.json")],
      })
    ).not.toBe(a);
    expect(
      hashInputs({
        files: ["a.ts", "b.ts"],
        configs: [cfg("x.json", "2"), cfg("y.json")],
      })
    ).not.toBe(a);
  });

  it.each([
    ["no folder to look at", [], "clean: no record"],
    ["a missing record", ["h", null, "h"], "clean: no record"],
    [
      "a differing record",
      ["h", "old", "h"],
      "clean: source file list changed",
    ],
    [
      "a missing and a differing record",
      ["old", null, "h"],
      "clean: no record",
    ],
  ])("builds clean on %s", (_name, records, reason) => {
    expect(
      decideBuild({ hash: "h", records: records as (string | null)[] })
    ).toEqual({ clean: true, reason });
  });

  it("builds incrementally only when every folder holds the current hash", () => {
    expect(decideBuild({ hash: "h", records: ["h", "h", "h"] })).toEqual({
      clean: false,
      reason: "incremental",
    });
  });

  it("reads only its own record format; anything else is no record", () => {
    expect(parseRecord(recordText("abc"))).toBe("abc");
    for (const bad of [
      "",
      "not json",
      "{}",
      '{"version":99,"hash":"abc"}',
      '{"version":1}',
      "null",
    ])
      expect(parseRecord(bad), bad).toBeNull();
  });
});

describe("incremental-build: inputs of the real repo", () => {
  it("lists the sources of the three projects and their output folders; seed assets are not inputs", () => {
    const { files, outDirs, configs } = collectInputs(repoPath("."));
    expect(files).toContain("packages/core/src/index.ts");
    expect(files.some((f) => f.startsWith("packages/api/src/"))).toBe(true);
    expect(files.some((f) => f.startsWith("apps/api/src/"))).toBe(true);
    expect(
      files.some((f) => f.startsWith("packages/api/src/db/seed/dev/assets/"))
    ).toBe(false);
    expect(files.some((f) => /(^|\/)test\//.test(f))).toBe(false);
    expect(outDirs.map((d) => d.replace(`${repoPath(".")}/`, ""))).toEqual([
      "packages/core/dist",
      "packages/api/dist",
      "apps/api/build",
    ]);
    const paths = configs.map((c) => c.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "tsconfig.json",
        "tsconfig.base.json",
        "packages/core/tsconfig.build.json",
      ])
    );
  });
});

describe("incremental-build: the step", () => {
  let root: string;
  let logs: string[];
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const OUT = ["packages/core/dist", "packages/api/dist", "apps/api/build"];
  let tscStatus: number;
  let calls: string[];
  const step = (over: Record<string, unknown> = {}) =>
    runBuildStep({
      root,
      ensureClient: () => calls.push("client"),
      runTsc: () => {
        calls.push("tsc");
        for (const d of OUT) write(`${d}/index.js`, "built");
        return { status: tscStatus, secs: "0.1" };
      },
      log: (l: string) => logs.push(l),
      ...over,
    });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cm-build-step-"));
    logs = [];
    calls = [];
    tscStatus = 0;
    symlinkSync(repoPath("node_modules"), join(root, "node_modules"));
    write("package.json", "{}");
    write(
      "tsconfig.base.json",
      '{"compilerOptions":{"target":"esnext","module":"nodenext","strict":true}}'
    );
    write(
      "tsconfig.json",
      JSON.stringify({
        files: [],
        references: [
          { path: "./a/tsconfig.build.json" },
          { path: "./b/tsconfig.build.json" },
          { path: "./c/tsconfig.build.json" },
        ],
      })
    );
    for (const [i, p] of ["a", "b", "c"].entries()) {
      write(
        `${p}/tsconfig.build.json`,
        JSON.stringify({
          extends: "../tsconfig.base.json",
          compilerOptions: {
            composite: true,
            rootDir: "./src",
            outDir: "./out",
          },
          include: ["src"],
          exclude: ["src/skip"],
        })
      );
      write(`${p}/src/index.ts`, `export const n${i} = ${i};\n`);
    }
    write("a/src/skip/ignored.ts", "export {};\n");
    OUT.length = 0;
    OUT.push("a/out", "b/out", "c/out");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const mtimes = () =>
    OUT.map((d) => statSync(join(root, d, RECORD_NAME)).mtimeMs);

  it("builds clean without a record, writes the record into every folder, then builds incrementally and rewrites nothing", async () => {
    const first = step();
    expect(first).toMatchObject({ status: 0, detail: "clean: no record" });
    expect(calls).toEqual(["client", "tsc"]);
    for (const d of OUT)
      expect(existsSync(join(root, d, RECORD_NAME))).toBe(true);

    const before = mtimes();
    await new Promise((r) => setTimeout(r, 20));
    calls = [];
    const second = step();
    expect(second).toMatchObject({ status: 0, detail: "incremental" });
    expect(logs.join("\n")).toContain("=== build: incremental");
    expect(mtimes()).toEqual(before);
  });

  it("deletes the output folders only for a clean build", () => {
    step();
    for (const d of OUT) write(`${d}/stale.js`, "leftover of a deleted source");
    step(); // unchanged list: incremental, nothing deleted
    for (const d of OUT)
      expect(existsSync(join(root, d, "stale.js"))).toBe(true);
    rmSync(join(root, "b/src/index.ts"));
    write("b/src/other.ts", "export {};\n"); // a rename
    const r = step();
    expect(r.detail).toBe("clean: source file list changed");
    for (const d of OUT)
      expect(existsSync(join(root, d, "stale.js"))).toBe(false);
  });

  it("builds clean when one folder lost its record (a hand-run clean build, or a deleted folder)", () => {
    step();
    rmSync(join(root, "c/out"), { recursive: true });
    expect(step().detail).toBe("clean: no record");
  });

  it("builds clean when a record is unreadable", () => {
    step();
    write(`${OUT[1]}/${RECORD_NAME}`, "{ half a recor");
    expect(step().detail).toBe("clean: no record");
  });

  it("a file outside include or inside exclude does not change the list; a changed config does", () => {
    step();
    write("a/src/skip/more.ts", "export {};\n");
    write("a/notes.ts", "export {};\n");
    expect(step().detail).toBe("incremental");
    write(
      "a/tsconfig.build.json",
      JSON.stringify({
        extends: "../tsconfig.base.json",
        compilerOptions: { composite: true, rootDir: "./src", outDir: "./out" },
        include: ["src"],
        exclude: [],
      })
    );
    expect(step().detail).toBe("clean: source file list changed");
  });

  it("reports a failed tsc with its status and writes no record", () => {
    tscStatus = 2;
    const r = step();
    expect(r).toMatchObject({ status: 2, detail: "clean: no record" });
    for (const d of OUT)
      expect(existsSync(join(root, d, RECORD_NAME))).toBe(false);
    tscStatus = 0;
    expect(step().detail).toBe("clean: no record");
  });

  it("keeps the record of the last good build when an incremental build fails", () => {
    step();
    const text = readFileSync(join(root, OUT[0], RECORD_NAME), "utf8");
    tscStatus = 1;
    expect(step()).toMatchObject({ status: 1, detail: "incremental" });
    expect(readFileSync(join(root, OUT[0], RECORD_NAME), "utf8")).toBe(text);
  });

  it("fails the step, without running tsc, when the Prisma client cannot be made current", () => {
    const r = step({
      ensureClient: () => {
        throw new Error("prisma generate failed (exit 1)");
      },
    });
    expect(r.status).toBe(1);
    expect(calls).not.toContain("tsc");
    expect(logs.join("\n")).toContain("prisma generate failed");
  });

  it("makes the client current before it reads the list (generated files are inputs)", () => {
    const order: string[] = [];
    step({
      ensureClient: () => order.push("client"),
      inputs: (r: string) => {
        order.push("inputs");
        return collectInputs(r);
      },
    });
    expect(order).toEqual(["client", "inputs"]);
  });
});
