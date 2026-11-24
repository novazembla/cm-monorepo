/**
 * Narrowing for test code instead of a non-null assertion: returns the value, or throws with a clear
 * message when it is `null`/`undefined`.
 *
 *   const data = present(r.apollo.lastCall("tourUpdate"), "the tourUpdate call").variables.data;
 */
export function present<T>(value: T | null | undefined, what = "value"): T {
  if (value === null || value === undefined)
    throw new Error(`Expected ${what} to be present, got ${String(value)}`);
  return value;
}
