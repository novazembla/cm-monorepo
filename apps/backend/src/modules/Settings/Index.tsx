import React from "react";
import { settingsQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";
import { Stat, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import {
  ModuleSubNav,
  ModulePage,
  ButtonListElement,
} from "~/components/modules";
import {
  getSettingsFieldDefinitions,
  AppSettingsFieldKeys,
  AppSettingField,
  AppSettingsFieldDefinitions,
} from "~/config";

import { MultiLangHtml } from "~/components/ui";

import { moduleRootPath, findSettingDbValueByKey } from "./moduleConfig";

const Setting = ({
  setting,
  valueInDb,
}: {
  setting: AppSettingsFieldKeys;
  valueInDb: any;
}) => {
  const settingsFieldDefinitions: AppSettingsFieldDefinitions =
    getSettingsFieldDefinitions();
  const { t } = useTranslation();

  let value = valueInDb ?? settingsFieldDefinitions[setting]?.defaultValue;

  let print;

  if (settingsFieldDefinitions[setting]?.printComponent) {
    let props = value;
    if (typeof value !== "object") props = { value };

    print = React.createElement(
      settingsFieldDefinitions[setting]?.printComponent as React.FC<any>,
      props
    );
  } else {
    if (
      ["multilangtexteditor", "multilangtextarea", "texteditor"].includes(
        settingsFieldDefinitions[setting]?.type ?? ""
      )
    ) {
      print = <MultiLangHtml json={value} />;
    } else {
      if (typeof value === "object") {
        print = Object.entries(value)
          .map(([, value]) => value)
          .join(", ");
      } else {
        if (!value)
          value = (
            <Text color="red.600">
              {t(
                "settings.empty.defaultvalue",
                "Empty! Please update the settings"
              )}
            </Text>
          );

        print = value;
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

const Index = () => {
  const settingsFieldDefinitions: AppSettingsFieldDefinitions =
    getSettingsFieldDefinitions();
  const { t } = useTranslation();

  const { data, loading, error } = useQuery<any>(settingsQueryGQL, {
    variables: {
      scope: "settings",
    },
  });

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
            ([settingKey, fieldDefinition], index: number) => {
              return (
                <Setting
                  key={index}
                  valueInDb={findSettingDbValueByKey(
                    settingKey as AppSettingsFieldKeys,
                    data.settings,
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
export default Index;
