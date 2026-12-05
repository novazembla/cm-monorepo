import type { Setting } from "../generated/prisma/client.js";

/**
 * The json of each setting by its key. The value type is the caller's claim
 * about what is stored, as the settings screen writes it.
 */
export const parseSettings = <T = Record<string, unknown>>(
  settings: Setting[] | null | undefined
): T => {
  if (!settings || !Array.isArray(settings)) return {} as T;

  return Object.fromEntries(
    settings.map((setting) => [setting.key, settingJson(setting)])
  ) as T;
};

/** The json of one setting's value, or undefined when there is no setting. */
export const settingJson = <T = unknown>(
  setting: Pick<Setting, "value"> | null | undefined
): T | undefined => (setting?.value as { json?: T } | null | undefined)?.json;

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
