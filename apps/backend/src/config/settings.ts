import { object, string, ObjectSchema } from "yup";
import { PartialRecord } from "@culturemap/core";

import { getAppConfig } from "./config";
import { AppConfigSettingsFieldKeys } from "./tmpappconfig";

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
  value: any;
};

export type AppSettingField = {
  type: string;
  label: string;
  validationSchema: ObjectSchema<any>;
  defaultValue: any;
  required: boolean;
  printComponent?: React.FC<any>;
  formComponent?: React.FC<any>;
  getFormComponentProps?(fieldDefs: AppSettingField, value: any): any;
  getUpdateValue?(fieldDefs: AppSettingField, newData: any): any;
};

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
  ) as ObjectSchema<any>;

// t("settings.error.label", "No label translation key has been defined")
export const settingFields: AppSettingsFieldDefinitions = {
  contactEmail: {
    defaultValue: "",
    type: "text",
    // t("settings.contactEmail.label", "Contact email address (receives location suggestion notifications)")
    label: "settings.contactEmail.label",
    validationSchema: object().shape({
      contactEmail: string().emailList().required(),
    }) as ObjectSchema<any>,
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
    }) as ObjectSchema<any>,
    required: true,
  },
  suggestionsIntro: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsIntro.label", "Intro of the location suggestion page")
    label: "settings.suggestionsIntro.label",
    validationSchema: multilangSettingSchema("suggestionsIntro", true),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`suggestionsIntro_${lang}`],
        }),
        {}
      );
    },
  },
  suggestionsIntroEvent: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsIntroEvent.label", "Intro of the event suggestion page")
    label: "settings.suggestionsIntroEvent.label",
    validationSchema: multilangSettingSchema("suggestionsIntroEvent", true),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`suggestionsIntroEvent_${lang}`],
        }),
        {}
      );
    },
  },
  suggestionsTandCInfo: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.suggestionsTandCInfo.label", "Short text above the consent tick box on the suggestion page.")
    label: "settings.suggestionsTandCInfo.label",
    validationSchema: multilangSettingSchema("suggestionsTandCInfo", true),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`suggestionsTandCInfo_${lang}`],
        }),
        {}
      );
    },
  },
  suggestionsMetaDesc: {
    defaultValue: "",
    type: "multilangtextarea",
    // t("settings.suggestionsMetaDesc.label", "Suggestion page meta description.")
    label: "settings.suggestionsMetaDesc.label",
    validationSchema: multilangSettingSchema("suggestionsMetaDesc", false),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`suggestionsMetaDesc_${lang}`],
        }),
        {}
      );
    },
  },
  quickSearchInfo: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.quickSearchInfo.label", "Short information above quick search")
    label: "settings.quickSearchInfo.label",
    validationSchema: multilangSettingSchema("quickSearchInfo", true),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`quickSearchInfo_${lang}`],
        }),
        {}
      );
    },
  },
  defaultMetaDesc: {
    defaultValue: "",
    type: "multilangtexteditor",
    // t("settings.defaultMetaDesc.label", "Fallback Meta Description")
    label: "settings.defaultMetaDesc.label",
    validationSchema: multilangSettingSchema("defaultMetaDesc", true),
    required: true,
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      const config = getAppConfig();
      return config.activeLanguages.reduce(
        (acc: any, lang: any) => ({
          ...acc,

          [lang]: newData[`defaultMetaDesc_${lang}`],
        }),
        {}
      );
    },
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
    }) as ObjectSchema<any>,
    printComponent: MapLocation,
    formComponent: LocationPicker,
    getFormComponentProps: (fieldDefs: AppSettingField, value: any) => {
      return {
        lng: value["lng"] ?? fieldDefs.defaultValue.lng,
        lat: value["lat"] ?? fieldDefs.defaultValue.lat,
        required:
          yupIsFieldRequired("lat", fieldDefs.validationSchema) ||
          yupIsFieldRequired("lng", fieldDefs.validationSchema),
      };
    },
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      return {
        lng: newData["lng"],
        lat: newData["lat"],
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
    }) as ObjectSchema<any>,
    printComponent: MappedTaxonomies,
    formComponent: MappedTaxonomiesPicker,
    getFormComponentProps: (fieldDefs: AppSettingField, value: any) => {
      return {
        validationSchema: fieldDefs.validationSchema,
        typeOfInstitution:
          value["typeOfInstitution"] ??
          fieldDefs.defaultValue.typeOfInstitution,
        typeOfOrganisation:
          value["typeOfOrganisation"] ??
          fieldDefs.defaultValue.typeOfOrganisation,
        targetAudience:
          value["targetAudience"] ?? fieldDefs.defaultValue.targetAudience,
        eventType: value["eventType"] ?? fieldDefs.defaultValue.eventType,
        accessibility:
          value["accessibility"] ?? fieldDefs.defaultValue.accessibility,
      };
    },
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) => {
      return {
        typeOfInstitution: newData["typeOfInstitution"],
        typeOfOrganisation: newData["typeOfOrganisation"],
        targetAudience: newData["targetAudience"],
        eventType: newData["eventType"],
        accessibility: newData["accessibility"],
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
    }) as ObjectSchema<any>,
    printComponent: EventPlaceTerm,
    formComponent: EventPlaceTermPicker,
    getFormComponentProps: (fieldDefs: AppSettingField, value: any) => ({
      value: value === undefined || value === null ? "" : String(value),
    }),
    getUpdateValue: (fieldDefs: AppSettingField, newData: any) =>
      newData.eventPlaceTermId ?? "",
  },
};

export const getSettingsDefaultSettings = (): AppSettings => {
  let defaultSettings: AppSettings = Object.keys(settingFields).reduce(
    (acc, key) => ({
      ...acc,
      [key]: {
        key,
        value: settingFields[key as AppSettingsFieldKeys]?.defaultValue ?? "",
      },
    }),
    {}
  );

  const config = getAppConfig();

  if (config.settings && Array.isArray(Object.keys(config.settings)))
    defaultSettings = Object.keys(config.settings).reduce(
      (acc, key) => ({
        ...acc,
        [key]: {
          key,
          value: config?.settings
            ? (config?.settings[key as AppSettingsFieldKeys]?.defaultValue ??
              "")
            : "",
        },
      }),
      defaultSettings
    );

  return defaultSettings;
};

export const getSettingsFieldDefinitions = (): AppSettingsFieldDefinitions => {
  const config = getAppConfig();
  return { ...settingFields, ...(config.settings ?? {}) };
};

export const getSettingsFieldKeys = (): AppSettingsFieldKeys[] =>
  Object.keys(getSettingsFieldDefinitions()) as AppSettingsFieldKeys[];

export const getSettingsValidationSchema = () => {
  const fieldDefs = getSettingsFieldDefinitions();

  let completeSchema: any = undefined;

  (Object.keys(fieldDefs) as AppSettingsFieldKeys[]).forEach((setting) => {
    if (!completeSchema) {
      completeSchema = fieldDefs[setting]?.validationSchema;
    } else {
      completeSchema = completeSchema.concat(
        fieldDefs[setting]?.validationSchema
      );
    }
  });

  return completeSchema;
};
