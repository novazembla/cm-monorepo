import { isPlainObject } from "is-plain-object";

export type FilterableObject<K extends PropertyKey, T> = {
  [P in K]?: T;
};

/**
 * One walk for both filters. `keep` says whether a key stays at the level
 * where it is found; keys in `skipKeys` always stay, with their value
 * untouched. Plain objects and arrays are followed at any depth, also arrays
 * inside objects and objects inside arrays; any other value is copied as it
 * is.
 */
export const filterDeep = (
  value: unknown,
  keep: (key: string) => boolean,
  skipArray: string[],
  top = true
): unknown => {
  if (Array.isArray(value))
    return value.map((item) => filterDeep(item, keep, skipArray, false));

  if (value !== Object(value)) return value;

  // below the top, dates, buffers and other class instances are values, not records
  if (!top && !isPlainObject(value)) return value;

  const record = value as Record<string, unknown>;

  return Object.fromEntries(
    Object.keys(record)
      .filter((key) => keep(key) || skipArray.includes(key))
      .map((key) => [
        key,
        skipArray.includes(key)
          ? record[key]
          : filterDeep(record[key], keep, skipArray, false),
      ])
  );
};

const toSkipArray = (skipKeys?: string | string[]): string[] =>
  skipKeys ? (Array.isArray(skipKeys) ? skipKeys : [skipKeys]) : [];

type FilterableInput = object | object[] | null | undefined;

export const filteredOutputByBlacklist = <T extends FilterableInput>(
  obj: T,
  keys?: string[] | undefined,
  skipKeys?: string | string[]
): T => {
  if (!obj) return obj;

  if (!keys) return obj;

  return filterDeep(
    obj,
    (key) => !keys.includes(key),
    toSkipArray(skipKeys)
  ) as T;
};

/**
 * The result keeps the type of the input: the fields that are not listed are
 * missing at runtime, and the callers (GraphQL resolvers) are typed with the full row.
 */
export const filteredOutputByWhitelist = <T extends FilterableInput>(
  obj: T,
  keys?: string[] | undefined,
  skipKeys?: string | string[]
): T => {
  if (!obj) return obj;

  if (!Array.isArray(keys))
    return (Array.isArray(obj) ? obj.map(() => ({})) : {}) as T;

  return filterDeep(
    obj,
    (key) => keys.includes(key),
    toSkipArray(skipKeys)
  ) as T;
};
