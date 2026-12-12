import { useState } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import {
  backButtonAccessRules,
  updateButtonAccessRules,
} from "~/config/moduleaccessrules";
import { object, type AnyObjectSchema, type ObjectShape } from "yup";
import { requiredChoiceShape } from "~/validation/rules";
import pick from "lodash/pick";
import { useTranslation } from "react-i18next";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  TextErrorMessage,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import {
  isValidDate,
  startOfDay,
  withEndOnItsDay,
  withEndsOnTheirDays,
} from "./forms/eventDateRows";
import { ModuleEventUpdateSchema, ModuleEventShareSchema } from "./forms";
import { useEventUpdateMutation } from "./hooks";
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
  EVENT_FORM_LANGUAGES,
  ModuleForm,
  type EventQueryResult,
  eventPlaceFromFormValues,
  eventPlaceToFormValues,
} from "./forms";
import { usePlaceTaxonomies } from "./hooks/usePlaceTaxonomies";
import {
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangSlugUniqueError,
  fieldImagesRFHFormDataToData,
  fieldImagesParseIncomingImages,
  multiLangImageMetaRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
  mapGroupOptionsToData,
  mapDataToGroupOptions,
  mapDataToPrimaryTerms,
  mapPrimaryTermsToData,
} from "~/utils";

const eventAndContentAuthorsQueryGQL = gql`
  query event($id: Int!) {
    event(id: $id) {
      id
      title
      slug
      description
      metaDesc
      status
      address
      fullAddress
      directions
      hasOwnPlace
      lat
      lng
      placeTerms {
        id
      }
      organiser
      isFree
      ticketFee
      isImported
      meta
      socialMedia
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
      dates {
        id
        date
        begin
        end
      }
      locations {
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

// the form of an edit link holder: no list of users and no owner
const eventShareQueryGQL = gql`
  query event($id: Int!) {
    event(id: $id) {
      id
      title
      slug
      description
      metaDesc
      status
      address
      fullAddress
      directions
      hasOwnPlace
      lat
      lng
      placeTerms {
        id
      }
      organiser
      isFree
      ticketFee
      isImported
      meta
      socialMedia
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
      dates {
        id
        date
        begin
        end
      }
      locations {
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

type IncomingDate = { id?: number; date: string; begin: string; end: string };

const parseIncomingDates = (dates: IncomingDate[] | null | undefined) => {
  if (!dates) return [];

  if (Array.isArray(dates))
    return dates.reduce<Record<string, unknown>[]>((acc, date) => {
      try {
        // the form shows the end on the day its End time belongs to, whatever day was stored
        acc.push(
          withEndOnItsDay({
            id: date.id,
            date: startOfDay(new Date(date.date)),
            begin: new Date(date.begin),
            end: new Date(date.end),
          })
        );
      } catch {
        // do nothing
      }
      return acc;
    }, []);

  return [];
};

type FormDateRow = { id?: number; begin?: unknown; end?: unknown };

/**
 * The rows of the form with the ids of the dates the save answered: a row that was added gets the id of the
 * stored date with the same begin and end, so the next save updates it instead of adding it again.
 */
const withSavedIds = <T extends FormDateRow>(
  rows: T[],
  saved: IncomingDate[] | null | undefined
): T[] => {
  const free = parseIncomingDates(saved) as FormDateRow[];
  const known = new Set(rows.map((row) => row.id));
  const open = free.filter((d) => !known.has(d.id));
  const same = (a: unknown, b: unknown) =>
    isValidDate(a) && isValidDate(b) && a.getTime() === b.getTime();
  return rows.map((row) => {
    if (row.id !== undefined && row.id !== null) return row;
    const at = open.findIndex(
      // the row was sent with its end on its day, so it is compared that way
      (d) => same(d.begin, row.begin) && same(d.end, withEndOnItsDay(row).end)
    );
    if (at < 0) return row;
    const [match] = open.splice(at, 1);
    return { ...row, id: match.id };
  });
};

export const EventsUpdate = () => {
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
  const baseSchema = share ? ModuleEventShareSchema : ModuleEventUpdateSchema;
  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(baseSchema);
  const recordId = share?.recordId ?? parseInt(router.query.id, 10);

  const { data, loading, error } = useQuery<EventQueryResult>(
    share ? eventShareQueryGQL : eventAndContentAuthorsQueryGQL,
    {
      variables: {
        id: recordId,
      },
    }
  );

  const {
    taxonomies: placeTaxonomies,
    fixedTerm: fixedPlaceTerm,
    loading: placeLoading,
    failed: placeFailed,
  } = usePlaceTaxonomies();

  const [firstMutation, firstMutationResults] = useEventUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(extendedValidationSchema),
    defaultValues: {
      dates: [],
      locationId: undefined,
    },
  });

  const {
    handleSubmit,
    reset,
    setError,
    setValue,
    getValues,
    watch,
    formState: { isSubmitting, isDirty, defaultValues },
  } = formMethods;

  // the place term checkboxes need the place taxonomies, so the form is filled once they are known;
  // a save answer that only changes the cached event must not replace what the form holds
  useFillFormOnce(
    data?.event?.id,
    !!data?.event && !placeLoading,
    () => {
      if (!data?.event) return;

      const event = data.event;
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
            mapDataToGroupOptions(event.terms, m.terms, `tax_${m.id}`)
          );
        }
      }

      reset(
        {
          ...multiLangJsonToRHFormData(
            filteredOutputByWhitelist(
              data.event,
              ["ownerId", "status"],
              multiLangFields
            ),
            multiLangFields,
            config.activeLanguages ?? ["en"]
          ),
          ...moduleTerms,
          ...mapDataToPrimaryTerms(
            data.event.primaryTerms,
            data.moduleTaxonomies
          ),
          address: data?.event.address ?? "",
          organiser: data?.event.organiser ?? "",
          isFree: !!data?.event?.isFree,
          ticketFee: data?.event?.ticketFee ?? "",
          isImported: !!data.event.isImported,
          date: new Date("12/20/2021"),
          dates: parseIncomingDates(data?.event?.dates),
          locationId: data?.event?.locations?.length
            ? data.event.locations[0].id
            : 0,
          heroImage: data.event.heroImage?.id,
          images: fieldImagesParseIncomingImages(
            data.event.images,
            EVENT_FORM_LANGUAGES
          ),
          heroImage_cropPosition: data.event.heroImage?.cropPosition,
          ...multiLangTranslationsJsonRHFormData(
            data?.event?.heroImage,
            ["alt", "credits"],
            config.activeLanguages ?? ["en"],
            "heroImage"
          ),
          website: data?.event?.socialMedia?.website,
          facebook: data?.event?.socialMedia?.facebook,
          instagram: data?.event?.socialMedia?.instagram,
          ...eventPlaceToFormValues(data.event, placeTaxonomies),
        },
        resetOnLoadOptions
      );
    },
    [reset, config.activeLanguages, placeTaxonomies]
  );

  const { requestPreview, previewDialog } = usePreviewWithSave({
    isDirty,
    pathPrefix: "/event",
    slug: data?.event?.slug,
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
              fieldImagesRFHFormDataToData(newData, EVENT_FORM_LANGUAGES),
              fieldImagesRFHFormDataToData(
                { images: initialValues?.images },
                EVENT_FORM_LANGUAGES
              )
            )
          : fieldImagesRFHFormDataToData(newData, EVENT_FORM_LANGUAGES);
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

        // a primary term is always one of the event's terms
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
          ...(newData.locationId
            ? {
                locations: {
                  set: {
                    id: newData.locationId,
                  },
                },
              }
            : {
                locations: {
                  set: [],
                },
              }),
          address: newData?.address ?? "",
          ...eventPlaceFromFormValues(newData, "update"),
          organiser: newData?.organiser ?? "",
          isFree: !!newData.isFree,
          ticketFee: newData?.ticketFee ?? "",
          isImported: !!newData.isImported,
          dates: withEndsOnTheirDays(newData.dates),
          status: share ? PublishStatus.FORREVIEW : newData.status,
          socialMedia: pick(newData, ["facebook", "instagram", "website"]),
          terms: {
            set: terms,
          },
          ...primaryTerms,
          ...heroImage,
          ...galleryData,
          ...filteredOutputByWhitelist(
            multiLangRHFormDataToJson(
              newData,
              multiLangFields,
              config.activeLanguages ?? ["en"]
            ),
            [],
            multiLangFields
          ),
        });

        if (!errors) {
          successToast();
          onSaved?.(saved?.eventUpdate?.slug ?? data?.event?.slug);
          if (share) setSavedForReview(true);
          // the API decides the stored status (an owner's save of a published event goes back to review):
          // the form holds it before it takes the saved values as its defaults
          const savedStatus = saved?.eventUpdate?.status ?? newData.status;
          if (savedStatus !== Number(newData.status))
            setValue("status", savedStatus);

          const rows = getValues("dates");
          if (Array.isArray(rows))
            setValue("dates", withSavedIds(rows, saved?.eventUpdate?.dates));

          keepSavedValuesAsDefaults(formMethods);

          await warmFrontendCache(
            [
              `${config.frontendUrl}/veranstaltung/${newData.slug_de}`,
              `${config.frontendUrl}/en/event/${newData.slug_en}`,
              `${config.frontendUrl}/en/veranstaltung/${newData.slug_de}`,
              `${config.frontendUrl}/event/${newData.slug_en}`,
              `${config.frontendUrl}/veranstaltungen`,
              `${config.frontendUrl}/events`,
              `${config.frontendUrl}`,
              `${config.frontendUrl}/en`,
            ],
            { statusBefore: data?.event?.status, statusAfter: savedStatus }
          );
        } else {
          const slugError = multiLangSlugUniqueError(errors, setError, ["de"]);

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
            title: t("module.events.title", "Events"),
          },
        ]),
    {
      title: t("module.events.event.title.updatepage", "Update event"),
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
            ...backButtonAccessRules("Event", data?.event),
          },
          {
            type: "button" as const,
            onClick: () => setIsShareDialogOpen(true),
            isLoading: false,
            label: t("share.button.share", "Share"),
            userCan: "eventUpdate" as const,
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
      ...(share
        ? { userCan: "eventUpdateOwn" as const }
        : updateButtonAccessRules("Event", data?.event, true)),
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
            <ModulePage isLoading={loading || placeLoading} isError={!!error}>
              {savedForReview && <ShareReviewNotice />}
              {imageRefused && <ShareImageRefusedNotice />}
              {!share && data?.event?.lastSavedByShareLink && (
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
                placeTaxonomies={placeTaxonomies}
                fixedPlaceTerm={fixedPlaceTerm}
                placeTaxonomiesFailed={placeFailed}
              />
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
      {!share && (
        <ShareLinksDialog
          subject="Event"
          id={recordId}
          isOpen={isShareDialogOpen}
          onClose={() => setIsShareDialogOpen(false)}
        />
      )}
    </>
  );
};
