import { createElement } from "react";
import {
  FieldInput,
  FieldRow,
  FieldTextEditor,
  FieldMultiLangTextEditor,
} from "~/components/forms";
import { Text, Box } from "@chakra-ui/react";

import {
  getSettingsFieldDefinitions,
  type AppSettingsFieldKeys,
  type AppSettingField,
} from "~/config";

import { findSettingDbValueByKey, type StoredSetting } from "../moduleConfig";
import { useTranslation } from "react-i18next";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

export const UpdateForm = ({ data }: { data?: StoredSetting[] }) => {
  const { t } = useTranslation();
  const settingsFieldDefinitions = getSettingsFieldDefinitions();

  if (!data) return null;

  return (
    <>
      {Object.entries(settingsFieldDefinitions).map(
        ([settingKey, fieldDefinition]) => {
          const value = findSettingDbValueByKey(
            settingKey as AppSettingsFieldKeys,
            data,
            fieldDefinition as AppSettingField
          );

          if (
            fieldDefinition.formComponent &&
            fieldDefinition.getFormComponentProps
          )
            return (
              <Box mt="4" _first={{ mt: 0 }} w="100%" key={settingKey}>
                <Text>{t(fieldDefinition.label)}</Text>
                <Box mt="0.5" w="100%">
                  {createElement(fieldDefinition.formComponent, {
                    key: settingKey,
                    ...fieldDefinition.getFormComponentProps(
                      fieldDefinition,
                      value
                    ),
                  })}
                </Box>
              </Box>
            );

          if (fieldDefinition.type === "texteditor")
            return (
              <FieldRow key={settingKey}>
                <FieldTextEditor
                  type="basic"
                  name={settingKey}
                  id={settingKey}
                  label={t(fieldDefinition.label)}
                  isRequired={yupIsFieldRequired(
                    settingKey,
                    fieldDefinition.validationSchema
                  )}
                  settings={{
                    defaultValue: value as string,
                  }}
                />
              </FieldRow>
            );
          if (fieldDefinition.type === "multilangtexteditor")
            return (
              <FieldRow key={settingKey}>
                <FieldMultiLangTextEditor
                  type="basic"
                  name={settingKey}
                  id={settingKey}
                  label={t(fieldDefinition.label)}
                  validationSchema={fieldDefinition.validationSchema}
                  settings={{
                    defaultValues: value,
                  }}
                />
              </FieldRow>
            );
          if (fieldDefinition.type === "multilangtextarea")
            return (
              <FieldRow key={settingKey}>
                <FieldMultiLangTextarea
                  type="basic"
                  name={settingKey}
                  id={settingKey}
                  label={t(fieldDefinition.label)}
                  validationSchema={fieldDefinition.validationSchema}
                  settings={{
                    defaultValues: value,
                  }}
                />
              </FieldRow>
            );
          return (
            <FieldRow key={settingKey}>
              <FieldInput
                name={settingKey}
                id={settingKey}
                type={fieldDefinition.type}
                label={t(fieldDefinition.label)}
                isRequired={yupIsFieldRequired(
                  settingKey,
                  fieldDefinition.validationSchema
                )}
                settings={{
                  defaultValue: value as string,
                }}
              />
            </FieldRow>
          );
        }
      )}
    </>
  );
};
