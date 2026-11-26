/**
 * Contract collectors (WP2, test plan Appendix B C1–C3, C7). No DB, no server.
 *
 *   const schema = await loadRuntimeSchema();          // the schema the API serves
 *   const core = collectCoreDocuments(await import("@culturemap/core"));  // [{ name, doc }]
 *   const inline = collectInlineGql();                 // every gql`…` in apps/backend/src (*.ts, *.tsx)
 *   const used = collectSpaCoreImports();              // `…GQL` names the SPA imports from @culturemap/core
 *   rootFieldsOf(doc)                                  // [{ operation: "query", field: "events" }]
 *
 * The inline collector reads the sources with a regex. It throws when a template
 * contains an interpolation (`${`), because such a document cannot be validated
 * from the source text (test plan §10 risks: "collector fails loudly on `${`").
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import type { DocumentNode, GraphQLSchema } from "graphql";
import { REPO_ROOT } from "../support/paths";

/**
 * The instance of `graphql` that Node itself loads (`index.mjs`, picked by the
 * `module-sync` condition even for `require`) – the one the schema is built
 * with. Vitest could otherwise resolve another build for test imports, and
 * graphql refuses schema objects from "another module or realm". Use this for
 * every call that receives the runtime schema.
 */
export const graphql = createRequire(import.meta.url)(
  "graphql"
) as typeof import("graphql");
const { Kind, parse } = graphql;

export const BACKEND_SRC = resolve(REPO_ROOT, "apps/backend/src");

export async function loadRuntimeSchema(): Promise<GraphQLSchema> {
  // the schema the API serves
  const mod = await import("../../src/schema/schema");
  return mod.schema as unknown as GraphQLSchema;
}

export const isDocumentNode = (v: unknown): v is DocumentNode =>
  !!v &&
  typeof v === "object" &&
  (v as { kind?: unknown }).kind === Kind.DOCUMENT &&
  Array.isArray((v as DocumentNode).definitions);

/** Every DocumentNode exported by @culturemap/core, sorted by export name. */
export function collectCoreDocuments(
  core: Record<string, unknown>
): { name: string; doc: DocumentNode }[] {
  return Object.entries(core)
    .filter(([, v]) => isDocumentNode(v))
    .map(([name, v]) => ({ name, doc: v as DocumentNode }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p, exts));
    else if (exts.some((e) => p.endsWith(e))) out.push(p);
  }
  return out.sort();
}

export interface InlineDocument {
  /** "<repo-relative file>#<n>" (n = 1-based index of the template in the file) */
  id: string;
  file: string;
  /** name of the variable the template is assigned to, if any */
  variable?: string;
  source: string;
}

const GQL_TEMPLATE =
  /(?:(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*)?\bgql\s*`([^`]*)`/g;

/** Extract the gql`…` templates of one source text. Throws on `${` interpolation. */
export function extractGqlTemplates(
  text: string,
  file: string
): InlineDocument[] {
  const out: InlineDocument[] = [];
  let m: RegExpExecArray | null;
  let n = 0;
  GQL_TEMPLATE.lastIndex = 0;
  while ((m = GQL_TEMPLATE.exec(text))) {
    n += 1;
    const source = m[2];
    if (source.includes("${")) {
      throw new Error(
        `[contract collector] ${file} gql template #${n}${m[1] ? ` (${m[1]})` : ""} contains a \${…} interpolation; ` +
          "it cannot be validated from the source text. Move the fragment into the document or extend the collector."
      );
    }
    out.push({ id: `${file}#${n}`, file, variable: m[1], source });
  }
  return out;
}

/** Every inline gql`…` document in apps/backend/src (*.ts, *.tsx). */
export function collectInlineGql(root: string = BACKEND_SRC): InlineDocument[] {
  const out: InlineDocument[] = [];
  for (const f of walk(root, [".ts", ".tsx"])) {
    const text = readFileSync(f, "utf8");
    if (!/\bgql\s*`/.test(text)) continue;
    out.push(...extractGqlTemplates(text, relative(REPO_ROOT, f)));
  }
  return out;
}

const CORE_IMPORT =
  /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']@culturemap\/core["']/g;

/** Names ending in `GQL` that apps/backend/src imports from @culturemap/core, with the importing files. */
export function collectSpaCoreImports(
  root: string = BACKEND_SRC
): Map<string, string[]> {
  const used = new Map<string, string[]>();
  for (const f of walk(root, [".ts", ".tsx"])) {
    const text = readFileSync(f, "utf8");
    CORE_IMPORT.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CORE_IMPORT.exec(text))) {
      for (const part of m[1].split(",")) {
        const name = part
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0]
          .trim();
        if (!name.endsWith("GQL")) continue;
        const files = used.get(name) ?? [];
        files.push(relative(REPO_ROOT, f));
        used.set(name, files);
      }
    }
  }
  return used;
}

export const parseInline = (d: InlineDocument): DocumentNode => parse(d.source);

/** Top-level fields of every operation in a document (fragments spread at the root are not used in this codebase). */
export function rootFieldsOf(
  doc: DocumentNode
): { operation: "query" | "mutation" | "subscription"; field: string }[] {
  const out: {
    operation: "query" | "mutation" | "subscription";
    field: string;
  }[] = [];
  for (const def of doc.definitions) {
    if (def.kind !== Kind.OPERATION_DEFINITION) continue;
    for (const sel of def.selectionSet.selections) {
      if (sel.kind === Kind.FIELD && sel.name.value !== "__typename")
        out.push({ operation: def.operation, field: sel.name.value });
    }
  }
  return out;
}
