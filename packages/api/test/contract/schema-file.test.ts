/**
 * The committed `graphql/schema.graphql` is exactly what `npm run generate:schema` prints for the
 * schema the API serves: the header, then the schema sorted by name. C1 compares parsed, sorted
 * schemas and so would not see a changed header, a description's whitespace or a missing file
 * update; this test compares the bytes.
 *
 * Targets:
 * - packages/api/src/schema/printSchema.ts › printSchemaFile
 * - packages/api/graphql/schema.graphql
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { printSchemaFile } from "../../src/schema/printSchema";
import { REPO_ROOT } from "../support/paths";
import { loadRuntimeSchema } from "./collect-documents";

describe("graphql/schema.graphql", () => {
  it("is byte for byte what printSchemaFile prints for the schema the API serves", async () => {
    const committed = readFileSync(
      `${REPO_ROOT}/packages/api/graphql/schema.graphql`,
      "utf8"
    );
    expect(printSchemaFile(await loadRuntimeSchema())).toBe(committed);
    // loading the schema is the first heavy import of the file and can pass 5 s under load
  }, 20_000);
});
