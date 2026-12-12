import { useState } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import {
  backButtonAccessRules,
  updateButtonAccessRules,
} from "~/config/moduleaccessrules";
import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModulePageUpdateSchema } from "./forms";
import { usePageUpdateMutation } from "./hooks";
import {
  useAuthentication,
  usePreviewWithSave,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  warmFrontendCache,
  useFillFormOnce,
} from "~/hooks";

import { Separator } from "@chakra-ui/react";
import { filteredOutputByWhitelist, PublishStatus } from "@culturemap/core";

import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { moduleRootPath, multiLangFields } from "./moduleConfig";

import { PageForm, type PageQueryResult } from "./forms";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  multiLangTranslationsJsonRHFormData,
  multiLangImageMetaRHFormDataToJson,
} from "~/utils";

const pageAndContentAuthorsQueryGQL = gql`
  query page($id: Int!) {
    page(id: $id) {
      id
      title
      slug
      intro
      content
      metaDesc
      status
      ownerId

      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
      createdAt
      updatedAt
    }
    adminUsers(roles: ["administrator", "editor", "contributor"]) {
      id
      firstName
      lastName
    }
  }
`;

export const PagesUpdate = () => {
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);
  const [activeUploadCounter, setActiveUploadCounter] = useState<number>(0);

  const { data, loading, error } = useQuery<PageQueryResult>(
    pageAndContentAuthorsQueryGQL,
    {
      variables: {
        id: parseInt(router.query.id, 10),
      },
    }
  );

  const [firstMutation, firstMutationResults] = usePageUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(ModulePageUpdateSchema),
  });

  const {
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  useFillFormOnce(
    data?.page?.id,
    !!data?.page,
    () => {
      if (!data?.page) return;

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(
              data.page,
              ["ownerId", "status"],
              multiLangFields
            ),
            multiLangFields,
            config.activeLanguages
          ),
          heroImage: data.page.heroImage?.id,
          heroImage_cropPosition: data.page.heroImage?.cropPosition,
          ...multiLangTranslationsJsonRHFormData(
            data?.page?.heroImage,
            ["alt", "credits"],
            config.activeLanguages,
            "heroImage"
          ),
        },
        resetOnLoadOptions
      );
    },
    [reset, config.activeLanguages]
  );

  const { requestPreview, previewDialog } = usePreviewWithSave({
    isDirty,
    pathPrefix: "/page",
    slug: data?.page?.slug,
  });

  const onSubmit = async (
    newData: FieldValues,
    onSaved?: (slug: Record<string, string> | null | undefined) => void
  ) => {
    setHasFormError(false);
    setIsNavigatingAway(false);

    const heroImage =
      newData.heroImage &&
      !Number.isNaN(Number(newData.heroImage)) &&
      newData.heroImage > 0
        ? {
            heroImage: {
              connect: {
                id: newData.heroImage,
              },
              update: {
                cropPosition: newData.heroImage_cropPosition
                  ? parseInt(newData.heroImage_cropPosition, 10)
                  : 0,
                ...multiLangImageMetaRHFormDataToJson(
                  newData,
                  "heroImage",
                  ["alt", "credits"],
                  config.activeLanguages
                ),
              },
            },
          }
        : undefined;

    try {
      if (appUser) {
        const { data: saved, errors } = await firstMutation(
          parseInt(router.query.id, 10),
          {
            status: newData.status,
            ...filteredOutputByWhitelist(
              multiLangRHFormDataToJson(
                newData,
                multiLangFields,
                config.activeLanguages
              ),
              [],
              multiLangFields
            ),
            ...heroImage,
            owner: {
              connect: {
                id: newData.ownerId,
              },
            },
          }
        );

        if (!errors) {
          successToast();
          onSaved?.(saved?.pageUpdate?.slug ?? data?.page?.slug);
          // the API decides the stored status (an owner's save of a published page goes back to review):
          // the form holds it before it takes the saved values as its defaults
          const savedStatus = saved?.pageUpdate?.status ?? newData.status;
          if (savedStatus !== Number(newData.status))
            setValue("status", savedStatus);

          keepSavedValuesAsDefaults(formMethods);

          await warmFrontendCache(
            [
              `${config.frontendUrl}/seite/${newData.slug_de}`,
              `${config.frontendUrl}/en/page/${newData.slug_en}`,
              `${config.frontendUrl}/en/seite/${newData.slug_de}`,
              `${config.frontendUrl}/page/${newData.slug_en}`,
            ],
            { statusBefore: data?.page?.status, statusAfter: savedStatus }
          );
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
      title: t("module.pages.title", "Pages"),
    },
    {
      title: t("module.pages.page.title.updatepage", "Update page"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Page", data?.page),
    },
    {
      type: "button",
      onClick: () =>
        requestPreview((onSaved) =>
          handleSubmit((newData) => onSubmit(newData, onSaved))()
        ),
      isLoading: false,
      label: t("module.button.preview", "Preview"),
      userCan: "pageReadOwn",
      isDisabled:
        !!error ||
        activeUploadCounter > 0 ||
        [PublishStatus.TRASHED, PublishStatus.DELETED].includes(
          parseInt(watch("status") ?? "0", 10)
        ),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.update", "Update"),
      ...updateButtonAccessRules("Page", data?.page, true),
      isDisabled: !!error || activeUploadCounter > 0,
    },
  ];

  return (
    <>
      {previewDialog}
      <FormNavigationBlock
        shouldBlock={
          (isDirty && !isSubmitting && !isNavigatingAway) ||
          activeUploadCounter > 0
        }
      />
      <FormProvider {...formMethods}>
        <FormScrollInvalidIntoView />
        <form
          noValidate
          onSubmit={handleSubmit((newData) => onSubmit(newData))}
        >
          <fieldset disabled={disableForm}>
            <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
            <ModulePage isLoading={loading} isError={!!error}>
              {hasFormError && (
                <>
                  <TextErrorMessage error="general.writeerror.desc" />
                  <Separator />
                </>
              )}
              <PageForm
                action="update"
                data={data}
                setActiveUploadCounter={setActiveUploadCounter}
                validationSchema={ModulePageUpdateSchema}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
