import { useTypedSelector } from ".";
import type { AppSettingsFieldKeys, AppSetting } from "~/config";

/**
 * The stored value of every setting. The values are unknown until read; the ones the admin reads
 * itself have their type.
 */
export type AppSettingValues = Record<AppSettingsFieldKeys, unknown> & {
  contactInfo?: string;
  taxMapping?: Record<string, unknown> | null;
  centerOfGravity?: { lat: number; lng: number };
};

export const useSettings = (): AppSettingValues => {
  const { settings } = useTypedSelector(({ settings }) => settings);

  return Object.fromEntries(
    Object.keys(settings).map((key) => [
      key,
      (settings[key as AppSettingsFieldKeys] as AppSetting).value,
    ])
  ) as AppSettingValues;
};
