import { isPlainObject } from "is-plain-object";

export type FilterableObject<K extends keyof any, T> = {
  [P in K]?: T;
};

/**
 * One walk for both filters. `keep` says whether a key stays at the level
 * where it is found; keys in `skipKeys` always stay, with their value
 * untouched. Plain objects and arrays are followed at any depth, also arrays
 * inside objects and objects inside arrays; any other value is copied as it
 * is.
 */
const filterDeep = (
  value: any,
  keep: (key: string) => boolean,
  skipArray: string[],
  top = true
): any => {
  if (Array.isArray(value))
    return value.map((item) => filterDeep(item, keep, skipArray, false));

  if (value !== Object(value)) return value;

  // below the top, dates, buffers and other class instances are values, not records
  if (!top && !isPlainObject(value)) return value;

  return Object.keys(value)
    .filter((key) => keep(key) || skipArray.includes(key))
    .reduce((acc, key) => {
      const child = value[key];

      return {
        ...acc,
        [key]: skipArray.includes(key)
          ? child
          : filterDeep(child, keep, skipArray, false),
      };
    }, {});
};

const toSkipArray = (skipKeys?: string | string[]): string[] =>
  skipKeys ? (Array.isArray(skipKeys) ? skipKeys : [skipKeys]) : [];

export const filteredOutputByBlacklist = (
  obj: object | object[] | null | undefined,
  keys?: string[] | undefined,
  skipKeys?: string | string[]
): any => {
  if (!obj) return obj;

  if (!keys) return obj;

  return filterDeep(obj, (key) => !keys.includes(key), toSkipArray(skipKeys));
};

export const filteredOutputByWhitelist = (
  obj: object | object[] | null | undefined,
  keys?: string[] | undefined,
  skipKeys?: string | string[]
): any => {
  if (!obj) return obj;

  if (!Array.isArray(keys))
    return Array.isArray(obj) ? obj.map(() => ({})) : {};

  return filterDeep(obj, (key) => keys.includes(key), toSkipArray(skipKeys));
};
