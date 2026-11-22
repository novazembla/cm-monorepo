/**
 * The served schema keeps the order the fields were defined in (`toSchema({ sortSchema: false })`).
 * An input object reaches a resolver with its keys in that order, and the DAO and its error
 * messages see them in it; sorted by name they would change. The expected orders are the ones of the
 * Nexus definitions the types were ported from.
 *
 * Targets:
 * - packages/api/src/schema/schema.ts › schema
 * - packages/api/src/schema/taxonomy.ts, term.ts
 */
import { describe, expect, it } from "vitest";
import type { GraphQLInputObjectType, GraphQLObjectType } from "graphql";

import { schema } from "../../../src/schema/schema";

const inputKeys = (name: string) => Object.keys((schema.getType(name) as GraphQLInputObjectType).getFields());
const argKeys = (type: "Query" | "Mutation", field: string) =>
  (schema.getType(type) as GraphQLObjectType).getFields()[field].args.map((a) => a.name);

describe("field order of the served schema", () => {
  it("TaxonomyUpsertInput lists its keys as the Nexus type did", () => {
    expect(inputKeys("TaxonomyUpsertInput")).toEqual([
      "name",
      "slug",
      "hasIcons",
      "hasReducedVisibility",
      "hasColor",
      "isRequired",
      "collectPrimaryTerm",
      "modules",
    ]);
  });

  it("TermCreateInput and TermUpdateInput list their keys as the Nexus types did", () => {
    expect(inputKeys("TermCreateInput")).toEqual(["name", "slug", "taxonomyId", "hasReducedVisibility", "iconKey", "berlinDeKey", "color", "colorDark"]);
    expect(inputKeys("TermUpdateInput")).toEqual(["name", "slug", "hasReducedVisibility", "iconKey", "berlinDeKey", "color", "colorDark"]);
  });

  it("the arguments of the list fields keep their order", () => {
    expect(argKeys("Query", "terms")).toEqual(["taxonomyId", "pageIndex", "pageSize", "orderBy", "where"]);
    expect(argKeys("Query", "taxonomies")).toEqual(["pageIndex", "pageSize", "orderBy", "where"]);
    expect(argKeys("Mutation", "taxonomyUpdate")).toEqual(["id", "data"]);
  });
});
