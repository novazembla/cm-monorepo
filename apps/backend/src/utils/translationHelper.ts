import i18n from "i18next";
import { defaultLanguage } from "~/config/internationalization";

export const isObject = (objValue: unknown): boolean => {
  return (
    !!objValue &&
    typeof objValue === "object" &&
    objValue.constructor === Object
  );
};

export const getMultilangValue = (
  json: Record<string, string> | string | null | undefined
): string => {
  if (!json) return "";

  if (typeof json === "string") return json;

  const marker = i18n.t("translationnotfound", "Trans. not found");

  // an empty translation is not a missing one: it shows the marker, not the other language
  const current = json[i18n.language];
  if (typeof current === "string" && current.trim() === "") return marker;

  const defVal = json[defaultLanguage] ? `${json[defaultLanguage]}` : undefined;

  return current ?? defVal ?? marker;
};

/** Sorts the rows by the translated value of `accessor`, in the active language. */
export const getMultilangSortedList = <T extends object>(
  arr: T[],
  accessor: string
): T[] => {
  if (!Array.isArray(arr) || arr.length === 0) return arr;

  if (!isObject(arr[0]) || !(accessor in arr[0])) {
    console.error(
      `getMultilangSortedList() Accessor ${accessor} not found in object`
    );
    return arr;
  }

  const textOf = (row: T) =>
    getMultilangValue(
      (row as Record<string, Record<string, string> | string>)[accessor]
    ).toLowerCase();

  return [...arr].sort((a, b) => {
    const valueA = textOf(a);
    const valueB = textOf(b);

    if (valueA < valueB) return -1;
    if (valueA > valueB) return 1;

    return 0;
  });
};
