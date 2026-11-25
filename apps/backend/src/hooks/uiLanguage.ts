import { activeLanguages } from "~/config/internationalization";

const STORAGE_KEY = "uiLanguage";

/** The UI language the user chose earlier in this browser, if it is still an active language. */
export const getStoredLanguage = (): string | undefined => {
  try {
    const language = window.localStorage.getItem(STORAGE_KEY);
    return language && activeLanguages.includes(language)
      ? language
      : undefined;
  } catch {
    // no storage (private mode, blocked): the default language applies
    return undefined;
  }
};

/** Remembers the user's language choice for the next visit. */
export const storeLanguage = (language: string) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // the choice then only lasts for this visit
  }
};
