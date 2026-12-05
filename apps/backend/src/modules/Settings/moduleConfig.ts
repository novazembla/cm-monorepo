import type { AppSettingsFieldKeys, AppSettingField } from "~/config";

export const moduleRootPath = "/settings";

/** A stored setting as the settings query returns it. */
export type StoredSetting = {
  id?: number;
  key: string;
  value: { json?: unknown };
};

export type SettingsQueryResult = { settings?: StoredSetting[] };

export const findSettingDbValueByKey = (
  key: AppSettingsFieldKeys,
  data: StoredSetting[],
  fieldDefinition: AppSettingField
) => {
  return (
    data.find((setting) => setting.key === key)?.value?.json ??
    fieldDefinition.defaultValue
  );
};
