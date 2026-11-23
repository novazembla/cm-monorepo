/**
 * Browser setupFile: initialise the global i18next instance with the app's
 * real translations, language "en" (as the e2e SPA with VITE_DEFAULT_LANGUAGE=en).
 * Without it, t(key, default) would render keys (06 §5).
 * Switch per test with `await i18n.changeLanguage("de")` (import i18n from "i18next").
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { resources, activeLanguages } from "~/config/internationalization";

if (!i18n.isInitialized) {
  await i18n.use(initReactI18next).init({
    resources,
    lng: "en",
    fallbackLng: "en",
    supportedLngs: activeLanguages,
    // as the app's init: an empty string in a language file stays empty text
    returnEmptyString: true,
    debug: false,
    interpolation: { escapeValue: false },
  });
} else if (i18n.language !== "en") {
  await i18n.changeLanguage("en");
}
