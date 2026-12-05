import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import {
  resources,
  activeLanguages,
  defaultLanguage,
} from "./config/internationalization";
import { getStoredLanguage } from "./hooks/uiLanguage";

const config = {
  resources,
  debug: false,
  // i18next keeps an unreplaced "{{name}}" as text by default; this renders it empty.
  missingInterpolationHandler: () => "",
  // An empty string in a language file is shown as empty text, not treated as a
  // missing key (newer i18next falls back to another language or the raw key).
  returnEmptyString: true,

  // the language the user chose before, otherwise the default
  lng: getStoredLanguage() ?? defaultLanguage,
  fallbackLng: defaultLanguage,
  // a language outside the active ones is refused and the texts fall back
  supportedLngs: activeLanguages,

  interpolation: {
    escapeValue: false, // not needed for react as it escapes by default
  },
};

const init = async () =>
  await i18n
    // connect with React
    .use(initReactI18next)
    // for all options read: https://www.i18next.com/overview/configuration-options
    .init(config);

init().catch((error) => {
  console.error("The translations could not be initialised", error);
});
export default i18n;
