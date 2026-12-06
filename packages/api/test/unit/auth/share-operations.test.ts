/**
 * Which GraphQL documents the holder of an edit link may run: queries and mutations whose root
 * selections are all plain fields of the share list. An alias, a fragment at the root, a
 * subscription and an unclear choice of operation never get through.
 *
 * Targets:
 * - packages/api/src/auth/shareOperations.ts › SHARE_ROOT_FIELDS, isShareOperation
 */
import { describe, expect, it } from "vitest";
import { parse } from "graphql";
import {
  SHARE_ROOT_FIELDS,
  isShareOperation,
} from "../../../src/auth/shareOperations";

const share = (source: string, operationName?: string | null) =>
  isShareOperation(parse(source), operationName);

describe("isShareOperation", () => {
  it.each(SHARE_ROOT_FIELDS.query)("accepts the query field %s", (field) => {
    expect(share(`query { ${field} { id } }`)).toBe(true);
  });

  it.each(SHARE_ROOT_FIELDS.mutation)(
    "accepts the mutation field %s",
    (field) => {
      expect(share(`mutation { ${field} { id } }`)).toBe(true);
    }
  );

  it("accepts several allowed fields and __typename together", () => {
    expect(
      share(`query { __typename location(id: 1) { id } taxonomies { id } }`)
    ).toBe(true);
  });

  it("refuses a query field that is only allowed as a mutation, and the other way round", () => {
    expect(share(`query { locationUpdate { id } }`)).toBe(false);
    expect(share(`mutation { location(id: 1) { id } }`)).toBe(false);
  });

  it.each([
    `query { users { totalCount } }`,
    `query { events { totalCount } }`,
    `mutation { locationCreate { id } }`,
    `mutation { locationDelete(id: 1) { id } }`,
    `mutation { imageUpdate { id } }`,
    `mutation { authLogin(scope: "backend") { tokens { access { token } } } }`,
    `mutation { authShareLogin(token: "x") { recordId } }`,
    `mutation { authLogout(userId: 1) { result } }`,
    `query { adminUsers { id } }`,
  ])("refuses %s", (source) => {
    expect(share(source)).toBe(false);
  });

  it("refuses an allowed field next to a refused one", () => {
    expect(share(`query { location(id: 1) { id } users { totalCount } }`)).toBe(
      false
    );
  });

  it("goes by the field name, not by its alias", () => {
    expect(share(`query { location: users { totalCount } }`)).toBe(false);
    expect(share(`query { users: location(id: 1) { id } }`)).toBe(true);
  });

  it("refuses a fragment spread and an inline fragment at the root", () => {
    expect(
      share(`query { ...F } fragment F on Query { location(id: 1) { id } }`)
    ).toBe(false);
    expect(share(`query { ... on Query { location(id: 1) { id } } }`)).toBe(
      false
    );
  });

  it("refuses a subscription", () => {
    expect(share(`subscription { location { id } }`)).toBe(false);
  });

  it("accepts __typename alone", () => {
    expect(share(`query { __typename }`)).toBe(true);
  });

  it("judges the operation named by operationName, not the others of the document", () => {
    const doc = `query A { location(id: 1) { id } } query B { users { totalCount } }`;

    expect(share(doc, "A")).toBe(true);
    expect(share(doc, "B")).toBe(false);
    expect(share(doc, "C")).toBe(false);
    expect(share(doc)).toBe(false);
  });
});
