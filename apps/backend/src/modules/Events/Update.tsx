import { useState, useEffect, useRef } from "react";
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

import { ModuleEventUpdateSchema } from "./forms";
import {
  isValidDate,
  startOfDay,
  withEndOnItsDay,
  withEndsOnTheirDays,
} from "./forms/eventDateRows";
import { useEventUpdateMutation } from "./hooks";
import {
  useAuthentication,
  useConfig,
  useSuccessfullySavedToast,
  useRouter,
  warmFrontendCache,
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

import {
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
  multiLangImageMetaRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
  mapGroupOptionsToData,
  mapDataToGroupOptions,
  mapDataToPrimaryTerms,
  mapPrimaryTermsToData,
  getMultilangValue,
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
  const router = useRouter();
  const config = useConfig();
  const [appUser, { openPreview }] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();

  const [isNavigatingAway, setIsNavigatingAway] = useState(false);
  const [activeUploadCounter, setActiveUploadCounter] = useState<number>(0);
  const [extendedValidationSchema, setExtendedValidationSchema] =
    useState<AnyObjectSchema>(ModuleEventUpdateSchema);

  const { data, loading, error } = useQuery<EventQueryResult>(
    eventAndContentAuthorsQueryGQL,
    {
      variables: {
        id: parseInt(router.query.id, 10),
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
    formState: { isSubmitting, isDirty },
  } = formMethods;

  // what the form was last filled from: an answer that only changes the cached event (the save answers
  // without the dates) must not replace what the form holds
  const filledFrom = useRef<{ id: number; inputs: unknown[] } | null>(null);

  useEffect(() => {
    // the place term checkboxes need the place taxonomies, so the form is filled once they are known
    if (!data?.event || placeLoading) return;

    const inputs = [reset, config.activeLanguages, placeTaxonomies];
    const last = filledFrom.current;
    if (
      last &&
      last.id === data.event.id &&
      last.inputs.every((input, i) => input === inputs[i])
    )
      return;
    filledFrom.current = { id: data.event.id, inputs };

    const event = data.event;
    const moduleTerms: Record<string, boolean> = {};

    if (data.moduleTaxonomies) {
      const requiredModules: ObjectShape = {};
      for (const m of data.moduleTaxonomies) {
        if (!m?.isRequired || !Array.isArray(m.terms) || m.terms.length === 0)
          continue;

        const keys = m.terms.map((t) => `tax_${m.id}_${t.id}`);

        Object.assign(
          requiredModules,
          requiredChoiceShape(`tax_${m.id}`, keys)
        );
      }

      if (Object.keys(requiredModules).length > 0) {
        setExtendedValidationSchema(
          ModuleEventUpdateSchema.concat(
            object().shape({
              // t("validation.array.minOneItem", "Please select at least one item")
              ...requiredModules,
            })
          )
        );
      }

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
  }, [reset, data, config.activeLanguages, placeTaxonomies, placeLoading]);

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

        const { data: saved, errors } = await firstMutation(
          parseInt(router.query.id, 10),
          {
            owner: {
              connect: {
                id: newData.ownerId,
              },
            },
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
            status: newData.status,
            socialMedia: pick(newData, ["facebook", "instagram", "website"]),
            terms: {
              set: terms,
            },
            ...primaryTerms,
            ...heroImage,
            ...filteredOutputByWhitelist(
              multiLangRHFormDataToJson(
                newData,
                multiLangFields,
                config.activeLanguages ?? ["en"]
              ),
              [],
              multiLangFields
            ),
          }
        );

        if (!errors) {
          successToast();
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
      title: t("module.events.event.title.updatepage", "Update event"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
      ...backButtonAccessRules("Event", data?.event),
    },
    {
      type: "button",
      onClick: () =>
        void openPreview(`/event/${getMultilangValue(data?.event?.slug)}`),
      isLoading: false,
      label: t("module.button.preview", "Preview"),
      userCan: "pageReadOwn",
      isDisabled:
        !!error ||
        [PublishStatus.TRASHED, PublishStatus.DELETED].includes(
          parseInt(watch("status") ?? "0", 10)
        ),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.update", "Update"),
      ...updateButtonAccessRules("Event", data?.event, true),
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
            <ModulePage isLoading={loading || placeLoading} isError={!!error}>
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
    </>
  );
};
