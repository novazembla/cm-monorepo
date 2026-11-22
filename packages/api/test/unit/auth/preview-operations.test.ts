/**
 * Which GraphQL documents may carry a preview token: only queries whose root selections are all
 * root fields the public frontend reads with the preview token. The list is compared with the
 * recorded frontend fixture, so a new preview read of the frontend shows up here.
 *
 * Targets:
 * - packages/api/src/auth/previewOperations.ts › PREVIEW_ROOT_FIELDS, isPreviewOperation
 */
import { describe, expect, it } from "vitest";
import { parse } from "graphql";
import {
  PREVIEW_ROOT_FIELDS,
  isPreviewOperation,
} from "../../../src/auth/previewOperations";
import {
  previewDocuments,
  previewRootFields,
} from "../../support/frontend-documents";

const preview = (source: string, operationName?: string | null) =>
  isPreviewOperation(parse(source), operationName);

describe("PREVIEW_ROOT_FIELDS", () => {
  it("is the set of root fields of the preview documents of the frontend fixture", () => {
    expect([...PREVIEW_ROOT_FIELDS].sort()).toEqual(previewRootFields());
  });
});

describe("isPreviewOperation", () => {
  it.each(
    previewDocuments().map((d) => [d.name, d.source, d.operationName] as const)
  )(
    "the frontend document %s may carry a preview token",
    (_name, source, operationName) => {
      expect(preview(source, operationName)).toBe(true);
    }
  );

  it("refuses a mutation", () => {
    expect(preview(`mutation { event(id: 1) { id } }`)).toBe(false);
  });

  it("refuses a protected root field", () => {
    expect(preview(`query { users { totalCount } }`)).toBe(false);
  });

  it("refuses a protected root field next to a preview one", () => {
    expect(preview(`query { event(id: 1) { id } users { totalCount } }`)).toBe(
      false
    );
  });

  it("refuses a root fragment spread and an inline fragment", () => {
    expect(
      preview(`query { ...F } fragment F on Query { event(id: 1) { id } }`)
    ).toBe(false);
    expect(preview(`query { ... on Query { event(id: 1) { id } } }`)).toBe(
      false
    );
  });

  it("goes by the field name, not the alias", () => {
    expect(preview(`query { event: users { totalCount } }`)).toBe(false);
    expect(preview(`query { users: event(id: 1) { id } }`)).toBe(true);
  });

  it("refuses an unnamed choice between several operations, and takes the named one", () => {
    const doc = `query A { event(id: 1) { id } } query B { users { totalCount } }`;
    expect(preview(doc)).toBe(false);
    expect(preview(doc, "A")).toBe(true);
    expect(preview(doc, "B")).toBe(false);
    expect(preview(doc, "C")).toBe(false);
  });
});
