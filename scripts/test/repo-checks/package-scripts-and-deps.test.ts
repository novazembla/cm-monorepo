/**
 * package.json hygiene: scripts name files, scripts and Node options that exist; local `file:`
 * dependencies point somewhere; every package the source imports is declared; the deployment Node
 * version matches `engines`. Read-only: reads files, spawns only `node --help`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { importSpecifiers, isBuiltin, isRelative, packageName, sourceFiles, specifierResolves } from "./imports";
import { readRepoJson, repoPath } from "./support";

const WORKSPACES = ["apps/api", "apps/backend", "packages/api", "packages/core"];
const PACKAGE_JSONS = ["package.json", ...WORKSPACES.map((w) => `${w}/package.json`)];

type Pkg = { name: string; scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
const pkg = (p: string): Pkg => readRepoJson(p);
const scriptsOf = (p: string) => Object.entries(pkg(p).scripts ?? {});
const declared = (p: Pkg) => new Set(Object.keys({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies }));

/** Build output (`dist/`, `build/`) does not exist in a fresh clone; check the source it is built from. */
const sourceOf = (path: string) => path.replace(/(^|\/)(dist|build)(\/|$)/, "$1src$3").replace(/\.js$/, ".ts");

/** Tokens of a script that name a repo path: `./x`, `../x`, or a path below a top-level repo folder. */
const pathTokens = (cmd: string) =>
  cmd
    .split(/[\s"'`;&|()]+/)
    .map((t) => t.replace(/\\+$/, ""))
    .filter((t) => /^\.{1,2}\/[\w@./-]*$/.test(t) || /^(apps|packages|scripts|e2e|docs)\/[\w@./-]+$/.test(t))
    .filter((t) => !/^\.\/\.env/.test(t)); // local env files are machine config, not repo files

describe("package.json scripts", () => {
  it("[BUG] F43 every file path named in a package.json script exists (build output checked against its source)", () => {
    const missing: string[] = [];
    for (const p of PACKAGE_JSONS) {
      const base = dirname(repoPath(p));
      for (const [name, cmd] of scriptsOf(p)) {
        for (const t of pathTokens(cmd)) {
          const candidates = [join(base, t), join(base, sourceOf(t))];
          if (!candidates.some((c) => existsSync(c))) missing.push(`${p} › ${name}: ${t}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("[BUG] F43 every npm run call in a package.json script names an existing script", () => {
    const byWorkspace = new Map(PACKAGE_JSONS.map((p) => [pkg(p).name, p]));
    const missing: string[] = [];
    for (const p of PACKAGE_JSONS) {
      for (const [name, cmd] of scriptsOf(p)) {
        for (const m of cmd.matchAll(/npm run ([\w:.-]+)((?:\s+(?:-w|--workspace)[ =][\w@/.-]+)?)/g)) {
          const ws = /(?:-w|--workspace)[ =]([\w@/.-]+)/.exec(m[2])?.[1];
          const target = ws ? byWorkspace.get(ws) : p;
          if (!target || !(m[1] in (pkg(target).scripts ?? {}))) missing.push(`${p} › ${name}: npm run ${m[1]}${ws ? ` -w ${ws}` : ""}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("[BUG] F43 every option passed to node in a package.json script is an option of the current Node", () => {
    const help = execFileSync(process.execPath, ["--help"], { encoding: "utf8" });
    const known = new Set([...help.matchAll(/--[a-z0-9][a-z0-9-]*/g)].map((m) => m[0]));
    const unknown: string[] = [];
    for (const p of PACKAGE_JSONS) {
      for (const [name, cmd] of scriptsOf(p)) {
        const tokens = cmd.split(/\s+/);
        tokens.forEach((tok, i) => {
          if (tok !== "node") return;
          // Node's own options come before the script path; collect them up to the first path.
          for (const t of tokens.slice(i + 1)) {
            if (/^\.{0,2}\//.test(t) || /\.(m?js|ts)$/.test(t)) break;
            const opt = /^(--[\w-]+)/.exec(t)?.[1];
            if (opt && !known.has(opt)) unknown.push(`${p} › ${name}: ${opt}`);
          }
        });
      }
    }
    expect(unknown).toEqual([]);
  });
});

describe("package.json dependencies", () => {
  it("[BUG] F43 every file: dependency points to an existing directory relative to its package.json", () => {
    const dangling: string[] = [];
    for (const p of PACKAGE_JSONS) {
      const json = pkg(p);
      for (const [dep, spec] of Object.entries({ ...json.dependencies, ...json.devDependencies })) {
        if (!spec.startsWith("file:")) continue;
        const target = join(dirname(repoPath(p)), spec.slice("file:".length));
        if (!(existsSync(target) && statSync(target).isDirectory())) dangling.push(`${p} › ${dep}: ${spec}`);
      }
    }
    expect(dangling).toEqual([]);
  });

  it("[BUG] F43 every installed package imported by workspace source is declared in that workspace's or the root package.json", () => {
    const rootDeclared = declared(pkg("package.json"));
    const undeclared = new Set<string>();
    for (const ws of WORKSPACES) {
      const own = declared(pkg(`${ws}/package.json`));
      for (const file of sourceFiles(`${ws}/src`)) {
        for (const spec of importSpecifiers(file)) {
          if (isRelative(spec) || isBuiltin(spec) || spec.startsWith("~/") || spec.includes(":")) continue;
          // `.prisma/client` is the client that `prisma generate` writes for the declared `@prisma/client`.
          if (spec.startsWith(".prisma/")) continue;
          // A specifier that resolves nowhere is a broken import, not an undeclared dependency.
          if (!specifierResolves(spec, file)) continue;
          const name = packageName(spec);
          if (!own.has(name) && !rootDeclared.has(name)) undeclared.add(`${ws}: ${name}`);
        }
      }
    }
    expect([...undeclared].sort()).toEqual([]);
  });

  it("[BUG] F43 the deployment Node version in .platform.app.yaml satisfies engines.node", () => {
    const engines = (pkg("package.json") as any).engines?.node as string;
    const minMajor = Number(/>=\s*v?(\d+)/.exec(engines)?.[1]);
    expect(minMajor).toBeGreaterThan(0);
    const yaml = readFileSync(repoPath(".platform.app.yaml"), "utf8");
    const platformMajor = Number(/^type:\s*['"]?nodejs:(\d+)/m.exec(yaml)?.[1]);
    expect(platformMajor).toBeGreaterThanOrEqual(minMajor);
  });
});
