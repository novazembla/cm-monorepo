import { object, string, type AnyObjectSchema } from "yup";
import type { ComponentType } from "react";
import type { FieldValues } from "react-hook-form";
import type { PartialRecord } from "@culturemap/core";

import { getAppConfig } from "./config";
import type { AppConfigSettingsFieldKeys } from "./tmpappconfig";

import { MapLocation } from "~/components/ui";
import { LocationPicker } from "~/components/forms";
import { MappedTaxonomies, EventPlaceTerm } from "~/components/ui";
import {
  MappedTaxonomiesPicker,
  EventPlaceTermPicker,
} from "~/components/forms";
import {
  defaultLanguageText,
  latitudeRule,
  longitudeRule,
} from "~/validation/rules";
import { defaultLanguage } from "~/config/internationalization";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

export type AppSetting = {
  key: string;
  value: unknown;
};

/** The props a setting's print or form component gets from `getFormComponentProps` or the stored value. */
export type SettingFieldProps = Record<string, unknown>;

export type AppSettingField = {
  type: string;
  label: string;
  validationSchema: AnyObjectSchema;
  defaultValue: unknown;
  required: boolean;
  printComponent?: ComponentType<SettingFieldProps>;
  formComponent?: ComponentType<SettingFieldProps>;
  getFormComponentProps?(
    fieldDefs: AppSettingField,
    value: unknown
  ): SettingFieldProps;
  getUpdateValue?(fieldDefs: AppSettingField, newData: FieldValues): unknown;
};

/**
 * The setting components take their own props, so they are widened to the props every setting component
 * gets. The props come from the same setting's `getFormComponentProps`.
 */
const asSettingComponent = (component: ComponentType<never>) =>
  component as unknown as ComponentType<SettingFieldProps>;

/** The default value of the settings that hold a record, read as one. */
const defaultsOf = (fieldDefs: AppSettingField) =>
  fieldDefs.defaultValue as Record<string, unknown>;

/** The update value of a multilingual setting: the text of every active language by its code. */
const multilangUpdateValue =
  (key: string) => (_fieldDefs: AppSettingField, newData: FieldValues) =>
    Object.fromEntries(
      getAppConfig().activeLanguages.map((lang) => [
        lang,
        newData[`${key}_${lang}`],
      ])
    );

export type AppSettingsDefaultFieldKeys =
  | "contactEmail"
  | "contactInfo"
  | "suggestionsIntro"
  | "suggestionsIntroEvent"
  | "suggestionsTandCInfo"
  | "suggestionsMetaDesc"
  | "quickSearchInfo"
  | "defaultMetaDesc"
  | "taxMapping"
  | "eventPlaceTermId"
  | "centerOfGravity";

export type AppSettingsFieldKeys =
  | AppConfigSettingsFieldKeys
  | AppSettingsDefaultFieldKeys;

export type AppSettingsFieldDefinitions = PartialRecord<
  AppSettingsFieldKeys,
  AppSettingField
>;

export type AppSettings = PartialRecord<AppSettingsFieldKeys, AppSetting>;

/** A multilingual setting: one field per active language (`<key>_<lang>`, the input names), the default language required. */
const multilangSettingSchema = (key: string, html: boolean) =>
  object().shape(
    Object.fromEntries(
      getAppConfig().activeLanguages.map((lang) => [
        `${key}_${lang}`,
        html
          ? lang === defaultLanguage
            ? string().nonEmptyHtml().required("validation.mixed.required")
            : string()
          : defaultLanguageText(lang),
      ])
    )
  );

// t("settings.error.label", "No label translation key has been defined")
export const settingFields: AppSettingsFieldDefinitions = {
  contactEmail: {
    defaultValue: "",
    type: "text",
    // t("settings.contactEmail.label", "Contact email address (receives location suggestion notifications)")
    label: "settings.contactEmail.label",
    validationSchema: object().shape({
      contactEmail: string().emailList().required(),
    }),
    required: true,
  },
  contactInfo: {
    defaultValue: "",
    type: "texteditor",
    // t("settings.contactInfo.label", "Contact information at bottom of admin tool")
    label: "settings.contactInfo.label",
    validationSchema: object().shape({
      contactInfo: string()
        .nonEmptyHtml()
        .required("validation.mixed.required"),
    }),
    required: true,
  },
  suggestionsIntro: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsIntro.label", "Intro of the location suggestion page")
    label: "settings.suggestionsIntro.label",
    validationSchema: multilangSettingSchema("suggestionsIntro", true),
    required: true,
    getUpdateValue: multilangUpdateValue("suggestionsIntro"),
  },
  suggestionsIntroEvent: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsIntroEvent.label", "Intro of the event suggestion page")
    label: "settings.suggestionsIntroEvent.label",
    validationSchema: multilangSettingSchema("suggestionsIntroEvent", true),
    required: true,
    getUpdateValue: multilangUpdateValue("suggestionsIntroEvent"),
  },
  suggestionsTandCInfo: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsTandCInfo.label", "Short text above the consent tick box on the suggestion page.")
    label: "settings.suggestionsTandCInfo.label",
    validationSchema: multilangSettingSchema("suggestionsTandCInfo", true),
    required: true,
    getUpdateValue: multilangUpdateValue("suggestionsTandCInfo"),
  },
  suggestionsMetaDesc: {
    defaultValue: "",
    type: "multilangtextarea",
    // t("settings.suggestionsMetaDesc.label", "Suggestion page meta description.")
    label: "settings.suggestionsMetaDesc.label",
    validationSchema: multilangSettingSchema("suggestionsMetaDesc", false),
    required: true,
    getUpdateValue: multilangUpdateValue("suggestionsMetaDesc"),
  },
  quickSearchInfo: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.quickSearchInfo.label", "Short information above quick search")
    label: "settings.quickSearchInfo.label",
    validationSchema: multilangSettingSchema("quickSearchInfo", true),
    required: true,
    getUpdateValue: multilangUpdateValue("quickSearchInfo"),
  },
  defaultMetaDesc: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.defaultMetaDesc.label", "Fallback Meta Description")
    label: "settings.defaultMetaDesc.label",
    validationSchema: multilangSettingSchema("defaultMetaDesc", true),
    required: true,
    getUpdateValue: multilangUpdateValue("defaultMetaDesc"),
  },
  centerOfGravity: {
    defaultValue: {
      lat: 52.518415,
      lng: 13.407183,
    },
    type: "latlng",
    // t("settings.centerOfGravity.label","Center of map (geo referencing)")
    label: "settings.centerOfGravity.label",
    required: true,
    validationSchema: object().shape({
      // t("form.error.notCorrectLatitude","This seems not to be a latitude value")
      lat: latitudeRule("form.error.notCorrectLatitude"),
      // t("form.error.notCorrectLongitude","This seems not to be a longitude value")
      lng: longitudeRule("form.error.notCorrectLongitude"),
    }),
    printComponent: asSettingComponent(MapLocation),
    formComponent: asSettingComponent(LocationPicker),
    getFormComponentProps: (fieldDefs, value) => {
      const stored = value as Record<string, unknown>;
      const defaults = defaultsOf(fieldDefs);
      return {
        lng: stored.lng ?? defaults.lng,
        lat: stored.lat ?? defaults.lat,
        required:
          yupIsFieldRequired("lat", fieldDefs.validationSchema) ||
          yupIsFieldRequired("lng", fieldDefs.validationSchema),
      };
    },
    getUpdateValue: (_fieldDefs, newData) => {
      return {
        lng: newData.lng,
        lat: newData.lat,
      };
    },
  },
  taxMapping: {
    defaultValue: {
      typeOfInstitution: "",
      typeOfOrganisation: "",
      eventType: "",
      targetAudience: "",
      accessibility: "",
    },
    type: "taxMapping",
    // t("settings.taxMapping.label","Mapped taxonomies")
    label: "settings.taxMapping.label",
    required: true,
    validationSchema: object().shape({
      typeOfInstitution: string().required(),
      typeOfOrganisation: string().required(),
      targetAudience: string().required(),
      eventType: string().required(),
      accessibility: string().required(),
    }),
    printComponent: asSettingComponent(MappedTaxonomies),
    formComponent: asSettingComponent(MappedTaxonomiesPicker),
    getFormComponentProps: (fieldDefs, value) => {
      const stored = value as Record<string, unknown>;
      const defaults = defaultsOf(fieldDefs);
      return {
        validationSchema: fieldDefs.validationSchema,
        typeOfInstitution:
          stored.typeOfInstitution ?? defaults.typeOfInstitution,
        typeOfOrganisation:
          stored.typeOfOrganisation ?? defaults.typeOfOrganisation,
        targetAudience: stored.targetAudience ?? defaults.targetAudience,
        eventType: stored.eventType ?? defaults.eventType,
        accessibility: stored.accessibility ?? defaults.accessibility,
      };
    },
    getUpdateValue: (_fieldDefs, newData) => {
      return {
        typeOfInstitution: newData.typeOfInstitution,
        typeOfOrganisation: newData.typeOfOrganisation,
        targetAudience: newData.targetAudience,
        eventType: newData.eventType,
        accessibility: newData.accessibility,
      };
    },
  },
  eventPlaceTermId: {
    defaultValue: "",
    type: "eventPlaceTerm",
    // t("settings.eventPlaceTermId.label", "Term for event locations")
    label: "settings.eventPlaceTermId.label",
    required: false,
    validationSchema: object().shape({
      eventPlaceTermId: string(),
    }),
    printComponent: asSettingComponent(EventPlaceTerm),
    formComponent: asSettingComponent(EventPlaceTermPicker),
    getFormComponentProps: (_fieldDefs, value) => ({
      value: value === undefined || value === null ? "" : String(value),
    }),
    getUpdateValue: (_fieldDefs, newData) => newData.eventPlaceTermId ?? "",
  },
};

export const getSettingsDefaultSettings = (): AppSettings => {
  const defaultSettings: AppSettings = Object.fromEntries(
    Object.keys(settingFields).map((key) => [
      key,
      {
        key,
        value: settingFields[key as AppSettingsFieldKeys]?.defaultValue ?? "",
      },
    ])
  );

  const config = getAppConfig();

  if (config.settings && Array.isArray(Object.keys(config.settings)))
    for (const key of Object.keys(config.settings)) {
      defaultSettings[key as AppSettingsFieldKeys] = {
        key,
        value: config?.settings
          ? (config?.settings[key as AppSettingsFieldKeys]?.defaultValue ?? "")
          : "",
      };
    }

  return defaultSettings;
};

export const getSettingsFieldDefinitions = (): AppSettingsFieldDefinitions => {
  const config = getAppConfig();
  return { ...settingFields, ...(config.settings ?? {}) };
};

export const getSettingsFieldKeys = (): AppSettingsFieldKeys[] =>
  Object.keys(getSettingsFieldDefinitions()) as AppSettingsFieldKeys[];

export const getSettingsValidationSchema = (): AnyObjectSchema => {
  const fieldDefs = getSettingsFieldDefinitions();

  let completeSchema: AnyObjectSchema | undefined;

  for (const setting of Object.keys(fieldDefs) as AppSettingsFieldKeys[]) {
    const schema = fieldDefs[setting]?.validationSchema;
    if (!completeSchema) {
      completeSchema = schema;
    } else {
      completeSchema = completeSchema.concat(schema as AnyObjectSchema);
    }
  }

  // the default settings are always there, so at least one schema is
  return completeSchema as AnyObjectSchema;
};
