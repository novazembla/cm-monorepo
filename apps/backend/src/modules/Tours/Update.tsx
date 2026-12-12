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
import { tourStopDeleteMutationGQL } from "@culturemap/core";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModuleTourSchemaUpdate, TourStopListing } from "./forms";
import {
  useTourUpdateMutation,
  useTourReorderTourStopsMutation,
} from "./hooks";
import {
  useAuthentication,
  usePreviewWithSave,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  warmFrontendCache,
  useDeleteByIdButton,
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

import { moduleRootPath, multiLangFieldsTour } from "./moduleConfig";

import {
  TourForm,
  TourPathEditor,
  type TourQueryResult,
  type TourStopRow,
} from "./forms";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  multiLangImageMetaRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
} from "~/utils";

const tourAndContentAuthorsQueryGQL = gql`
  query tour($id: Int!) {
    tour(id: $id) {
      id
      title
      slug
      orderNumber
      distance
      duration
      teaser
      description
      metaDesc
      ownerId
      status
      path
      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
      tourStopCount
      tourStops {
        id
        title
        number

        location {
          title
          lat
          lng
        }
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

export const ToursUpdate = () => {
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);
  const [activeUploadCounter, setActiveUploadCounter] = useState<number>(0);
  const [tourStops, setTourStops] = useState<TourStopRow[]>([]);

  const { data, loading, error } = useQuery<TourQueryResult>(
    tourAndContentAuthorsQueryGQL,
    {
      variables: {
        id: parseInt(router.query.tourId, 10),
      },
    }
  );

  const [firstMutation, firstMutationResults] = useTourUpdateMutation();
  const [reorderMutation] = useTourReorderTourStopsMutation();

  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const [tourStopDeleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      tourStopDeleteMutationGQL,
      (id: number | undefined) => {
        setTourStops(tourStops.filter((ts) => ts.id !== id));
      },
      {
        requireTextualConfirmation: false,
      }
    );

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(ModuleTourSchemaUpdate),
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
    data?.tour?.id,
    !!data?.tour,
    () => {
      if (!data?.tour) return;

      // the list is filled once as well: deleting and reordering a stop change it here, and a save
      // of the tour that emits the cached tour again must not bring the stored list back
      setTourStops(data?.tour?.tourStops ?? []);

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(data?.tour, [], multiLangFieldsTour),
            multiLangFieldsTour,
            config.activeLanguages
          ),
          status: data?.tour?.status,
          orderNumber: data?.tour?.orderNumber,
          ownerId: data?.tour?.ownerId,
          path: data?.tour?.path,
          heroImage: data?.tour?.heroImage?.id,
          heroImage_cropPosition: data.tour.heroImage?.cropPosition,
          ...multiLangTranslationsJsonRHFormData(
            data?.tour?.heroImage,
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
    pathPrefix: "/tour",
    slug: data?.tour?.slug,
  });

  const onSubmit = async (
    newData: FieldValues,
    onSaved?: (slug: Record<string, string> | null | undefined) => void
  ) => {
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
                // images: {
                //   set: [{
                //     id: 17
                //   }],
                //   update: [
                //     {
                //       where: {
                //         id: 17,
                //       },
                //       data: {
                //         alt_de: "17xxx alt_de updated title",
                //         alt_en: "17xxx alt_en updated title",
                //         credits_de: "17xxx credits_de updated title",
                //         credits_en: "17xxx credits_en updated title",
                //         // ...multiLangImageMetaRHFormDataToJson(
                //         //   newData,
                //         //   "heroImage",
                //         //   ["alt", "credits"],
                //         //   config.activeLanguages
                //         // ),
                //       },
                //     },
                //   ],
                // },
              }
            : undefined;

        const { data: saved, errors } = await firstMutation(
          parseInt(router.query.tourId, 10),
          {
            ...filteredOutputByWhitelist(
              multiLangRHFormDataToJson(
                newData,
                multiLangFieldsTour,
                config.activeLanguages
              ),
              [],
              multiLangFieldsTour
            ),
            status: parseInt(newData.status, 10),
            orderNumber: parseInt(newData.orderNumber, 10),
            path: newData.path,
            ...heroImage,
            owner: {
              connect: {
                id: parseInt(newData.ownerId, 10),
              },
            },
          }
        );

        if (!errors) {
          successToast();
          onSaved?.(saved?.tourUpdate?.slug ?? data?.tour?.slug);
          // the API decides the stored status (an owner's save of a published tour goes back to review):
          // the form holds it before it takes the saved values as its defaults
          const savedStatus =
            saved?.tourUpdate?.status ?? parseInt(newData.status, 10);
          if (savedStatus !== Number(newData.status))
            setValue("status", savedStatus);

          keepSavedValuesAsDefaults(formMethods);

          await warmFrontendCache(
            [
              `${config.frontendUrl}/tour/${newData.slug_de}`,
              `${config.frontendUrl}/en/tour/${newData.slug_en}`,
              `${config.frontendUrl}/en/tour/${newData.slug_de}`,
              `${config.frontendUrl}/tour/${newData.slug_en}`,
              `${config.frontendUrl}/touren`,
              `${config.frontendUrl}/tours`,
              `${config.frontendUrl}`,
              `${config.frontendUrl}/en`,
            ],
            { statusBefore: data?.tour?.status, statusAfter: savedStatus }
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
      title: t("module.tours.title", "Tours"),
    },
    {
      title: t("module.tours.page.title.updatetour", "Update tour"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Tour", data?.tour),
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
      ...updateButtonAccessRules("Tour", data?.tour, true),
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
              {(hasFormError || isDeleteError) && (
                <>
                  <TextErrorMessage error="general.writeerror.desc" />
                  <Separator />
                </>
              )}
              <TourForm
                action="update"
                data={data}
                setActiveUploadCounter={setActiveUploadCounter}
                validationSchema={ModuleTourSchemaUpdate}
              />
              <TourStopListing
                tourStops={tourStops}
                onSortUpdate={async (stops) => {
                  // the list has already shown the new order: a failed save shows the error and
                  // renders the stored order again
                  const restoreStoredOrder = () => {
                    setHasFormError(true);
                    setTourStops([...tourStops]);
                  };
                  try {
                    const { errors } = await reorderMutation(
                      parseInt(router.query.tourId, 10),
                      stops.map((stop, index) => ({
                        id: stop.tourStopId,
                        number: index + 1,
                      }))
                    );
                    if (errors) {
                      restoreStoredOrder();
                      return;
                    }
                    const newStopsOrder = stops.map((newStop, index) => {
                      const s = tourStops.find(
                        (ts) => ts.id === newStop.tourStopId
                      );

                      return {
                        ...s,
                        number: index + 1,
                      };
                    });

                    setTourStops(newStopsOrder as TourStopRow[]);
                    setHasFormError(false);
                  } catch (err) {
                    console.log(err);
                    restoreStoredOrder();
                  }
                }}
                onStopDelete={tourStopDeleteButtonOnClick}
              />
              <TourPathEditor
                tourStops={tourStops.map((stop) => ({
                  number: stop.number,
                  lat: stop.location.lat,
                  lng: stop.location.lng,
                }))}
                path={data?.tour?.path ?? {}}
                name="path"
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
      {DeleteAlertDialog}
    </>
  );
};
