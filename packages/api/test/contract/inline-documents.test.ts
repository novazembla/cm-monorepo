/**
 * C3 (test plan Appendix B): every inline gql`…` document in apps/backend/src
 * parses and is valid against the schema the API serves. The collector reads
 * the sources by regex and fails loudly on `${` interpolations.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { GraphQLSchema } from "graphql";
import {
  collectInlineGql,
  extractGqlTemplates,
  graphql,
  loadRuntimeSchema,
  parseInline,
} from "./collect-documents";

const { validate } = graphql;

const inline = collectInlineGql();

let schema: GraphQLSchema;
beforeAll(async () => {
  schema = await loadRuntimeSchema();
});

describe("contract: inline gql documents of the admin SPA (C3)", () => {
  it("C3 the collector finds the inline documents (10 on 2026-11-18)", () => {
    expect(inline.length).toBeGreaterThanOrEqual(10);
    expect(inline.map((d) => d.file)).toContain(
      "apps/backend/src/modules/Events/Index.tsx"
    );
    expect(inline.map((d) => d.file)).toContain(
      "apps/backend/src/modules/Events/Update.tsx"
    );
  });

  // biome-ignore lint/suspicious/noTemplateCurlyInString: the title names the ${…} interpolation the collector rejects
  it("C3 the collector fails loudly on a ${…} interpolation", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a gql source text with a ${…} interpolation, as the collector sees it
    const src = "const q = gql`\n  query x { ...F }\n  ${FRAGMENT}\n`;";
    expect(() => extractGqlTemplates(src, "synthetic.tsx")).toThrow(
      /synthetic\.tsx gql template #1 \(q\) contains a \$\{…\} interpolation/
    );
  });

  it.each(
    inline.map((d) => [`${d.id}${d.variable ? ` (${d.variable})` : ""}`, d])
  )("C3 %s is valid against the schema", (_label, d) => {
    expect(validate(schema, parseInline(d)).map((e) => e.message)).toEqual([]);
  });
});
