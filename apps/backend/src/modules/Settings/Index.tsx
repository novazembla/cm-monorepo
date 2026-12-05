import { createElement } from "react";
import { settingsQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";
import { Stat, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";
import {
  getSettingsFieldDefinitions,
  type AppSettingsFieldKeys,
  type AppSettingField,
  type AppSettingsFieldDefinitions,
  type SettingFieldProps,
} from "~/config";

import { MultiLangHtml } from "~/components/ui";

import {
  moduleRootPath,
  findSettingDbValueByKey,
  type SettingsQueryResult,
} from "./moduleConfig";

const Setting = ({
  setting,
  valueInDb,
}: {
  setting: AppSettingsFieldKeys;
  valueInDb: unknown;
}) => {
  const settingsFieldDefinitions: AppSettingsFieldDefinitions =
    getSettingsFieldDefinitions();
  const { t } = useTranslation();

  const value = valueInDb ?? settingsFieldDefinitions[setting]?.defaultValue;

  let print: React.ReactNode;

  const printComponent = settingsFieldDefinitions[setting]?.printComponent;

  if (printComponent) {
    const props = (
      typeof value !== "object" ? { value } : value
    ) as SettingFieldProps;

    print = createElement(printComponent, props);
  } else {
    if (
      ["multilangtexteditor", "multilangtextarea", "texteditor"].includes(
        settingsFieldDefinitions[setting]?.type ?? ""
      )
    ) {
      print = <MultiLangHtml json={value as Record<string, string> | string} />;
    } else {
      if (typeof value === "object") {
        print = Object.entries(value as Record<string, unknown>)
          .map(([, value]) => value)
          .join(", ");
      } else {
        print = value ? (
          (value as React.ReactNode)
        ) : (
          <Text color="red.600">
            {t(
              "settings.empty.defaultvalue",
              "Empty! Please update the settings"
            )}
          </Text>
        );
      }
    }
  }

  return (
    <Stat.Root mb="4">
      <Stat.Label fontSize="lg" fontWeight="bold">
        {settingsFieldDefinitions[setting]?.label
          ? t(`${settingsFieldDefinitions[setting]?.label}`)
          : t("settings.error.label")}
      </Stat.Label>
      <Stat.ValueText mt="-1" fontSize="md" fontWeight="normal">
        {print}
      </Stat.ValueText>
    </Stat.Root>
  );
};

export const SettingsIndex = () => {
  const settingsFieldDefinitions: AppSettingsFieldDefinitions =
    getSettingsFieldDefinitions();
  const { t } = useTranslation();

  const { data, loading, error } = useQuery<SettingsQueryResult>(
    settingsQueryGQL,
    {
      variables: {
        scope: "settings",
      },
    }
  );

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.settings.title", "Settings"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: "/settings/update",
      label: t("module.settings.button.update", "Update settings"),
      userCan: "settingUpdate",
    },
  ];

  return (
    <>
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage isLoading={loading} isError={!!error}>
        {Array.isArray(data?.settings) &&
          Object.entries(settingsFieldDefinitions).map(
            ([settingKey, fieldDefinition]) => {
              return (
                <Setting
                  key={settingKey}
                  valueInDb={findSettingDbValueByKey(
                    settingKey as AppSettingsFieldKeys,
                    data.settings ?? [],
                    fieldDefinition as AppSettingField
                  )}
                  setting={settingKey as AppSettingsFieldKeys}
                />
              );
            }
          )}
      </ModulePage>
    </>
  );
};
