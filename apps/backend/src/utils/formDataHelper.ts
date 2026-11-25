import { filteredOutputByBlacklist } from "@culturemap/core";
import i18n from "i18next";

export const multiLangJsonToRHFormData = (
  data: any,
  multiLangFields: string[],
  activeLanguages: string[]
) => {
  let changedData = multiLangFields.reduce((acc, fieldName) => {
    acc = {
      ...acc,
      ...activeLanguages.reduce((accLang, lang) => {
        if (!data[fieldName] || !data[fieldName][lang]) return accLang;

        accLang = {
          ...accLang,
          [`${fieldName}_${lang}`]: data[fieldName][lang],
        };

        return accLang;
      }, {}),
    };

    return acc;
  }, {});

  changedData = {
    ...data,
    ...changedData,
  };

  return filteredOutputByBlacklist(changedData, multiLangFields);
};

export const multiLangRHFormDataToJson = (
  data: any,
  multiLangFields: string[],
  activeLanguages: string[]
) => {
  let changedData = multiLangFields.reduce((acc, fieldName) => {
    acc = {
      ...acc,
      [fieldName]: activeLanguages.reduce((accLang, lang) => {
        // an emptied language is sent as "", so the stored text is cleared
        const value = data[`${fieldName}_${lang}`];
        if (value === undefined || value === null) return accLang;

        accLang = {
          ...accLang,
          [lang]: value,
        };

        return accLang;
      }, {}),
    };

    return acc;
  }, {});

  changedData = {
    ...data,
    ...changedData,
  };

  const filterNamesAndLang = multiLangFields.reduce(
    (acc: string[], fieldName) => {
      return [...acc, ...activeLanguages.map((lang) => `${fieldName}_${lang}`)];
    },
    []
  );

  return filteredOutputByBlacklist(changedData, filterNamesAndLang);
};

export const multiLangImageMetaRHFormDataToJson = (
  data: any,
  fieldName: string,
  imageMultiLangFields: string[],
  activeLanguages: string[]
) => {
  return imageMultiLangFields.reduce((accFields, key) => {
    return {
      ...activeLanguages.reduce((accLangs, lang) => {
        return {
          ...accLangs,
          [`${key}_${lang}`]: data[`${fieldName}_${key}_${lang}`] ?? "",
        };
      }, accFields),
    };
  }, {});
};

export const multiLangImageMetaRHFormFieldsDataToJson = (
  fieldData: any,
  imageMultiLangFields: string[],
  activeLanguages: string[]
) => {
  return imageMultiLangFields.reduce((accFields, key) => {
    return {
      ...activeLanguages.reduce((accLangs, lang) => {
        return {
          ...accLangs,
          [`${key}_${lang}`]: fieldData[`${key}_${lang}`] ?? "",
        };
      }, accFields),
    };
  }, {});
};

export const multiLangTranslationsJsonRHFormData = (
  data: any,
  imageMultiLangFields: string[],
  activeLanguages: string[],
  prefix?: string
) => {
  if (!data) return {};

  return imageMultiLangFields.reduce((accFields, fieldName) => {
    return {
      ...accFields,
      ...activeLanguages.reduce((accLangs, lang) => {
        if (!data[fieldName] || !(lang in data[fieldName])) return accLangs;

        const key = `${prefix ? `${prefix}_` : ""}${fieldName}_${lang}`;

        return {
          ...accLangs,
          [key]: data[fieldName][lang],
        };
      }, accFields),
    };
  }, {});
};

/**
 * Shows the API's slug errors at the slug fields and tells whether the error
 * was one. `shownLanguages` are the languages the form has a slug field for:
 * an error for another language is shown at the first of them, since the user
 * cannot reach the other field (the event forms send a generated English slug
 * but show the German one only).
 */
export const multiLangSlugUniqueError = (
  errors: any,
  // biome-ignore lint/complexity/noBannedTypes: the callback is passed on and called with the arguments of whoever sets it
  setError: Function,
  shownLanguages?: string[]
): boolean => {
  if (Array.isArray(errors) && errors.length) {
    if (
      errors[0].message &&
      errors[0].message.indexOf("Slug is not unique") > -1
    ) {
      const regex = /\[(.*?)\]/;
      const result = errors[0].message.match(regex);
      const sameInRecord =
        errors[0].message.indexOf("must differ between languages") > -1;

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
