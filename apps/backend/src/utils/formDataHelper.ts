import { filteredOutputByBlacklist } from "@culturemap/core";
import i18n from "i18next";

type FormRecord = Record<string, unknown>;

/** The translations of a field: language code to text. */
type Translations = Record<string, unknown> | null | undefined;

export const multiLangJsonToRHFormData = (
  data: FormRecord,
  multiLangFields: string[],
  activeLanguages: string[]
) => {
  const flattened: FormRecord = Object.fromEntries(
    multiLangFields.flatMap((fieldName) =>
      activeLanguages.flatMap((lang) => {
        const translations = data[fieldName] as Translations;
        if (!translations?.[lang]) return [];

        return [[`${fieldName}_${lang}`, translations[lang]]];
      })
    )
  );

  const changedData = {
    ...data,
    ...flattened,
  };

  return filteredOutputByBlacklist(changedData, multiLangFields);
};

export const multiLangRHFormDataToJson = (
  data: FormRecord,
  multiLangFields: string[],
  activeLanguages: string[]
) => {
  const joined: FormRecord = Object.fromEntries(
    multiLangFields.map((fieldName) => [
      fieldName,
      Object.fromEntries(
        activeLanguages.flatMap((lang) => {
          // an emptied language is sent as "", so the stored text is cleared
          const value = data[`${fieldName}_${lang}`];
          if (value === undefined || value === null) return [];

          return [[lang, value]];
        })
      ),
    ])
  );

  const changedData = {
    ...data,
    ...joined,
  };

  const filterNamesAndLang = multiLangFields.flatMap((fieldName) =>
    activeLanguages.map((lang) => `${fieldName}_${lang}`)
  );

  return filteredOutputByBlacklist(changedData, filterNamesAndLang);
};

export const multiLangImageMetaRHFormDataToJson = (
  data: FormRecord,
  fieldName: string,
  imageMultiLangFields: string[],
  activeLanguages: string[]
): Record<string, unknown> =>
  Object.fromEntries(
    imageMultiLangFields.flatMap((key) =>
      activeLanguages.map((lang) => [
        `${key}_${lang}`,
        data[`${fieldName}_${key}_${lang}`] ?? "",
      ])
    )
  );

export const multiLangImageMetaRHFormFieldsDataToJson = (
  fieldData: FormRecord,
  imageMultiLangFields: string[],
  activeLanguages: string[]
): Record<string, unknown> =>
  Object.fromEntries(
    imageMultiLangFields.flatMap((key) =>
      activeLanguages.map((lang) => [
        `${key}_${lang}`,
        fieldData[`${key}_${lang}`] ?? "",
      ])
    )
  );

export const multiLangTranslationsJsonRHFormData = (
  data: FormRecord | null | undefined,
  imageMultiLangFields: string[],
  activeLanguages: string[],
  prefix?: string
): Record<string, unknown> => {
  if (!data) return {};

  return Object.fromEntries(
    imageMultiLangFields.flatMap((fieldName) =>
      activeLanguages.flatMap((lang) => {
        const translations = data[fieldName] as Translations;
        if (!translations || !(lang in translations)) return [];

        const key = `${prefix ? `${prefix}_` : ""}${fieldName}_${lang}`;

        return [[key, translations[lang]]];
      })
    )
  );
};

/**
 * Shows the API's slug errors at the slug fields and tells whether the error
 * was one. `shownLanguages` are the languages the form has a slug field for:
 * an error for another language is shown at the first of them, since the user
 * cannot reach the other field (the event forms send a generated English slug
 * but show the German one only).
 */
export const multiLangSlugUniqueError = (
  errors: unknown,
  setError: (name: string, error: { type: string; message: string }) => void,
  shownLanguages?: string[]
): boolean => {
  if (Array.isArray(errors) && errors.length) {
    const first = errors[0] as { message: string };
    if (first.message && first.message.indexOf("Slug is not unique") > -1) {
      const regex = /\[(.*?)\]/;
      const result = first.message.match(regex);
      const sameInRecord =
        first.message.indexOf("must differ between languages") > -1;

      if (result && result.length >= 2) {
        const fields = (result[1] as string)
          .split(",")
          .map((lang: string) =>
            shownLanguages?.length && !shownLanguages.includes(lang)
              ? shownLanguages[0]
              : lang
          );

        Array.from(new Set(fields)).forEach((lang: string) => {
          setError(`slug_${lang}`, {
            type: "manual",
            message: sameInRecord
              ? i18n.t(
                  "validation.slugsdiffer",
                  "The slugs of the languages must differ, this slug is the same in another language"
                )
              : i18n.t("validation.notunique", "This value is not unique"),
          });
        });
      }
      return true;
    }
  }

  return false;
};
