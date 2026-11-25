import { useTranslation } from "react-i18next";
import { defaultLanguage } from "~/config/internationalization";

export const MultiLangValue = ({
  json,
}: {
  json?: Record<string, string> | string;
}) => {
  const { t, i18n } = useTranslation();

  if (!json) return <></>;

  if (typeof json === "string") return <>{json}</>;

  const marker = t("translationnotfound", "Trans. not found");

  // an empty translation is not a missing one: it shows the marker, not the other language
  const current = json[i18n.language];
  if (typeof current === "string" && current.trim() === "")
    return <>{marker}</>;

  const defVal = json[defaultLanguage] ? `${json[defaultLanguage]}` : undefined;

  return <>{current ?? defVal ?? marker}</>;
};
