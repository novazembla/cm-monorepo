/**
 * C1 (test plan Appendix B): the whole GraphQL schema the API serves, sorted
 * lexicographically and printed, equals the reviewed snapshot.
 *
 * Baseline: `__snapshots__/schema.graphql` was generated from the committed
 * `packages/api/graphql/schema.graphql` (buildSchema → lexicographicSortSchema →
 * printSchema), not from the runtime schema, so a difference between the runtime
 * schema and the committed SDL shows up here. Update it only after reviewing the
 * diff (`vitest run --project unit packages/api/test/contract -u`).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT } from "../support/paths";
import { graphql, loadRuntimeSchema } from "./collect-documents";

const { buildSchema, lexicographicSortSchema, printSchema } = graphql;

const HERE = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT = resolve(HERE, "__snapshots__/schema.graphql");

describe("contract: GraphQL schema (C1)", () => {
  it("C1 the printed, lexicographically sorted runtime schema matches __snapshots__/schema.graphql", async () => {
    const schema = await loadRuntimeSchema();
    await expect(
      printSchema(lexicographicSortSchema(schema))
    ).toMatchFileSnapshot(SNAPSHOT);
    // loading the schema is the first heavy import of the file and can pass 5 s under load
  }, 20_000);

  it("C1 the committed packages/api/graphql/schema.graphql describes the same schema as the runtime schema", async () => {
    const committed = readFileSync(
      resolve(REPO_ROOT, "packages/api/graphql/schema.graphql"),
      "utf8"
    );
    const schema = await loadRuntimeSchema();
    expect(printSchema(lexicographicSortSchema(buildSchema(committed)))).toBe(
      printSchema(lexicographicSortSchema(schema))
    );
  });
});
