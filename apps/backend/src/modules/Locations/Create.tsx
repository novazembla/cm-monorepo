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

import { ModuleLocationCreateSchema } from "./forms";
import { useLocationCreateMutation } from "./hooks";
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

import { ModuleForm, type LocationQueryResult } from "./forms";
import {
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  mapGroupOptionsToData,
  mapPrimaryTermsToData,
} from "~/utils";

const locationGetTaxonomies = gql`
  query moduleTaxonomies {
    moduleTaxonomies(key: "location") {
      id
      name
      slug
      isRequired
      collectPrimaryTerm
      terms {
        id
        slug
        name
      }
    }
  }
`;

export const LocationsCreate = () => {
  const config = useConfig();
  const router = useRouter();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const [firstMutation, firstMutationResults] = useLocationCreateMutation();
  const [hasFormError, setHasFormError] = useState(false);
  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(ModuleLocationCreateSchema);

  const disableForm = firstMutationResults.loading;

  const { data, loading, error } = useQuery<LocationQueryResult>(
    locationGetTaxonomies,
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
        ModuleLocationCreateSchema.concat(
          object().shape({
            // t("validation.array.minOneItem", "Please select at least one item")
            ...requiredModules,
          })
        )
      );
    }
  }, [data]);

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    defaultValues: {
      city: config.defaultCity,
    },
    resolver: yupResolver(extendedValidationSchema),
  });

  const {
    handleSubmit,
    setError,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    try {
      if (appUser) {
        const terms: { id: number }[] = [];
        if (Array.isArray(data?.moduleTaxonomies)) {
          for (const module of data.moduleTaxonomies) {
            if (Array.isArray(module.terms) && module.terms.length > 0) {
              terms.push(
                ...mapGroupOptionsToData(
                  newData,
                  module.terms,
                  `tax_${module.id}`
                )
              );
            }
          }
        }

        const primaryTerms = mapPrimaryTermsToData(
          "connect",
          newData,
          data?.moduleTaxonomies
        );

        if (primaryTerms?.primaryTerms?.connect) {
          for (const term of primaryTerms.primaryTerms.connect) {
            if (!terms.find((t) => t.id === term.id))
              terms.push({ id: term.id });
          }
        }

        const mutationResults = await firstMutation({
          owner: {
            connect: {
              id: appUser.id,
            },
          },
          lat: newData.lat,
          lng: newData.lng,
          status: PublishStatus.DRAFT,
          eventLocationId: newData.eventLocationId
            ? parseInt(newData.eventLocationId, 10)
            : undefined,
          agency: newData.agency,
          terms: {
            connect: terms,
          },
          ...primaryTerms,
          address: pick(newData, [
            "co",
            "street1",
            "street2",
            "houseNumber",
            "city",
            "postCode",
          ]),
          contactInfo: pick(newData, ["email1", "email2", "phone1", "phone2"]),
          socialMedia: pick(newData, [
            "facebook",
            "bluesky",
            "instagram",
            "youtube",
            "website",
          ]),
          ...filteredOutputByWhitelist(
            multiLangRHFormDataToJson(
              newData,
              multiLangFields,
              config.activeLanguages
            ),
            [],
            multiLangFields
          ),
        });

        if (!mutationResults.errors) {
          successToast();
          setIsNavigatingAway(true);
          router.push(
            `${moduleRootPath}/update/${mutationResults.data?.locationCreate?.id}`
          );
        } else {
          const slugError = multiLangSlugUniqueError(
            mutationResults.errors,
            setError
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
      title: t("module.locations.title", "Locations"),
    },
    {
      title: t("module.locations.menuitem.createlocation", "Add new location"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Location"),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.savedraft", "Save draft"),
      userCan: "locationCreate",
    },
  ];

  return (
    <>
      <FormNavigationBlock
        shouldBlock={!isNavigatingAway && isDirty && !isSubmitting}
      />
      <FormProvider {...formMethods}>
        <FormScrollInvalidIntoView hasFormError={hasFormError} />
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
              <ModuleForm
                action="create"
                data={data}
                validationSchema={extendedValidationSchema}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
