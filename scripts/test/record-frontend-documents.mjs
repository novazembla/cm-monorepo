#!/usr/bin/env node
/**
 * record-frontend-documents – records the GraphQL documents of the public frontend into
 * packages/api/test/fixtures/frontend/documents.json (the only reader is
 * packages/api/test/support/frontend-documents.ts; tests never read the frontend).
 *
 * Usage:
 *   node scripts/test/record-frontend-documents.mjs [--frontend <dir>] [--check]
 *   npm run fixtures:frontend:record
 *
 *   --frontend <dir>  the frontend checkout (default: ../frontend next to the repo; read-only)
 *   --check           write nothing, exit 1 if the documents differ from the committed fixture
 *
 * Only the frontend's app code is read. Skipped: every directory whose name starts with a dot
 * (build output such as .next-e2e, .git, editor and tool folders), node_modules and test-results at
 * any depth, and the top-level directories test, work, planning and docs. Those hold the frontend's
 * test code (mocks with their own gql templates), scratch files and documents, not the documents the
 * app sends.
 *
 * The script only reads files in the frontend and runs `git rev-parse HEAD` and
 * `git status --porcelain` there. It records, per document: name, file, operation, root fields,
 * variables, the printed source and whether the frontend sends the preview token (an
 * `authorization: Bearer` header) together with it.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FIXTURE = resolve(
  REPO_ROOT,
  "packages/api/test/fixtures/frontend/documents.json"
);
const SKIP_ANYWHERE = new Set(["node_modules", "test-results"]);
const SKIP_TOP_LEVEL = new Set(["test", "work", "planning", "docs"]);
const EXTS = [".ts", ".tsx", ".js", ".jsx"];

/** the only interpolation the frontend uses: a plain template string exported from another file */
const INTERPOLATIONS = { settingsQueryPartial: "graphql/settings.ts" };

const { parse, print, Kind } = createRequire(
  resolve(REPO_ROOT, "packages/api/package.json")
)("graphql");

const fail = (msg) => {
  console.error(`record-frontend-documents: ${msg}`);
  process.exit(1);
};

const args = process.argv.slice(2);
const check = args.includes("--check");
const fi = args.indexOf("--frontend");
const frontend = resolve(
  fi >= 0 ? (args[fi + 1] ?? "") : resolve(REPO_ROOT, "../frontend")
);
if (!existsSync(frontend) || !statSync(frontend).isDirectory())
  fail(`frontend directory not found: ${frontend}`);

const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (entry.startsWith(".") || SKIP_ANYWHERE.has(entry)) continue;
      if (dir === frontend && SKIP_TOP_LEVEL.has(entry)) continue;
      out.push(...walk(p));
    } else if (EXTS.some((e) => p.endsWith(e))) out.push(p);
  }
  return out.sort();
};

const rel = (p) => relative(frontend, p).split("\\").join("/");

/** the object literal that starts at the "{" at `start` (brace matching; ${…} in templates balances) */
const objectAt = (text, start) => {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error("unbalanced braces after .query(");
};

const interpolationValues = {};
for (const [name, file] of Object.entries(INTERPOLATIONS)) {
  const path = join(frontend, file);
  if (!existsSync(path))
    fail(`interpolation ${name}: source file ${file} is missing`);
  const m = new RegExp(`export\\s+const\\s+${name}\\s*=\\s*\`([^\`]*)\``).exec(
    readFileSync(path, "utf8")
  );
  if (!m)
    fail(
      `interpolation ${name}: no \`export const ${name} = \\\`…\\\`\` in ${file}`
    );
  if (m[1].includes("${"))
    fail(`interpolation ${name} in ${file} itself contains an interpolation`);
  interpolationValues[name] = m[1];
}

const ASSIGNED =
  /(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*gql\s*`([^`]*)`/g;
const documents = [];
const previewByName = new Map(); // variable -> Set(files that send the token)
const bearerFiles = [];

for (const path of walk(frontend)) {
  const file = rel(path);
  const text = readFileSync(path, "utf8");
  const total = (text.match(/\bgql\s*`/g) ?? []).length;
  let found = 0;
  ASSIGNED.lastIndex = 0;
  let m;
  for (m = ASSIGNED.exec(text); m; m = ASSIGNED.exec(text)) {
    found += 1;
    const [, name, raw] = m;
    const used = [];
    const resolved = raw.replace(/\$\{\s*([^}]*?)\s*\}/g, (_all, expr) => {
      if (!(expr in interpolationValues))
        fail(`${file} ${name}: unknown interpolation \${${expr}}`);
      if (!used.includes(expr)) used.push(expr);
      return interpolationValues[expr];
    });
    let doc;
    try {
      doc = parse(resolved);
    } catch (e) {
      fail(`${file} ${name}: does not parse (${e.message})`);
    }
    const ops = doc.definitions.filter(
      (d) => d.kind === Kind.OPERATION_DEFINITION
    );
    if (ops.length !== 1 || doc.definitions.length !== 1)
      fail(`${file} ${name}: expected exactly one operation and no fragments`);
    const op = ops[0];
    documents.push({
      name,
      file,
      operation: op.operation,
      operationName: op.name?.value ?? null,
      rootFields: op.selectionSet.selections
        .filter((s) => s.kind === Kind.FIELD)
        .map((s) => s.name.value),
      variables: (op.variableDefinitions ?? []).map((v) => ({
        name: v.variable.name.value,
        type: print(v.type),
      })),
      interpolations: used,
      preview: false,
      previewSentFrom: [],
      source: print(doc),
    });
  }
  if (found !== total)
    fail(
      `${file}: gql template not assigned to a variable (${total} gql templates, ${found} assigned)`
    );

  if (/\bBearer\b/.test(text)) bearerFiles.push({ file, text });
  // build-time reads go through the website's queryForBuild helper; older code called client.query
  const QUERY_CALL = /(?:\.query|\bqueryForBuild)\(\s*\{/g;
  let q;
  for (q = QUERY_CALL.exec(text); q; q = QUERY_CALL.exec(text)) {
    const block = objectAt(text, q.index + q[0].length - 1);
    if (!/authorization:\s*`Bearer /.test(block)) continue;
    const id = /\bquery:\s*([A-Za-z_$][\w$]*)/.exec(block);
    if (!id)
      fail(
        `${file}: a .query({…}) block sends a Bearer token but names no query identifier`
      );
    if (!previewByName.has(id[1])) previewByName.set(id[1], new Set());
    previewByName.get(id[1]).add(file);
  }
}

const names = new Set();
for (const d of documents) {
  if (names.has(d.name)) fail(`duplicate document variable name ${d.name}`);
  names.add(d.name);
}
for (const [name, files] of previewByName) {
  const d = documents.find((x) => x.name === name);
  if (!d) fail(`a Bearer block sends ${name}, which is no recorded document`);
  d.preview = true;
  d.previewSentFrom = [...files].sort();
}
for (const { file } of bearerFiles) {
  const known = [...previewByName.values()].some((s) => s.has(file));
  if (!known)
    fail(
      `${file} contains "Bearer" but no recognised .query({…}) or queryForBuild({…}) block`
    );
}

const lt = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
documents.sort((a, b) => lt(a.file, b.file) || lt(a.name, b.name));

const git = (...a) => {
  try {
    return execFileSync("git", ["-C", frontend, ...a], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    }).trim();
  } catch {
    return null;
  }
};
const docFiles = [...new Set(documents.map((d) => d.file))];
const status = git("status", "--porcelain", "--", ...docFiles);

const result = {
  about:
    "GraphQL documents of the public frontend (../frontend, read-only). Re-record with npm run fixtures:frontend:record; never edit by hand.",
  frontendCommit: git("rev-parse", "HEAD"),
  frontendDocumentFilesDirty: status === null ? false : status.length > 0,
  interpolations: INTERPOLATIONS,
  documents,
};

// The recorded file is JSON and sits outside the formatter's scope (test/fixtures), so the stdin path names a
// path inside the scope: the project's JSON style applies.
const text = execFileSync(
  resolve(REPO_ROOT, "node_modules/.bin/biome"),
  ["format", "--stdin-file-path=scripts/recorded-documents.json"],
  {
    cwd: REPO_ROOT,
    encoding: "utf8",
    input: JSON.stringify(result),
  }
);

if (check) {
  if (!existsSync(FIXTURE)) fail("no committed fixture to check against");
  const committed = JSON.parse(readFileSync(FIXTURE, "utf8"));
  if (
    JSON.stringify(committed.documents) !== JSON.stringify(result.documents)
  ) {
    console.error(
      "record-frontend-documents: the frontend's documents differ from the committed fixture; re-record and review the diff"
    );
    process.exit(1);
  }
  console.log(
    `record-frontend-documents: ${documents.length} documents match the fixture`
  );
} else {
  writeFileSync(FIXTURE, text);
  console.log(
    `record-frontend-documents: wrote ${documents.length} documents (${documents.filter((d) => d.preview).length} preview) to ${relative(REPO_ROOT, FIXTURE)}`
  );
}
