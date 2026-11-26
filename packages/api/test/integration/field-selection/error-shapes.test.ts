/**
 * The shape of the errors a client reads through HTTP: a validation error answers its
 * `extensions.code` and the exact `locations`; a resolver error answers its `path` (under the
 * response key when the field is aliased). The message texts are pinned by
 * users-auth/context-format-error.test.ts and are not repeated here.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";

type WireError = {
  message: string;
  locations?: { line: number; column: number }[];
  path?: (string | number)[];
  extensions?: { code?: string };
};

const errorsOf = (res: { errors?: unknown }) => res.errors as WireError[];

describe("a validation error", () => {
  it("an unknown field at the root answers the code and the position of the field", async () => {
    const api = await startTestApi();

    const res = await api.gql("query {\n  noSuchField\n}");

    const errors = errorsOf(res);
    expect(errors).toHaveLength(1);
    expect(errors[0].extensions?.code).toBe("GRAPHQL_VALIDATION_FAILED");
    expect(errors[0].locations).toEqual([{ line: 2, column: 3 }]);
    expect(errors[0].path).toBeUndefined();
  });

  it("an unknown field inside a selection answers the position of that field", async () => {
    const api = await startTestApi();

    const res = await api.gql(
      "query {\n  tours {\n    tours {\n      noSuchField\n    }\n  }\n}"
    );

    const errors = errorsOf(res);
    expect(errors).toHaveLength(1);
    expect(errors[0].extensions?.code).toBe("GRAPHQL_VALIDATION_FAILED");
    expect(errors[0].locations).toEqual([{ line: 4, column: 7 }]);
  });
});

describe("a resolver error", () => {
  it("tour(id) of a missing tour answers the path of the field", async () => {
    const api = await startTestApi();

    const res = await api.gql("query { tour(id: 999999) { id } }");

    const errors = errorsOf(res);
    expect(errors).toHaveLength(1);
    expect(errors[0].path).toEqual(["tour"]);
    expect(errors[0].extensions?.code).toBe("NOT_FOUND");
  });

  it("an aliased tour(id) answers the path under the response key", async () => {
    const api = await startTestApi();

    const res = await api.gql("query { missing: tour(id: 999999) { id } }");

    const errors = errorsOf(res);
    expect(errors).toHaveLength(1);
    expect(errors[0].path).toEqual(["missing"]);
  });

  it("term(id) of a missing term answers the path of the field", async () => {
    const api = await startTestApi();

    const res = await api.gql("query { term(id: 999999) { id } }");

    const errors = errorsOf(res);
    expect(errors).toHaveLength(1);
    expect(errors[0].path).toEqual(["term"]);
  });
});
