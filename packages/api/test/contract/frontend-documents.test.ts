/**
 * C8 (docs/rules/contract.md, "The public frontend is a read-only consumer"): the documents of the public frontend, recorded in
 * fixtures/frontend/documents.json, are valid against the schema the API serves, and the set of
 * root fields the frontend reaches with the preview token is pinned. A frontend change that
 * widens the preview reach fails here and goes to the owner.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { GraphQLSchema } from "graphql";
import { graphql, loadRuntimeSchema, rootFieldsOf } from "./collect-documents";
import {
  loadFrontendDocuments,
  previewDocuments,
  previewRootFields,
} from "../support/frontend-documents";

const { parse, validate } = graphql;
const documents = loadFrontendDocuments();

let schema: GraphQLSchema;
beforeAll(async () => {
  schema = await loadRuntimeSchema();
});

const lt = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

describe("contract: documents of the public frontend (C8)", () => {
  it("C8 the fixture lists the frontend's documents (15 on 2026-11-21) with name, file, operation, root fields and preview flag", () => {
    expect(documents.length).toBeGreaterThanOrEqual(15);
    expect(new Set(documents.map((d) => d.name)).size).toBe(documents.length);
    const sorted = [...documents].sort(
      (a, b) => lt(a.file, b.file) || lt(a.name, b.name)
    );
    expect(documents.map((d) => d.name)).toEqual(sorted.map((d) => d.name));
    for (const d of documents) {
      expect(d.name).toBeTruthy();
      expect(d.file).toBeTruthy();
      expect(["query", "mutation", "subscription"]).toContain(d.operation);
      expect(d.rootFields.length).toBeGreaterThan(0);
      expect(typeof d.preview).toBe("boolean");
      expect(d.source).toBeTruthy();
    }
  });

  it("C8 the frontend sends the preview token only with queries whose root fields are event, frontendSettings, homepage, location, page, tour", () => {
    expect(previewDocuments().length).toBeGreaterThan(0);
    expect(previewDocuments().every((d) => d.operation === "query")).toBe(true);
    expect(previewRootFields()).toEqual([
      "event",
      "frontendSettings",
      "homepage",
      "location",
      "page",
      "tour",
    ]);
  });

  it.each(documents.map((d) => [d.file, d.name, d] as const))(
    "C8 %s %s is valid against the schema and its recorded root fields match",
    (_file, _name, d) => {
      const doc = parse(d.source);
      expect(validate(schema, doc)).toEqual([]);
      expect(rootFieldsOf(doc).map((f) => f.field)).toEqual(d.rootFields);
    }
  );
});
