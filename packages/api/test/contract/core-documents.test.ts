/**
 * C2 (test plan Appendix B): every DocumentNode exported by @culturemap/core is
 * valid against the schema the API serves (`validate(schema, doc)` → no errors).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { GraphQLSchema } from "graphql";
import * as core from "@culturemap/core";
import {
  collectCoreDocuments,
  graphql,
  loadRuntimeSchema,
} from "./collect-documents";

const { validate } = graphql;

/**
 * Five documents that the schema cannot serve were deleted from core: dataExportUpdate, fileDelete,
 * modules, tourStops and userProfileImageUpdate. A document by one of these names must not come back.
 */
const DELETED = [
  "dataExportUpdateMutationGQL",
  "fileDeleteMutationGQL",
  "modulesQueryGQL",
  "tourStopsQueryGQL",
  "userProfileImageUpdateMutationGQL",
];

const all = collectCoreDocuments(core as Record<string, unknown>);

let schema: GraphQLSchema;
beforeAll(async () => {
  schema = await loadRuntimeSchema();
});

const messages = (name: string) => {
  const found = all.find((d) => d.name === name);
  if (!found) throw new Error(`no core document named ${name}`);
  return validate(schema, found.doc).map((e) => e.message);
};

describe("contract: @culturemap/core documents (C2)", () => {
  it("C2 the collector finds every core document (25 queries + 44 mutations, doc 05 §2.6)", () => {
    expect(all.length).toBeGreaterThanOrEqual(69);
  });

  it.each(all.map((d) => [d.name]))(
    "C2 %s is valid against the schema",
    (name) => {
      expect(messages(name)).toEqual([]);
    }
  );

  it("C2 every core document is valid against the schema, and the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents are gone", () => {
    expect(all.filter((d) => DELETED.includes(d.name))).toEqual([]);
    const invalid = all
      .map((d) => ({ name: d.name, errors: messages(d.name) }))
      .filter((r) => r.errors.length > 0);
    expect(invalid).toEqual([]);
  });
});
