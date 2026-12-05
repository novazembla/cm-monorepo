import {
  filteredOutputByBlacklist,
  filteredOutputByWhitelist,
} from "@culturemap/core";
import httpStatus from "http-status";
import { ApiError } from "./ApiError.js";

export const filteredOutputByBlacklistOrNotFound = <
  T extends object | object[] | null | undefined,
>(
  obj: T,
  keys?: string[] | undefined
): NonNullable<T> => {
  if (!obj) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!keys) return obj;

  return filteredOutputByBlacklist(obj, keys) as NonNullable<T>;
};

export const filteredOutputByWhitelistOrNotFound = <
  T extends object | object[] | null | undefined,
>(
  obj: T,
  keys?: string[] | undefined
): NonNullable<T> => {
  if (!obj) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!Array.isArray(keys))
    return (Array.isArray(obj) ? obj.map(() => ({})) : {}) as NonNullable<T>;

  return filteredOutputByWhitelist(obj, keys) as NonNullable<T>;
};

const defaults = {
  filteredOutputByBlacklist,
  filteredOutputByWhitelist,
  filteredOutputByWhitelistOrNotFound,
  filteredOutputByBlacklistOrNotFound,
};
export default defaults;
