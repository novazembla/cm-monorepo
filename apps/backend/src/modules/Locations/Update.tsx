import { useState } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import { object, type AnyObjectSchema, type ObjectShape } from "yup";
import { requiredChoiceShape } from "~/validation/rules";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import pick from "lodash/pick";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { ModuleLocationUpdateSchema } from "./forms";
import { useLocationUpdateMutation } from "./hooks";
import {
  useAuthentication,
  usePreviewWithSave,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  warmFrontendCache,
  useFillFormOnce,
} from "~/hooks";
import { BsEye } from "react-icons/bs";
import {
  Heading,
  Table,
  Box,
  IconButton,
  Flex,
  HStack,
  chakra,
  Separator,
} from "@chakra-ui/react";
import { filteredOutputByWhitelist, PublishStatus } from "@culturemap/core";

import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { moduleRootPath, multiLangFields } from "./moduleConfig";

import {
  ModuleForm,
  ModuleLocationShareSchema,
  type LocationQueryResult,
} from "./forms";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  fieldImagesRFHFormDataToData,
  multiLangImageMetaRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
  mapGroupOptionsToData,
  mapDataToPrimaryTerms,
  mapPrimaryTermsToData,
  mapDataToGroupOptions,
  fieldImagesParseIncomingImages,
} from "~/utils";

import { MultiLangValue } from "~/components/ui";
import { useShareMode } from "~/share/ShareModeContext";
import { ShareLinksDialog } from "~/share/ShareLinksDialog";
import {
  ShareImageRefusedNotice,
  ShareReviewNotice,
  ShareSavedNotice,
} from "~/share/ShareNotices";
import {
  changedImagesOnly,
  imageChanged,
  isForbiddenAnswer,
} from "~/share/shareImageChanges";

const locationAndContentAuthorsQueryGQL = gql`
  query location($id: Int!) {
    location(id: $id) {
      id
      title
      slug
      description
      metaDesc
      address
      contactInfo
      accessibilityInformation
      socialMedia
      geoCodingInfo
      meta
      offers
      lat
      lng
      eventLocationId
      agency
      status
      ownerId
      lastSavedByShareLink
      createdAt
      updatedAt
      terms {
        id
        name
        slug
      }
      primaryTerms {
        id
        name
        slug
      }
      events {
        id
        title
      }
      images {
        id
        meta
        status
        alt
        credits
      }
      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
    }
    adminUsers(roles: ["administrator", "editor", "contributor"]) {
      id
      firstName
      lastName
    }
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

// the form of an edit link holder: no list of users and no owner
const locationShareQueryGQL = gql`
  query location($id: Int!) {
    location(id: $id) {
      id
      title
      slug
      description
      metaDesc
      address
      contactInfo
      accessibilityInformation
      socialMedia
      geoCodingInfo
      meta
      offers
      lat
      lng
      eventLocationId
      agency
      status
      createdAt
      updatedAt
      terms {
        id
        name
        slug
      }
      primaryTerms {
        id
        name
        slug
      }
      images {
        id
        meta
        status
        alt
        credits
      }
      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
    }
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

export const LocationsUpdate = () => {
  const share = useShareMode();
  const router = useRouter();
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);
  const [activeUploadCounter, setActiveUploadCounter] = useState<number>(0);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [savedForReview, setSavedForReview] = useState(false);
  const [imageRefused, setImageRefused] = useState(false);
  // the holder of an edit link has no owner to choose
  const baseSchema = share
    ? ModuleLocationShareSchema
    : ModuleLocationUpdateSchema;
  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(baseSchema);
  const recordId = share?.recordId ?? parseInt(router.query.id, 10);

  const { data, loading, error } = useQuery<LocationQueryResult>(
    share ? locationShareQueryGQL : locationAndContentAuthorsQueryGQL,
    {
      variables: {
        id: recordId,
      },
    }
  );

  const [firstMutation, firstMutationResults] = useLocationUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(extendedValidationSchema),
  });

  const {
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { isSubmitting, isDirty, defaultValues },
  } = formMethods;

  useFillFormOnce(
    data?.location?.id,
    !!data?.location,
    () => {
      if (!data?.location) return;

      const location = data.location;
      const moduleTerms: Record<string, boolean> = {};

      const requiredModules: ObjectShape = {};
      for (const m of data.moduleTaxonomies ?? []) {
        if (!m?.isRequired || !Array.isArray(m.terms) || m.terms.length === 0)
          continue;

        const keys = m.terms.map((t) => `tax_${m.id}_${t.id}`);

        Object.assign(
          requiredModules,
          requiredChoiceShape(`tax_${m.id}`, keys)
        );
      }

      // always set, so that a screen kept mounted for another record drops a rule
      // that no longer holds
      setExtendedValidationSchema(
        Object.keys(requiredModules).length > 0
          ? baseSchema.concat(
              object().shape({
                // t("validation.array.minOneItem", "Please select at least one item")
                ...requiredModules,
              })
            )
          : baseSchema
      );

      if (data.moduleTaxonomies) {
        for (const m of data.moduleTaxonomies) {
          if (!Array.isArray(m.terms) || m.terms.length === 0) continue;

          Object.assign(
            moduleTerms,
            mapDataToGroupOptions(location.terms, m.terms, `tax_${m.id}`)
          );
        }
      }

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(
              data.location,
              ["ownerId", "lat", "lng", "status"],
              multiLangFields
            ),
            multiLangFields,
            config.activeLanguages
          ),
          ...moduleTerms,
          ...mapDataToPrimaryTerms(
            data.location.primaryTerms,
            data.moduleTaxonomies
          ),
          heroImage: data.location.heroImage?.id,
          heroImage_cropPosition: data.location.heroImage?.cropPosition,
          images: fieldImagesParseIncomingImages(data.location.images),
          lat: data.location?.lat,
          lng: data.location?.lng,
          geoCodingInfo: data?.location?.geoCodingInfo,
          eventLocationId: data.location?.eventLocationId
            ? parseInt(String(data.location?.eventLocationId), 10)
            : undefined,
          agency: data.location?.agency,
          ...pick(data?.location?.address, [
            "co",
            "street1",
            "street2",
            "houseNumber",
            "city",
            "postCode",
          ]),
          ...pick(data?.location?.contactInfo, [
            "email1",
            "email2",
            "phone1",
            "phone2",
          ]),
          ...pick(data?.location?.socialMedia, [
            "facebook",
            "bluesky",
            "instagram",
            "youtube",
            "website",
          ]),
          ...multiLangTranslationsJsonRHFormData(
            data?.location?.heroImage,
            ["alt", "credits"],
            config.activeLanguages,
            "heroImage"
          ),
        },
        resetOnLoadOptions
      );
    },
    [reset, config.activeLanguages, baseSchema]
  );

  const { requestPreview, previewDialog } = usePreviewWithSave({
    isDirty,
    pathPrefix: "/location",
    slug: data?.location?.slug,
  });

  const onSubmit = async (
    newData: FieldValues,
    onSaved?: (slug: Record<string, string> | null | undefined) => void
  ) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    setSavedForReview(false);
    setImageRefused(false);
    let sentImageUpdates = false;

    try {
      if (appUser) {
        // a token that is about to end is renewed before it is sent
        await share?.ensureFresh();

        const heroUpdateOf = (values: FieldValues) => ({
          cropPosition: values.heroImage_cropPosition
            ? parseInt(values.heroImage_cropPosition, 10)
            : 0,
          ...multiLangImageMetaRHFormDataToJson(
            values,
            "heroImage",
            ["alt", "credits"],
            config.activeLanguages
          ),
        });
        // the holder of an edit link sends the hero image's texts and crop only when they changed
        const initialValues = defaultValues as FieldValues | undefined;
        const sendHeroUpdate =
          !share ||
          !initialValues ||
          String(newData.heroImage) !== String(initialValues.heroImage) ||
          imageChanged(heroUpdateOf(newData), heroUpdateOf(initialValues));
        const heroImage =
          newData.heroImage &&
          !Number.isNaN(Number(newData.heroImage)) &&
          newData.heroImage > 0
            ? {
                heroImage: {
                  connect: {
                    id: newData.heroImage,
                  },
                  ...(sendHeroUpdate ? { update: heroUpdateOf(newData) } : {}),
                },
              }
            : undefined;

        const galleryData = share
          ? changedImagesOnly(
              fieldImagesRFHFormDataToData(newData),
              fieldImagesRFHFormDataToData({
                images: initialValues?.images,
              })
            )
          : fieldImagesRFHFormDataToData(newData);
        // a refused save of the holder of an edit link is about images only when it edited one
        sentImageUpdates =
          (!!heroImage && sendHeroUpdate) ||
          ((galleryData as { images?: { update: unknown[] } }).images?.update
            .length ?? 0) > 0;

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
          "set",
          newData,
          data?.moduleTaxonomies
        );

        if (primaryTerms?.primaryTerms?.set) {
          for (const term of primaryTerms.primaryTerms.set) {
            if (!terms.find((t) => t.id === term.id))
              terms.push({ id: term.id });
          }
        }

        const { data: saved, errors } = await firstMutation(recordId, {
          // the holder of an edit link neither sees nor sends the owner; every save waits for review
          ...(share
            ? {}
            : {
                owner: {
                  connect: {
                    id: newData.ownerId,
                  },
                },
              }),
          status: share ? PublishStatus.FORREVIEW : newData.status,
          lat: newData.lat,
          lng: newData.lng,
          eventLocationId: newData.eventLocationId
            ? parseInt(newData.eventLocationId, 10)
            : undefined,
          // an empty agency is stored as NULL
          agency: newData.agency || null,
          geoCodingInfo: newData.geoCodingInfo,
          terms: {
            set: terms,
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
          // the column is replaced as a whole: keys without a field any
          // more (a stored twitter link) are sent back as stored
          socialMedia: {
            ...data?.location?.socialMedia,
            ...pick(newData, [
              "facebook",
              "bluesky",
              "instagram",
              "youtube",
              "website",
            ]),
          },
          ...heroImage,
          ...galleryData,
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

        if (!errors) {
          successToast();
          onSaved?.(saved?.locationUpdate?.slug ?? data?.location?.slug);
          if (share) setSavedForReview(true);

          // the API decides the stored status (an owner's save of a published location goes back to review):
          // the form holds it before it takes the saved values as its defaults
          const savedStatus = saved?.locationUpdate?.status ?? newData.status;
          if (savedStatus !== Number(newData.status))
            setValue("status", savedStatus);

          await warmFrontendCache(
            [
              `${config.frontendUrl}/ort/${newData.slug_de}`,
              `${config.frontendUrl}/en/location/${newData.slug_en}`,
              `${config.frontendUrl}/location/${newData.slug_en}`,
              `${config.frontendUrl}/en/ort/${newData.slug_de}`,
              `${config.frontendUrl}/karte`,
              `${config.frontendUrl}/map`,
              `${config.frontendUrl}`,
              `${config.frontendUrl}/en`,
            ],
            { statusBefore: data?.location?.status, statusAfter: savedStatus }
          );
          keepSavedValuesAsDefaults(formMethods);
        } else {
          const slugError = multiLangSlugUniqueError(errors, setError);

          if (!slugError) {
            if (share && sentImageUpdates && isForbiddenAnswer(errors))
              setImageRefused(true);
            else setHasFormError(true);
          }
        }
      } else {
        setHasFormError(true);
      }
    } catch (err) {
      setHasFormError(true);
    }
  };

  // the holder of an edit link has no list to go back to
  const breadcrumb = [
    ...(share
      ? []
      : [
          {
            path: moduleRootPath,
            title: t("module.locations.title", "Locations"),
          },
        ]),
    {
      title: t("module.locations.location.title.updatepage", "Update location"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    ...(share
      ? []
      : [
          {
            type: "back" as const,
            to: moduleRootPath,
            label: t("module.button.cancel", "Cancel"),
            userCan: "locationReadOwn" as const,
          },
          {
            type: "button" as const,
            onClick: () => setIsShareDialogOpen(true),
            isLoading: false,
            label: t("share.button.share", "Share"),
            userCan: "locationUpdate" as const,
            isDisabled: !!error,
          },
        ]),
    {
      type: "button",
      onClick: () =>
        requestPreview((onSaved) =>
          handleSubmit((newData) => onSubmit(newData, onSaved))()
        ),
      isLoading: false,
      label: t("module.button.preview", "Preview"),
      userCan: share ? "canPreview" : "pageReadOwn",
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
      userCan: "locationUpdateOwn",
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
        <FormScrollInvalidIntoView hasFormError={hasFormError} />
        <form
          noValidate
          onSubmit={handleSubmit((newData) => onSubmit(newData))}
        >
          <fieldset disabled={disableForm}>
            <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
            <ModulePage isLoading={loading} isError={!!error}>
              {savedForReview && <ShareReviewNotice />}
              {imageRefused && <ShareImageRefusedNotice />}
              {!share && data?.location?.lastSavedByShareLink && (
                <ShareSavedNotice />
              )}
              {hasFormError && (
                <>
                  <TextErrorMessage error="general.writeerror.desc" />
                  <Separator />
                </>
              )}
              <ModuleForm
                action="update"
                data={data}
                setActiveUploadCounter={setActiveUploadCounter}
                validationSchema={extendedValidationSchema}
                clearAlternatives={() => {
                  setValue("geoCodingInfo", "{}", {
                    shouldDirty: true,
                  });
                }}
              />

              {!share && data && Array.isArray(data?.location?.events) && (
                <Box mt="6">
                  <Separator mt="10" />
                  <Heading as="h2" mb="3">
                    {t(
                      "module.locations.associatedevents.title",
                      "Associated events"
                    )}
                  </Heading>
                  <Table.Root position="relative" mb="400px" w="100%">
                    <Table.Header>
                      <tr>
                        <Table.ColumnHeader
                          pl="0"
                          borderColor="gray.300"
                          fontSize="md"
                          color="gray.800"
                        >
                          {t("module.locations.events.title", "Title")}
                        </Table.ColumnHeader>
                        <Table.ColumnHeader
                          textAlign="center"
                          px="0"
                          borderColor="gray.300"
                          fontSize="md"
                          color="gray.800"
                          _last={{
                            position: "sticky",
                            right: 0,
                            p: 0,
                            "& > div": {
                              p: 4,
                              h: "100%",
                              bg: "rgba(255,255,255,0.9)",
                            },
                          }}
                        >
                          {t(
                            "module.locations.fields.label.actions",
                            "Actions"
                          )}
                        </Table.ColumnHeader>
                      </tr>
                    </Table.Header>
                    <tbody>
                      {data.location.events.length === 0 && (
                        <tr key={`event-no-event`}>
                          <chakra.td
                            py="1px"
                            pr="1px"
                            pl="0"
                            borderColor="gray.300"
                            colSpan={2}
                          >
                            {t(
                              "module.locations.noasscoiatedevents",
                              "No associated events"
                            )}
                          </chakra.td>
                        </tr>
                      )}
                      {data.location.events.length > 0 &&
                        data.location.events.map((event) => (
                          <tr key={`event-${event.id}`}>
                            <Table.Cell pl="0" borderColor="gray.300">
                              <MultiLangValue json={event.title} />
                            </Table.Cell>

                            <Table.Cell
                              px="0"
                              borderColor="gray.300"
                              _last={{
                                position: "sticky",
                                right: 0,
                                p: 0,
                                "& > div": {
                                  p: 4,
                                  h: "100%",
                                  bg: "rgba(255,255,255,0.9)",
                                },
                              }}
                            >
                              <Flex justifyContent="center">
                                <HStack mx="auto">
                                  <IconButton
                                    variant="outline"
                                    fontSize="lg"
                                    aria-label={t(
                                      "module.locations.fields.label.viewevent",
                                      "View event"
                                    )}
                                    title={t(
                                      "module.locations.fields.label.viewevent",
                                      "View event"
                                    )}
                                    disabled={!appUser?.can("eventUpdate")}
                                    asChild
                                  >
                                    <RouterLink
                                      to={`/events/update/${event.id}`}
                                    >
                                      <BsEye />
                                    </RouterLink>
                                  </IconButton>
                                </HStack>
                              </Flex>
                            </Table.Cell>
                          </tr>
                        ))}
                    </tbody>
                  </Table.Root>
                </Box>
              )}
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
      {!share && (
        <ShareLinksDialog
          subject="Location"
          id={recordId}
          isOpen={isShareDialogOpen}
          onClose={() => setIsShareDialogOpen(false)}
        />
      )}
    </>
  );
};
