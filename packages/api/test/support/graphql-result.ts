/**
 * Typed access to the answer of `api.gql(...)`.
 *
 *   const res = await api.gql(EVENT_CREATE, { data }, { as: editor });
 *   const { eventCreate } = expectData<{ eventCreate: { id: number } }>(res);
 *   expect(eventCreate.id).toBeGreaterThan(0);
 *
 * `expectData` checks that the answer has no GraphQL errors (the test fails
 * and vitest prints the errors) and that it carries data, and returns the data
 * as the type the test names. The type is the test's own statement of the
 * fields it reads: it is not checked against the schema. Do not use it where
 * the test expects errors or `data: null`; assert on `res.errors` there.
 *
 *   const user = expectFound(await testDb().user.findUnique({ where: { id } }));
 *
 * `expectFound` is the same for a lookup that must find a row: it fails the
 * test with a message when the value is `null` or `undefined`, and returns it
 * non-null.
 */
import { expect } from "vitest";
import type { GqlResult } from "./api";

export const expectData = <T>(
  result: Pick<GqlResult<unknown>, "data" | "errors" | "status">
): T => {
  expect(result.errors).toBeUndefined();

  if (result.data === null || result.data === undefined)
    throw new Error(`The GraphQL answer has no data (HTTP ${result.status})`);

  return result.data as T;
};

export const expectFound = <T>(
  value: T | null | undefined,
  what = "value"
): T => {
  if (value === null || value === undefined)
    throw new Error(`Expected the ${what} to exist, but it is ${value}`);

  return value;
};
