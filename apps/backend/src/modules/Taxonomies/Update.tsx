import { useState } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import type { AnyObjectSchema } from "yup";
import { object } from "yup";
import { requiredChoiceShape } from "~/validation/rules";

import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModuleTaxonomySchema } from "./forms";
import { useTaxonomyUpdateMutation } from "./hooks";
import {
  useAuthentication,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  useModules,
  useFillFormOnce,
} from "~/hooks";

import { Separator } from "@chakra-ui/react";
import { filteredOutputByWhitelist, taxonomyQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import {
  moduleRootPath,
  multiLangFields,
  modulesWithTaxonomies,
} from "./moduleConfig";

import { TaxonomyForm, type TaxonomyReadResult } from "./forms";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  mapGroupOptionsToData,
  mapDataToGroupOptions,
} from "~/utils";

export const TaxonomiesUpdate = () => {
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const modules = useModules();

  const { data, loading, error } = useQuery<TaxonomyReadResult>(
    taxonomyQueryGQL,
    {
      variables: {
        id: parseInt(router.query.id, 10),
      },
    }
  );

  const [firstMutation, firstMutationResults] = useTaxonomyUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);
  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(ModuleTaxonomySchema);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(extendedValidationSchema),
  });

  const {
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  useFillFormOnce(
    data?.taxonomy?.id,
    !!data?.taxonomy,
    () => {
      if (!data?.taxonomy) return;

      const activeModules = modulesWithTaxonomies(modules);

      const moduleKeys = activeModules.map((m) => `modules_${m.id}`);

      // always set: the rule follows the configured modules, so it is dropped when
      // no module takes taxonomies any more
      setExtendedValidationSchema(
        moduleKeys.length
          ? ModuleTaxonomySchema.concat(
              object().shape({
                // t("validation.array.minOneItem", "Please select at least one item")

                ...requiredChoiceShape("modules", moduleKeys),
              })
            )
          : ModuleTaxonomySchema
      );

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(data.taxonomy, [], multiLangFields),
            multiLangFields,
            config.activeLanguages
          ),
          hasIcons: !!data.taxonomy.hasIcons,
          hasReducedVisibility: !!data.taxonomy.hasReducedVisibility,
          hasColor: !!data.taxonomy.hasColor,
          collectPrimaryTerm: !!data.taxonomy.collectPrimaryTerm,
          isRequired: !!data.taxonomy.isRequired,
          modules: false,
          ...mapDataToGroupOptions(
            data?.taxonomy?.modules,
            activeModules,
            "modules"
          ),
        },
        resetOnLoadOptions
      );
    },
    [reset, config.activeLanguages, modules]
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
          hasIcons: !!newData.hasIcons,
          hasReducedVisibility: !!newData.hasReducedVisibility,
          hasColor: !!newData.hasColor,
          collectPrimaryTerm: !!newData.collectPrimaryTerm,
          isRequired: !!newData.isRequired,
          modules: {
            set: mapGroupOptionsToData(
              newData,
              modulesWithTaxonomies(modules),
              "modules"
            ),
          },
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
      title: t(
        "module.taxonomies.page.title.updatetaxonomy",
        "Update taxonomy"
      ),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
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
                type="taxonomy"
                action="update"
                taxonomy={data?.taxonomy}
                validationSchema={extendedValidationSchema}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
