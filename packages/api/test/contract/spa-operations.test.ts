/**
 * C7 (test plan Appendix B): the operations the admin SPA uses exist in the
 * schema's root types.
 *
 * "Used by the SPA" = every `…GQL` document apps/backend/src imports from
 * @culturemap/core plus every inline gql`…` document there. For each, the
 * imported name must exist in core, and every top-level field of every
 * operation must be a field of the matching root type (Query / Mutation).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { GraphQLObjectType, GraphQLSchema } from "graphql";
import * as core from "@culturemap/core";
import {
  collectInlineGql,
  collectSpaCoreImports,
  isDocumentNode,
  loadRuntimeSchema,
  parseInline,
  rootFieldsOf,
} from "./collect-documents";

const coreExports = core as Record<string, unknown>;
const imported = [...collectSpaCoreImports().entries()].sort(([a], [b]) =>
  a.localeCompare(b)
);
const inline = collectInlineGql();

let schema: GraphQLSchema;
beforeAll(async () => {
  schema = await loadRuntimeSchema();
});

const missingRootFields = (fields: ReturnType<typeof rootFieldsOf>) => {
  const roots: Record<string, GraphQLObjectType | null | undefined> = {
    query: schema.getQueryType(),
    mutation: schema.getMutationType(),
    subscription: schema.getSubscriptionType(),
  };
  return fields
    .filter(({ operation, field }) => !roots[operation]?.getFields()[field])
    .map(({ operation, field }) => `${operation}.${field}`);
};

describe("contract: operations used by the admin SPA exist in the schema (C7)", () => {
  it("C7 the collector finds the core documents the SPA imports", () => {
    expect(imported.length).toBeGreaterThanOrEqual(40);
    expect(imported.map(([n]) => n)).toEqual(
      expect.arrayContaining([
        "dataImportCreateMutationGQL",
        "dataExportCreateMutationGQL",
        "eventUpdateMutationGQL",
      ])
    );
  });

  it.each(imported.map(([name, files]) => [name, files]))(
    "C7 core %s (imported by the SPA) exists and its root fields are in the schema",
    (name, files) => {
      const doc = coreExports[name];
      expect(
        isDocumentNode(doc),
        `${name} imported by ${files.join(", ")} is not a DocumentNode exported by @culturemap/core`
      ).toBe(true);
      const fields = rootFieldsOf(doc as Parameters<typeof rootFieldsOf>[0]);
      expect(fields.length).toBeGreaterThan(0);
      expect(missingRootFields(fields)).toEqual([]);
    }
  );

  it.each(
    inline.map((d) => [`${d.id}${d.variable ? ` (${d.variable})` : ""}`, d])
  )("C7 inline %s root fields are in the schema", (_label, d) => {
    const fields = rootFieldsOf(parseInline(d));
    expect(fields.length).toBeGreaterThan(0);
    expect(missingRootFields(fields)).toEqual([]);
  });
});
