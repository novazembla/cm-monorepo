import type { Setting } from "../generated/prisma/client.js";

export const parseSettings = (settings: Setting[] | null | undefined): any => {
  if (!settings || !Array.isArray(settings)) return {};

  return settings.reduce((acc, setting: any) => {
    return {
      ...acc,
      [setting.key]: setting?.value?.json,
    };
  }, {});
};

/** the largest id a 32-bit integer id column holds */
const MAX_ID = 2147483647;

/**
 * An id kept in a setting: a whole number from 1 up to the largest id, given
 * as a number or as its text. Anything else is no id.
 */
export const settingId = (value: unknown): number | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;

  const text = String(value).trim();
  const id = /^\d+$/.test(text) ? Number(text) : 0;

  return id > 0 && id <= MAX_ID ? id : null;
};
