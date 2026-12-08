import { useState, useEffect } from "react";
import { backButtonAccessRules } from "~/config/moduleaccessrules";
import { object, type AnyObjectSchema, type ObjectShape } from "yup";
import { requiredChoiceShape } from "~/validation/rules";
import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { filteredOutputByWhitelist, PublishStatus } from "@culturemap/core";
import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import pick from "lodash/pick";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModuleEventCreateSchema } from "./forms";
import { newDateRow, withEndsOnTheirDays } from "./forms/eventDateRows";
import { useEventCreateMutation } from "./hooks";
import {
  useAuthentication,
  useSuccessfullySavedToast,
  useRouter,
  useConfig,
} from "~/hooks";

import { Separator } from "@chakra-ui/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { moduleRootPath, multiLangFields } from "./moduleConfig";

import {
  ModuleForm,
  eventPlaceFromFormValues,
  type EventQueryResult,
} from "./forms";
import { usePlaceTaxonomies } from "./hooks/usePlaceTaxonomies";
import {
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  mapGroupOptionsToData,
} from "~/utils";

const eventGetTaxonomies = gql`
  query event {
    moduleTaxonomies(key: "event") {
      id
      name
      collectPrimaryTerm
      isRequired
      terms {
        id
        name
      }
    }
  }
`;

export const EventsCreate = () => {
  const config = useConfig();
  const router = useRouter();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const [firstMutation, firstMutationResults] = useEventCreateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(ModuleEventCreateSchema);

  const disableForm = firstMutationResults.loading;

  const { data, loading, error } = useQuery<EventQueryResult>(
    eventGetTaxonomies,
    {
      variables: {
        id: parseInt(router.query.id, 10),
      },
    }
  );

  useEffect(() => {
    if (!data || !Array.isArray(data.moduleTaxonomies)) return;

    const requiredModules: ObjectShape = {};
    for (const m of data.moduleTaxonomies) {
      if (!m?.isRequired || !Array.isArray(m.terms) || m.terms.length === 0)
        continue;

      const keys = m.terms.map((t) => `tax_${m.id}_${t.id}`);

      Object.assign(requiredModules, requiredChoiceShape(`tax_${m.id}`, keys));
    }

    if (Object.keys(requiredModules).length > 0) {
      setExtendedValidationSchema(
        ModuleEventCreateSchema.concat(
          object().shape({
            // t("validation.array.minOneItem", "Please select at least one item")
            ...requiredModules,
          })
        )
      );
    }
  }, [data]);

  const {
    taxonomies: placeTaxonomies,
    fixedTerm: fixedPlaceTerm,
    loading: placeLoading,
    failed: placeFailed,
  } = usePlaceTaxonomies();

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(extendedValidationSchema),
    defaultValues: {
      city: config.defaultCity,
      dates: [newDateRow()],
    },
  });

  const {
    handleSubmit,
    setError,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);

    const terms: { id: number }[] = [];
    if (Array.isArray(data?.moduleTaxonomies)) {
      for (const module of data.moduleTaxonomies) {
        if (Array.isArray(module.terms) && module.terms.length > 0) {
          terms.push(
            ...mapGroupOptionsToData(newData, module.terms, `tax_${module.id}`)
          );
        }
      }
    }

    try {
      if (appUser) {
        const postData = {
          owner: {
            connect: {
              id: appUser.id,
            },
          },
          ...(newData.locationId
            ? {
                locations: {
                  connect: {
                    id: newData.locationId,
                  },
                },
              }
            : {}),
          dates: {
            create: withEndsOnTheirDays(newData.dates),
          },
          address: newData?.address ?? "",
          organiser: newData?.organiser ?? "",
          isFree: !!newData?.isFree,
          ticketFee: newData?.ticketFee ?? "",
          isImported: false,
          ...eventPlaceFromFormValues(newData, "create"),
          status: PublishStatus.DRAFT,
          terms: {
            connect: terms,
          },
          socialMedia: pick(newData, ["facebook", "instagram", "website"]),
          ...(filteredOutputByWhitelist(
            multiLangRHFormDataToJson(
              newData,
              multiLangFields,
              config.activeLanguages ?? ["en"]
            ),
            [],
            multiLangFields
          ) as { slug: Record<string, string> }),
        };

        postData.slug.en = `${postData.slug.de}-en`;

        const mutationResults = await firstMutation(postData);

        if (!mutationResults.errors) {
          successToast();

          setIsNavigatingAway(true);
          router.push(
            `${moduleRootPath}/update/${mutationResults.data?.eventCreate?.id}`
          );
        } else {
          const slugError = multiLangSlugUniqueError(
            mutationResults.errors,
            setError,
            ["de"]
          );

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
      title: t("module.events.title", "Events"),
    },
    {
      title: t("module.events.menuitem.createevent", "Add new event"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Event"),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.savedraft", "Save draft"),
      userCan: "eventCreate",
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
            <ModulePage isLoading={loading || placeLoading} isError={!!error}>
              {hasFormError && (
                <>
                  <TextErrorMessage error="general.writeerror.desc" />
                  <Separator />
                </>
              )}
              <ModuleForm
                action="create"
                data={data}
                validationSchema={extendedValidationSchema}
                placeTaxonomies={placeTaxonomies}
                fixedPlaceTerm={fixedPlaceTerm}
                placeTaxonomiesFailed={placeFailed}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
