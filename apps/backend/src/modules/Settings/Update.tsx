import { useState, useEffect } from "react";
import { keepSavedValuesAsDefaults } from "~/components/forms/helpers";
import { useTranslation } from "react-i18next";

import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { useSettingsUpdateMutation } from "~/hooks/mutations";
import {
  useAuthentication,
  useTypedDispatch,
  useSuccessfullySavedToast,
} from "~/hooks";
import { settingsSet } from "~/redux/slices/settings";

import { Separator } from "@chakra-ui/react";
import { settingsQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import type { AppSettings } from "~/config";

import { moduleRootPath, type SettingsQueryResult } from "./moduleConfig";

import { UpdateForm } from "./forms";
import {
  getSettingsFieldKeys,
  getSettingsValidationSchema,
  getSettingsFieldDefinitions,
  type AppSettingField,
  type AppSettingsFieldKeys,
} from "~/config";
import { isObject } from "~/utils";

export const SettingsUpdate = () => {
  const dispatch = useTypedDispatch();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const { data, loading, error } = useQuery<SettingsQueryResult>(
    settingsQueryGQL,
    {
      variables: {
        scope: "settings",
      },
    }
  );

  const [firstMutation, firstMutationResults] = useSettingsUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const settingsValidationSchema = getSettingsValidationSchema();

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(settingsValidationSchema),
  });

  const {
    handleSubmit,
    reset,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  useEffect(() => {
    if (
      !data?.settings ||
      !Array.isArray(data.settings) ||
      data.settings.length === 0
    )
      return;
    const settingKeys = getSettingsFieldKeys();

    const values: FieldValues = {};

    for (const setting of data.settings) {
      if (
        (settingKeys as string[]).includes(setting.key) &&
        isObject(setting.value.json)
      )
        Object.assign(values, setting.value.json);
    }

    reset(values);
  }, [reset, data]);

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    try {
      if (appUser) {
        const fieldDefinitions = getSettingsFieldDefinitions();

        const mutationData = (
          Object.keys(fieldDefinitions) as AppSettingsFieldKeys[]
        ).map((key) => {
          const fieldDef: AppSettingField = fieldDefinitions[
            key
          ] as AppSettingField;
          return {
            key,
            scope: "settings",
            value: fieldDef.getUpdateValue
              ? fieldDef.getUpdateValue(fieldDef, newData)
              : newData[key],
          };
        });

        const { errors } = await firstMutation(mutationData);

        if (!errors) {
          // the store keeps `{ key, value }` per setting, as the settings loader stores it
          const settingInRedux: AppSettings = Object.fromEntries(
            (Object.keys(fieldDefinitions) as AppSettingsFieldKeys[]).map(
              (key) => {
                const fieldDef: AppSettingField = fieldDefinitions[
                  key
                ] as AppSettingField;
                return [
                  key,
                  {
                    key,
                    value: fieldDef.getUpdateValue
                      ? fieldDef.getUpdateValue(fieldDef, newData)
                      : newData[key],
                  },
                ];
              }
            )
          );

          dispatch(settingsSet(settingInRedux));

          successToast();
          keepSavedValuesAsDefaults(formMethods);
        } else {
          setHasFormError(true);
        }
      } else {
        setHasFormError(true);
      }
    } catch (err) {
      setHasFormError(true);
    }
  };

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.settings.title", "Settings"),
    },
    {
      title: t("module.settings.page.title.updatesettings", "Update settings"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      userCan: "settingRead",
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.save", "Save"),
      userCan: "settingUpdate",
    },
  ];

  return (
    <>
      <FormNavigationBlock
        shouldBlock={!isNavigatingAway && isDirty && !isSubmitting}
      />
      <FormProvider {...formMethods}>
        <FormScrollInvalidIntoView />
        <form noValidate onSubmit={handleSubmit(onSubmit)}>
          <fieldset disabled={disableForm}>
            <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
            <ModulePage isLoading={loading} isError={!!error}>
              {hasFormError && (
                <>
                  <TextErrorMessage error="general.writeerror.desc" />
                  <Separator />
                </>
              )}
              <UpdateForm data={data?.settings} />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
