import { getApiConfig } from "../config/index.js";
import { isObject } from "../utils/tools.js";

/**
 * Translated columns are stored as one column per language (`title_de`,
 * `title_en`), the API takes and gives them as one JSON object per field
 * (`title: { de, en }`). This module is the one place that maps the input to
 * the columns.
 */

/**
 * Maps `{ title: { de, en } }` to `{ title_de, title_en }` for the given
 * columns and returns a new object; the caller's object is not changed.
 *
 * Every string a language carries is copied, an empty string too (it clears
 * the translation). A language that is missing, `null` or not a string is left
 * out, so the stored value stays. A translated column that is not an object is
 * dropped. Objects without a prototype (inline GraphQL literals) work like
 * any other.
 */
export const mapJsonToTranslatedColumns = <T extends Record<string, unknown>>(
  data: T,
  translatedColumns: readonly string[]
): Record<string, unknown> => {
  const { activeLanguages } = getApiConfig();

  if (!data) return data;

  if (!Array.isArray(activeLanguages) || activeLanguages.length === 0)
    return { ...data };

  const out: Record<string, unknown> = { ...data };

  translatedColumns.forEach((column) => {
    if (!(column in out)) return;

    const translations = out[column];

    if (isObject(translations)) {
      activeLanguages.forEach((lang: string) => {
        const value = translations[lang];

        if (typeof value === "string") out[`${column}_${lang}`] = value;
      });
    }

    delete out[column];
  });

  return out;
};
