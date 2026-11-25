import i18n from "i18next";
import { defaultLanguage } from "~/config/internationalization";

export const isObject = (objValue: any) => {
  return (
    objValue && typeof objValue === "object" && objValue.constructor === Object
  );
};

export const getMultilangValue = (
  json: Record<string, string> | string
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

export const getMultilangSortedList = (arr: any[], accessor: string): any[] => {
  if (!Array.isArray(arr) || arr.length === 0) return arr;

  if (!isObject(arr[0]) || !(accessor in arr[0])) {
    console.error(
      `getMultilangSortedList() Accessor ${accessor} not found in object`
    );
    return arr;
  }

  return [...arr].sort((a, b) => {
    const valueA = getMultilangValue(a[accessor]).toLowerCase();
    const valueB = getMultilangValue(b[accessor]).toLowerCase();

    if (valueA < valueB) return -1;
    if (valueA > valueB) return 1;

    return 0;
  });
};
