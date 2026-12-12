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

import { ModuleTourStopUpdateSchema } from "./forms";

import { useTourStopUpdateMutation } from "./hooks";
import {
  useAuthentication,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  useFillFormOnce,
} from "~/hooks";

import { Separator, Spinner } from "@chakra-ui/react";
import {
  filteredOutputByWhitelist,
  tourStopReadQueryGQL,
} from "@culturemap/core";

import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { MultiLangValue } from "~/components/ui";

import { moduleRootPath, multiLangFieldsTourStop } from "./moduleConfig";

import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  fieldImagesRFHFormDataToData,
  fieldImagesParseIncomingImages,
  multiLangImageMetaRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
} from "~/utils";

import { TourStopForm, type TourStopQueryResult } from "./forms";

export const UpdateTourStop = () => {
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);
  const [activeUploadCounter, setActiveUploadCounter] = useState<number>(0);

  const { data, loading, error } = useQuery<TourStopQueryResult>(
    tourStopReadQueryGQL,
    {
      variables: {
        id: parseInt(router.query.tourStopId, 10),
      },
    }
  );

  const [firstMutation, firstMutationResults] = useTourStopUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(ModuleTourStopUpdateSchema),
  });

  const {
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting, isDirty },
  } = formMethods;

  useFillFormOnce(
    data?.tourStopRead?.id,
    !!data?.tourStopRead,
    () => {
      if (!data?.tourStopRead) return;

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(
              data.tourStopRead,
              [],
              multiLangFieldsTourStop
            ),
            multiLangFieldsTourStop,
            config.activeLanguages
          ),
          locationId: data.tourStopRead?.location?.id,
          tourId: data.tourStopRead?.tourId,
          images: fieldImagesParseIncomingImages(data.tourStopRead.images),
          heroImage: data?.tourStopRead?.heroImage?.id,
          heroImage_cropPosition: data.tourStopRead.heroImage?.cropPosition,
          ...multiLangTranslationsJsonRHFormData(
            data?.tourStopRead?.heroImage,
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

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    try {
      if (appUser) {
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

        const { errors } = await firstMutation(
          parseInt(router.query.tourStopId, 10),
          {
            ...filteredOutputByWhitelist(
              multiLangRHFormDataToJson(
                newData,
                multiLangFieldsTourStop,
                config.activeLanguages
              ),
              [],
              multiLangFieldsTourStop
            ),
            ...heroImage,
            ...fieldImagesRFHFormDataToData(newData),
            locationId: newData.locationId,
          }
        );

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
      title: t("module.tours.title", "Tours"),
    },
    {
      path: `${moduleRootPath}/update/${parseInt(router.query.tourId, 10)}`,
      title: data?.tourStopRead?.tour ? (
        <MultiLangValue json={data?.tourStopRead?.tour.title} />
      ) : (
        <Spinner size="xs" color="gray.600" />
      ),
    },
    {
      title: t("module.tours.page.title.updateTourStop", "Update tour stop"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: `${moduleRootPath}/update/${parseInt(router.query.tourId, 10)}`,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Tour"),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.update", "Update"),
      ...updateButtonAccessRules("Tour"),
      isDisabled: !!error || activeUploadCounter > 0,
    },
  ];

  return (
    <>
      <FormNavigationBlock
        shouldBlock={
          (isDirty && !isSubmitting && !isNavigatingAway) ||
          activeUploadCounter > 0
        }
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
              <TourStopForm
                action="update"
                data={data}
                setActiveUploadCounter={setActiveUploadCounter}
                validationSchema={ModuleTourStopUpdateSchema}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
