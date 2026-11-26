/**
 * The field names a resolver reads from its selection: names, never aliases; fragments followed;
 * `@skip` and `@include` honoured; `__` fields ignored. The cases here have no variables (the
 * integration tests of field-selection cover those through the real executor).
 *
 * Targets:
 * - packages/api/src/schema/helpers/selectedFields.ts › selectedFields, selectedSubFields
 */
import { Kind, parse } from "graphql";
import type {
  FieldNode,
  FragmentDefinitionNode,
  GraphQLResolveInfo,
  OperationDefinitionNode,
} from "graphql";
import { describe, expect, it } from "vitest";

import {
  selectedFields,
  selectedSubFields,
} from "../../../src/schema/helpers/selectedFields";

// an info with what the helper reads: the field nodes of the resolved field, the fragments, the variables
const infoFor = (query: string): GraphQLResolveInfo => {
  const document = parse(query);
  const operation = document.definitions.find(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION
  ) as OperationDefinitionNode;
  const fragments: Record<string, FragmentDefinitionNode> = {};
  for (const d of document.definitions)
    if (d.kind === Kind.FRAGMENT_DEFINITION) fragments[d.name.value] = d;
  return {
    fieldNodes: operation.selectionSet.selections.filter(
      (s): s is FieldNode => s.kind === Kind.FIELD
    ),
    fragments,
    variableValues: {},
  } as unknown as GraphQLResolveInfo;
};

describe("selectedFields", () => {
  it("lists the names selected directly under the field", () => {
    const info = infoFor("{ tour { id slug heroImage { id } } }");
    expect([...selectedFields(info)].sort()).toEqual([
      "heroImage",
      "id",
      "slug",
    ]);
  });

  it("uses the field name, not the alias", () => {
    const info = infoFor("{ tour { a: id h: heroImage { id } } }");
    expect([...selectedFields(info)].sort()).toEqual(["heroImage", "id"]);
  });

  it("ignores __typename and other double-underscore fields", () => {
    const info = infoFor("{ tour { __typename id __other } }");
    expect([...selectedFields(info)]).toEqual(["id"]);
  });

  it("follows inline fragments with and without a type condition", () => {
    const info = infoFor(
      "{ tour { id ... on Tour { slug } ... { heroImage { id } } } }"
    );
    expect([...selectedFields(info)].sort()).toEqual([
      "heroImage",
      "id",
      "slug",
    ]);
  });

  it("follows named fragments, nested ones and a fragment used twice", () => {
    const info = infoFor(`
      { tour { ...A ...A ...B } }
      fragment A on Tour { id ...C }
      fragment B on Tour { slug }
      fragment C on Tour { heroImage { id } }
    `);
    expect([...selectedFields(info)].sort()).toEqual([
      "heroImage",
      "id",
      "slug",
    ]);
  });

  it("does not loop on a fragment that spreads itself", () => {
    const info = infoFor(`
      { tour { ...A } }
      fragment A on Tour { id ...A }
    `);
    expect([...selectedFields(info)]).toEqual(["id"]);
  });

  it("merges every field node of the same response field", () => {
    const info = infoFor("{ tour { id } tour { slug } }");
    expect([...selectedFields(info)].sort()).toEqual(["id", "slug"]);
  });

  it("honours literal @skip and @include on fields", () => {
    const info = infoFor(`{ tour {
      a: id @skip(if: true)
      slug @skip(if: false)
      heroImage @include(if: false) { id }
      terms @include(if: true) { id }
    } }`);
    expect([...selectedFields(info)].sort()).toEqual(["slug", "terms"]);
  });

  it("honours literal @skip and @include on fragment spreads and inline fragments", () => {
    const info = infoFor(`
      { tour {
        ...A @skip(if: true)
        ...B @include(if: true)
        ... on Tour @include(if: false) { terms { id } }
        ... @skip(if: false) { heroImage { id } }
      } }
      fragment A on Tour { id }
      fragment B on Tour { slug }
    `);
    expect([...selectedFields(info)].sort()).toEqual(["heroImage", "slug"]);
  });

  it("is empty for a field without a selection", () => {
    const info = infoFor("{ tourCount }");
    expect(selectedFields(info).size).toBe(0);
  });
});

describe("selectedSubFields", () => {
  it("lists the names selected under a child field", () => {
    const info = infoFor("{ tours { totalCount tours { id slug } } }");
    expect([...(selectedSubFields(info, "tours") ?? [])].sort()).toEqual([
      "id",
      "slug",
    ]);
  });

  it("is undefined when the child field is not selected", () => {
    const info = infoFor("{ tours { totalCount } }");
    expect(selectedSubFields(info, "tours")).toBeUndefined();
  });

  it("finds the child by field name when it has an alias", () => {
    const info = infoFor("{ tours { rows: tours { id } } }");
    expect([...(selectedSubFields(info, "tours") ?? [])]).toEqual(["id"]);
  });

  it("merges every alias of the child field", () => {
    const info = infoFor("{ tours { a: tours { id } b: tours { slug } } }");
    expect([...(selectedSubFields(info, "tours") ?? [])].sort()).toEqual([
      "id",
      "slug",
    ]);
  });

  it("finds the child through fragments and inline fragments", () => {
    const info = infoFor(`
      { tours { ...R ... { totalCount } } }
      fragment R on TourQueryResult { tours { ...T } }
      fragment T on Tour { id ... on Tour { slug } }
    `);
    expect([...(selectedSubFields(info, "tours") ?? [])].sort()).toEqual([
      "id",
      "slug",
    ]);
  });

  it("does not see a child that a directive removed", () => {
    const info = infoFor(
      "{ tours { tours @skip(if: true) { id } totalCount } }"
    );
    expect(selectedSubFields(info, "tours")).toBeUndefined();
  });

  it("ignores __typename under the child", () => {
    const info = infoFor("{ tours { tours { __typename id } } }");
    expect([...(selectedSubFields(info, "tours") ?? [])]).toEqual(["id"]);
  });
});
