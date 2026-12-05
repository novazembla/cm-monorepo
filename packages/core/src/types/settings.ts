/** A text kept per language, keyed by the language code. */
export type SettingTranslatedText = Record<string, string>;

/** The taxonomies of the "Mapped taxonomies" settings: the id of each, as the settings form stores it (text). */
export type TaxMapping = {
  eventType?: string | null;
  typeOfInstitution?: string | null;
  targetAudience?: string | null;
  typeOfOrganisation?: string | null;
  accessibility?: string | null;
};

export type CenterOfGravity = {
  lat?: number | null;
  lng?: number | null;
};

export type HomepageHighlight = {
  type: string;
  id?: number | string | null;
  item?: { id?: number | string | null } | null;
  [key: string]: unknown;
};

/** The settings of the scope `homepage`. */
export type HomepageSettings = {
  highlights?: HomepageHighlight[];
  missionStatementPage?: { id?: number | null } | null;
  missionStatement?: SettingTranslatedText | null;
  metaDesc?: SettingTranslatedText | null;
};

/** The settings of the scope `settings`. */
export type SiteSettings = {
  contactEmail?: string | null;
  contactInfo?: SettingTranslatedText | null;
  suggestionsIntro?: SettingTranslatedText | null;
  suggestionsIntroEvent?: SettingTranslatedText | null;
  suggestionsTandCInfo?: SettingTranslatedText | null;
  suggestionsMetaDesc?: SettingTranslatedText | null;
  quickSearchInfo?: SettingTranslatedText | null;
  defaultMetaDesc?: SettingTranslatedText | null;
  taxMapping?: TaxMapping | null;
  eventPlaceTermId?: string | number | null;
  centerOfGravity?: CenterOfGravity | null;
  frontendMapStyeJsonUrl?: string | null;
  [key: string]: unknown;
};

/** The settings value types by scope, for the scopes the API itself reads. */
export type SettingsByScope = {
  homepage: HomepageSettings;
  settings: SiteSettings;
};
