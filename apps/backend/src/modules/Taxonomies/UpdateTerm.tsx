import { useState } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModuleTermSchema } from "./forms";
import { useTermUpdateMutation } from "./hooks";
import {
  useAuthentication,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  useFillFormOnce,
} from "~/hooks";

import { Separator, Spinner } from "@chakra-ui/react";
import { filteredOutputByWhitelist, termQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { MultiLangValue } from "~/components/ui";

import { moduleRootPath, multiLangFields } from "./moduleConfig";

import { TaxonomyForm, type TermReadResult } from "./forms";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
} from "~/utils";
export const UpdateTerm = () => {
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const { data, loading, error } = useQuery<TermReadResult>(termQueryGQL, {
    variables: {
      id: parseInt(router.query.id, 10),
    },
  });

  const [firstMutation, firstMutationResults] = useTermUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(ModuleTermSchema),
  });

  const {
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  useFillFormOnce(
    data?.term?.id,
    !!data?.term,
    () => {
      if (!data?.term) return;

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(data.term, [], multiLangFields),
            multiLangFields,
            config.activeLanguages
          ),
          iconKey: data?.term?.iconKey,
          berlinDeKey: data?.term?.berlinDeKey,
          hasReducedVisibility: !!data?.term?.hasReducedVisibility,
          color: data?.term?.color ?? "",
          colorDark: data?.term?.colorDark ?? "",
          hasIcons: !!data?.term?.taxonomy.hasIcons,
          hasColor: !!data?.term?.taxonomy?.hasColor,
          hasReducedVisibilityField:
            !!data?.term?.taxonomy.hasReducedVisibility,
          collectPrimaryTerm: !!data?.term?.taxonomy?.collectPrimaryTerm,
        },
        resetOnLoadOptions
      );
    },
    [reset, config.activeLanguages]
  );

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    try {
      if (appUser) {
        const { errors } = await firstMutation(parseInt(router.query.id, 10), {
          ...filteredOutputByWhitelist(
            multiLangRHFormDataToJson(
              newData,
              multiLangFields,
              config.activeLanguages
            ),
            [],
            multiLangFields
          ),
          iconKey: newData.iconKey,
          berlinDeKey: newData.berlinDeKey,
          hasReducedVisibility: !!newData.hasReducedVisibility,
          color: newData.color,
          colorDark: newData.colorDark,
        });

        if (!errors) {
          successToast();
          keepSavedValuesAsDefaults(formMethods);
        } else {
          const slugError = multiLangSlugUniqueError(errors, setError);

          if (!slugError) setHasFormError(true);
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
      title: t("module.taxonomies.title", "Taxonomies"),
    },
    {
      path: `${moduleRootPath}/${router.query.taxId}/terms`,
      title: data?.term?.taxonomy ? (
        <MultiLangValue json={data?.term?.taxonomy.name} />
      ) : (
        <Spinner size="xs" color="gray.600" />
      ),
    },
    {
      title: t("module.taxonomies.page.title.updatetax", "Update term"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: `${moduleRootPath}/${parseInt(router.query.taxId, 10)}/terms`,
      label: t("module.button.cancel", "Cancel"),
      userCan: "taxRead",
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.update", "Update"),
      userCan: "taxUpdate",
      isDisabled: !!error,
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
              <TaxonomyForm
                type="term"
                action="update"
                term={data?.term}
                taxonomy={data?.term?.taxonomy}
                validationSchema={ModuleTermSchema}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
