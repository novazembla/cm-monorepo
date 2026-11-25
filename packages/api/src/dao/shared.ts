import { getApiConfig } from "../config/index.js";

/** the text of a slug that two languages of one record share */
export const SLUG_SAME_IN_RECORD =
  "You can't use the same slug in the same object";
/** appended to the slug error when the languages of one record share a slug; the admin forms recognise it */
export const SLUG_SAME_IN_RECORD_HINT =
  " (the slugs of one record must differ between languages)";
export const SLUG_IN_USE = "This slug is already in use";

/**
 * Checks the slugs of one record (`{ de, en }`): they differ from each other
 * (when `uniqueInObject`) and no other record uses any of them in any
 * language, since a lookup by slug searches every language column.
 * `errors` holds a text for each offending language of `slug`; `sameInRecord`
 * is true when the languages of the record itself collide.
 */
export const daoSharedCheckSlugUnique = async (
  findMany: Function,
  allSlugs: Record<string, string>,
  uniqueInObject: boolean = true,
  id?: number
): Promise<{
  ok: boolean;
  errors: Record<string, string>;
  sameInRecord: boolean;
}> => {
  // an empty slug is no slug: it collides with nothing
  const slug: Record<string, string> = Object.fromEntries(
    Object.entries(allSlugs).filter(
      ([, value]) => value !== "" && value !== null && value !== undefined
    )
  );

  let errors: Record<string, string> = {};

  // first simply compare all slugs in the json
  // they can't be the same for the same id either
  if (uniqueInObject) {
    errors = Object.keys(slug).reduce((acc, key: string) => {
      if (
        Object.keys(slug).find(
          (testkey: string) => testkey !== key && slug[testkey] === slug[key]
        )
      ) {
        return { ...acc, [key]: SLUG_SAME_IN_RECORD };
      }
      return acc;
    }, errors);

    // seems like the slugs are not unique for the object
    if (Object.keys(errors).length > 0)
      return { ok: false, errors, sameInRecord: true };
  }

  if (Object.keys(slug).length === 0)
    return { ok: true, errors, sameInRecord: false };

  // now test it against the slug columns of every language of the other records
  const columns = Array.from(
    new Set([...Object.keys(slug), ...(getApiConfig()?.activeLanguages ?? [])])
  ).map((lang) => `slug_${lang}`);

  const values = Object.keys(slug).map((key) => slug[key]);

  const others = await findMany({
    where: {
      OR: columns.map((column) => ({ [column]: { in: values } })),
      ...(id
        ? {
            NOT: {
              id,
            },
          }
        : {}),
    },
    select: columns.reduce((acc, column) => ({ ...acc, [column]: true }), {}),
  });

  (others ?? []).forEach((item: any) => {
    Object.keys(slug).forEach((key) => {
      if (columns.some((column) => item[column] === slug[key]))
        errors[key] = SLUG_IN_USE;
    });
  });

  return { ok: Object.keys(errors).length === 0, errors, sameInRecord: false };
};

export const daoSharedGenerateFullText = (
  data: any,
  keys: string[],
  translatedColumns?: string[]
) => {
  const config = getApiConfig();

  const processElement = (fullText: string, key: string) => {
    if (data[key] === null) return fullText;

    if (typeof data[key] !== "object") {
      if (data[key]) {
        return `${fullText} ${data[key]}`;
      } else {
        return fullText;
      }
    }

    return `${fullText} ${Object.keys(data[key])
      .map((oKey) => data[key][oKey])
      .join("\n")}`;
  };

  return keys.reduce((fullText: string, key) => {
    if (translatedColumns && translatedColumns.includes(key)) {
      return config.activeLanguages.reduce((fT: string, lang: any) => {
        if (`${key}_${lang}` in data && data[`${key}_${lang}`] !== null) {
          return `${fT} ${data[`${key}_${lang}`]}`;
        }
        return fT;
      }, fullText);
    } else {
      if (!(key in data)) return fullText;

      return processElement(fullText, key);
    }
  }, "");
};

export const daoSharedGetTranslatedSelectColumns = (
  columns: string | string[]
) => {
  const config = getApiConfig();

  if (
    !Array.isArray(config?.activeLanguages) ||
    config.activeLanguages.length === 0
  )
    return {};

  return config.activeLanguages.reduce(
    (accLang: any, lang: string) => ({
      ...accLang,
      ...(Array.isArray(columns) ? columns : [columns]).reduce(
        (accColumns: any, column: string) => ({
          ...accColumns,
          [`${column}_${lang}`]: true,
        }),
        {}
      ),
    }),
    {}
  );
};

export const daoSharedMapTranslatedColumnsInRowToJson = (
  p: any,
  column: string,
  process?: (val: any) => any
) => {
  const config = getApiConfig();

  return config.activeLanguages.reduce((j: any, lang: string) => {
    return {
      ...j,
      [lang]:
        (typeof process === "function"
          ? process(p[`${column}_${lang}`])
          : p[`${column}_${lang}`]) ?? null,
    };
  }, {});
};

const defaults = {
  daoSharedGetTranslatedSelectColumns,
  daoSharedGenerateFullText,
  daoSharedCheckSlugUnique,
};
export default defaults;
