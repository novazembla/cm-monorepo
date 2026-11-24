/**
 * C2 (test plan Appendix B): every DocumentNode exported by @culturemap/core is
 * valid against the schema the API serves (`validate(schema, doc)` → no errors).
 *
 * Documents listed in KNOWN_INVALID are known defects; they are checked by the
 * `[BUG]` test below instead of the `it.each` (so the gate stays meaningful).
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
 * IO-9: stale core documents the schema cannot serve (none of them is imported by
 * the admin SPA, doc 05 §2.6). Measured 2026-11-18:
 * - dataExportUpdateMutationGQL: there is no `dataExportUpdate` mutation (doc 02 §4.4)
 * - fileDeleteMutationGQL: there is no `fileDelete` mutation
 * - modulesQueryGQL: `Module` has no `createdAt` / `updatedAt`
 * - tourStopsQueryGQL: there is no `tourStops` query; `Taxonomy` has no `title`
 * - userProfileImageUpdateMutationGQL: no `userProfileImageUpdate` mutation / `UserProfileImageUpdateInput`
 */
const KNOWN_INVALID = [
  "dataExportUpdateMutationGQL",
  "fileDeleteMutationGQL",
  "modulesQueryGQL",
  "tourStopsQueryGQL",
  "userProfileImageUpdateMutationGQL",
];

const all = collectCoreDocuments(core as Record<string, unknown>);
const checked = all.filter((d) => !KNOWN_INVALID.includes(d.name));

let schema: GraphQLSchema;
beforeAll(async () => {
  schema = await loadRuntimeSchema();
});

const messages = (name: string) => {
  const doc = all.find((d) => d.name === name)!.doc;
  return validate(schema, doc).map((e) => e.message);
};

describe("contract: @culturemap/core documents (C2)", () => {
  it("C2 the collector finds every core document (27 queries + 47 mutations, doc 05 §2.6)", () => {
    expect(all.length).toBeGreaterThanOrEqual(74);
  });

  it.each(checked.map((d) => [d.name]))(
    "C2 %s is valid against the schema",
    (name) => {
      expect(messages(name)).toEqual([]);
    }
  );

  it("[BUG] IO-9 every core document is valid against the schema, including the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents", () => {
    const invalid = KNOWN_INVALID.filter((n) => all.some((d) => d.name === n))
      .map((n) => ({ name: n, errors: messages(n) }))
      .filter((r) => r.errors.length > 0);
    expect(invalid).toEqual([]);
  });
});
