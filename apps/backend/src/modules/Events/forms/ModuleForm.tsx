import {
  Box,
  Button,
  Field,
  IconButton,
  Input,
  Heading,
  Table,
  Text,
  HStack,
  VisuallyHidden,
  Flex,
  Alert,
  chakra,
  Separator,
} from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import { useFormContext, useFieldArray, Controller } from "react-hook-form";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { PublishStatus } from "@culturemap/core";
import type { AnyObjectSchema } from "yup";
import { useTranslation } from "react-i18next";
import i18n from "i18next";

import { yupIsFieldRequired } from "~/validation";
import { GALLERY_MAX_IMAGES } from "~/validation/rules";
import type {
  AdminImage,
  AdminTerm,
  MultiLangText,
  TaxonomyQueryResult,
} from "~/types/gql";
import type {
  PlaceTaxonomy,
  PlaceTaxonomyTerm,
} from "~/components/forms/placeTaxonomies";
import { EVENT_FORM_LANGUAGES } from "./ModuleEventValidationSchema";
import { EventPlaceSection } from "./EventPlaceSection";
import {
  FieldMultiLangInput,
  FieldMultiLangTextEditor,
  FieldTextEditor,
  FieldOwnerSelect,
  FieldPublishStatusSelect,
  FieldRow,
  FieldImages,
  FieldSingleImage,
  TwoColFieldRow,
  FieldModuleTaxonomies,
  TimeField,
  FieldSwitch,
  FieldInput,
  FieldErrorMessage,
} from "~/components/forms";

import { HiOutlineTrash } from "react-icons/hi";
import { MdPlusOne } from "react-icons/md";

import { useAbility, abilityAllows } from "~/hooks";
import { useShareMode } from "~/share/ShareModeContext";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import { SingleDatePicker } from "~/components/forms/SingleDatePicker";
import {
  atTime,
  startOfDay,
  cloneDateRowToNextDay,
  endOnItsDay,
  formatDayForNote,
  isValidDate,
  moveByDayDifference,
  newDateRow,
} from "./eventDateRows";

/** What the event update query returns (the create form only reads the taxonomies). */
export type EventQueryResult = TaxonomyQueryResult & {
  event?: {
    id: number;
    title?: MultiLangText;
    slug?: MultiLangText;
    description?: MultiLangText;
    metaDesc?: MultiLangText;
    status: PublishStatus;
    address?: string;
    fullAddress?: Record<string, unknown> | null;
    directions?: string;
    hasOwnPlace?: boolean;
    lat?: number;
    lng?: number;
    placeTerms?: { id: number }[] | null;
    organiser?: string;
    isFree?: boolean;
    ticketFee?: string;
    isImported?: boolean;
    meta?: {
      isSuggestion?: boolean;
      suggestionSubmittersName?: string;
      suggestionSubmittersEmail?: string;
      suggestionSubmittersPhone?: string;
      suggestionComments?: string;
      suggestionTandC?: boolean;
      suggestionIsOwner?: boolean;
      suggestionImageRightsConfirmation?: boolean;
    } | null;
    socialMedia?: Record<string, string | undefined> | null;
    /** not read for the holder of an edit link */
    ownerId?: number;
    lastSavedByShareLink?: boolean | null;
    terms?: AdminTerm[];
    primaryTerms?: AdminTerm[];
    dates?: { id?: number; date: string; begin: string; end: string }[] | null;
    locations?: { id: number; title: MultiLangText }[] | null;
    heroImage?: AdminImage | null;
    images?: AdminImage[] | null;
  } | null;
  adminUsers?: { id: number; firstName: string; lastName: string }[];
};

// the stored values of a date row as the form holds them
type DateRowValues = { date?: unknown; begin?: unknown; end?: unknown };
type DateFieldErrors = { dates?: { end?: { message?: string } }[] };

const parseDateToTime = (t: unknown, fallback: string) => {
  try {
    return isValidDate(t)
      ? t.toLocaleTimeString(i18n.language, {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        })
      : fallback;
  } catch {
    // do noting
  }

  return fallback;
};

export const ModuleForm = ({
  data,
  action,
  validationSchema,
  setActiveUploadCounter,
  placeTaxonomies = [],
  fixedPlaceTerm,
  placeTaxonomiesFailed = false,
}: {
  data?: EventQueryResult;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
  /** the taxonomies mapped for places, with the fixed term of event locations left out of their terms */
  placeTaxonomies?: PlaceTaxonomy[];
  /** the term every event location carries (setting `eventPlaceTermId`), shown as read-only text */
  fixedPlaceTerm?: PlaceTaxonomyTerm;
  /** the taxonomies could not be loaded: the section then says nothing about missing mappings */
  placeTaxonomiesFailed?: boolean;
}) => {
  const ability = useAbility();
  // the holder of an edit link sees the fields of a contributor's own record, without status and owner
  const share = useShareMode();

  const { t, i18n: i18nHook } = useTranslation();

  let updateActions: ReactNode;
  const event = data?.event;

  const {
    formState: { errors, isSubmitted },
    register,
    control,
    getValues,
    setValue,
    trigger,
    watch,
  } = useFormContext();

  const { fields, remove, insert, append } = useFieldArray({
    control,
    name: "dates",
    keyName: "fieldId",
  });

  if (action === "update") {
    if ((data?.adminUsers || share) && event) {
      updateActions = (
        <>
          {!share && data?.adminUsers && (
            <>
              <Separator mt="10" />
              <TwoColFieldRow>
                <FieldRow>
                  <FieldPublishStatusSelect
                    ownerId={event.ownerId ?? 0}
                    module="event"
                    status={event.status}
                  />
                </FieldRow>
                <FieldRow>
                  <FieldOwnerSelect
                    subject="Event"
                    record={event}
                    users={data.adminUsers}
                    isRequired={yupIsFieldRequired("ownerId", validationSchema)}
                  />
                </FieldRow>
              </TwoColFieldRow>
            </>
          )}
          <Separator mt="10" />

          <FieldSingleImage
            id="heroImage"
            name="heroImage"
            label={t("forms.heroImage.label", "Featured image")}
            currentImage={data?.event?.heroImage}
            settings={{}}
            validationSchema={validationSchema}
            setActiveUploadCounter={setActiveUploadCounter}
            connectWith={{
              heroImageEvents: {
                connect: {
                  id: data?.event?.id,
                },
              },
            }}
            activeLanguages={EVENT_FORM_LANGUAGES}
          />

          <Separator mt="10" />
          <FieldImages
            id="images"
            name="images"
            label={t("forms.images.label", "Images")}
            currentImages={data?.event?.images}
            maxImages={GALLERY_MAX_IMAGES}
            languages={EVENT_FORM_LANGUAGES}
            settings={{}}
            validationSchema={validationSchema}
            setActiveUploadCounter={setActiveUploadCounter}
            connectWith={{
              events: {
                connect: {
                  id: data?.event?.id,
                },
              },
            }}
          />
        </>
      );
    } else {
      updateActions = (
        <input value={data?.event?.ownerId} {...register("ownerId")} />
      );
    }
  }

  const isFree = !!watch(`isFree`);

  // TODO: allow taxonomies to be required (And validated accordingly)
  return (
    <>
      {action === "create" && (
        <Alert.Root borderRadius="lg">
          <AlertIndicator />
          {t(
            "form.info.pleasesafedraft",
            "Please save a draft to unlock further functionality"
          )}
        </Alert.Root>
      )}
      <FieldMultiLangInput
        name="title"
        id="title"
        type="text"
        label={t("module.events.forms.event.field.label.title", "Title")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.event?.title,
          placeholder: t(
            "module.events.forms.event.field.placeholder.title",
            "Event title"
          ),
        }}
        activeLanguages={EVENT_FORM_LANGUAGES}
      />
      <FieldMultiLangInput
        name="slug"
        id="slug"
        type="text"
        label={t("module.events.forms.event.field.label.slug", "Slug")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.event?.slug,
          placeholder: t(
            "module.events.forms.event.field.placeholder.slug",
            "Slug / URL part"
          ),
        }}
        activeLanguages={EVENT_FORM_LANGUAGES}
      />
      <Separator mt="10" />
      <TwoColFieldRow>
        <FieldRow>
          <FieldSwitch
            name="isFree"
            label={
              <span>
                {t(
                  "module.events.forms.field.label.isFree",
                  "This event is free"
                )}
              </span>
            }
            isRequired={yupIsFieldRequired("isFree", validationSchema)}
          />
        </FieldRow>
        {action === "update" && (
          <FieldRow>
            <FieldSwitch
              name="isImported"
              label={
                <span>
                  {t(
                    "module.events.forms.field.label.isImported",
                    "This event is automatically imported and updated"
                  )}
                </span>
              }
              isRequired={yupIsFieldRequired("isImported", validationSchema)}
              isDisabled={
                !abilityAllows(ability, {
                  action: "update",
                  subject: "Event",
                  record: data?.event,
                  field: "isImported",
                })
              }
            />
          </FieldRow>
        )}
      </TwoColFieldRow>
      {!isFree && (
        <FieldRow>
          <FieldInput
            id="ticketFee"
            type="text"
            name="ticketFee"
            label={t("module.event.forms.field.label.ticketFee", "Ticket Fee")}
            isRequired={yupIsFieldRequired("ticketFee", validationSchema)}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.ticketFee",
                "10 - 24 Euro"
              ),
            }}
          />
        </FieldRow>
      )}
      {updateActions}
      {data?.moduleTaxonomies && (
        <>
          <Separator mt="10" />
          <FieldModuleTaxonomies data={data} />
        </>
      )}
      <Separator mt="10" />
      <EventPlaceSection
        data={data}
        validationSchema={validationSchema}
        taxonomies={placeTaxonomies}
        fixedTerm={fixedPlaceTerm}
        taxonomiesFailed={placeTaxonomiesFailed}
      />
      <Separator mt="10" />
      <TwoColFieldRow>
        <FieldMultiLangTextEditor
          name="description"
          id="description"
          type="basic"
          label={t(
            "module.events.forms.event.field.label.description",
            "Description"
          )}
          validationSchema={validationSchema}
          settings={{
            defaultValues: data?.event?.description,
            placeholder: t(
              "module.events.forms.event.field.placeholder.description",
              "Event description"
            ),
            maxLength: 2000,
          }}
          activeLanguages={EVENT_FORM_LANGUAGES}
        />
        <FieldRow>
          <FieldTextEditor
            id="organiser"
            type="basic"
            name="organiser"
            label={t("module.events.forms.field.organiser", "Organiser")}
            settings={{
              defaultValue: data?.event?.organiser,
            }}
          />
        </FieldRow>
      </TwoColFieldRow>
      <Separator mt="10" />
      <chakra.fieldset
        border="1px solid"
        borderColor="gray.400"
        p="4"
        borderRadius="md"
        w="100%"
      >
        <legend>
          <chakra.span px="2">
            {t(
              "module.locations.forms.field.label.socialMedia",
              "Website/Social Media"
            )}
          </chakra.span>
        </legend>
        <FieldRow>
          <FieldInput
            id="website"
            type="text"
            name="website"
            label={t("module.locations.forms.field.label.website", "Website")}
            isRequired={yupIsFieldRequired("website", validationSchema)}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.url",
                "https://...."
              ),
            }}
          />
        </FieldRow>
        <TwoColFieldRow>
          <FieldRow>
            <FieldInput
              id="facebook"
              type="text"
              name="facebook"
              label={t(
                "module.locations.forms.field.label.facebook",
                "Facebook page"
              )}
              isRequired={yupIsFieldRequired("facebook", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="instagram"
              type="text"
              name="instagram"
              label={t(
                "module.locations.forms.field.label.instagram",
                "Instagram"
              )}
              isRequired={yupIsFieldRequired("instagram", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
        </TwoColFieldRow>
      </chakra.fieldset>
      <Separator mt="10" />
      <chakra.fieldset
        border="1px solid"
        borderColor="gray.400"
        p="4"
        borderRadius="md"
        w="100%"
      >
        <legend>
          <chakra.span px="2">
            {t("module.locations.forms.fieldSet.label.seo", "SEO")}
          </chakra.span>
        </legend>
        <FieldMultiLangTextarea
          name="metaDesc"
          id="metaDesc"
          type="basic"
          label={t(
            "module.locations.forms.location.field.label.metaDesc",
            "Meta Description"
          )}
          validationSchema={validationSchema}
          settings={{
            defaultValues: data?.event?.metaDesc,
            maxLength: 350,
          }}
          activeLanguages={EVENT_FORM_LANGUAGES}
        />
      </chakra.fieldset>
      <Separator mt="10" />
      {data?.event?.meta?.isSuggestion && (
        <>
          <chakra.fieldset
            border="1px solid"
            borderColor="gray.400"
            p="4"
            borderRadius="md"
            w="100%"
          >
            <legend>
              <chakra.span px="2">
                {t(
                  "module.event.forms.field.label.additionalSuggestionInformation",
                  "This event has been suggested via the website with the following additional Information"
                )}
              </chakra.span>
            </legend>
            {data?.event?.meta?.suggestionSubmittersName && (
              <FieldRow>
                <Box>
                  {t("location.suggestion.fieldName.name", "Suggester's name")}
                  <br />
                  <b>{data?.event?.meta?.suggestionSubmittersName}</b>
                </Box>
              </FieldRow>
            )}
            {data?.event?.meta?.suggestionSubmittersEmail && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.email",
                    "Suggester's email address"
                  )}
                  <br />
                  <a
                    href={`mailto:${data?.event?.meta?.suggestionSubmittersEmail}`}
                  >
                    {data?.event?.meta?.suggestionSubmittersEmail}
                  </a>
                </Box>
              </FieldRow>
            )}
            {data?.event?.meta?.suggestionSubmittersPhone && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.phone",
                    "Suggester's phone number"
                  )}
                  <br />
                  <b>{data?.event?.meta?.suggestionSubmittersPhone}</b>
                </Box>
              </FieldRow>
            )}
            {data?.event?.meta?.suggestionComments && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.comments",
                    "Suggester's comments and notes"
                  )}
                  <br />
                  {data?.event?.meta?.suggestionComments}
                </Box>
              </FieldRow>
            )}

            {typeof data?.event?.meta?.suggestionTandC !== "undefined" && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.suggestionTandC",
                    "Suggester accepted T&C"
                  )}
                  <br />
                  <b>
                    {data?.event?.meta?.suggestionTandC
                      ? t("location.suggestion.yes", "Yes")
                      : t("location.suggestion.no", "No")}
                  </b>
                </Box>
              </FieldRow>
            )}

            {typeof data?.event?.meta?.suggestionIsOwner !== "undefined" && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.suggestionIsOwner",
                    "Suggester confirms to be legally responsible"
                  )}
                  <br />
                  <b>
                    {data?.event?.meta?.suggestionIsOwner
                      ? t("location.suggestion.yes", "Yes")
                      : t("location.suggestion.no", "No")}
                  </b>
                </Box>
              </FieldRow>
            )}

            {typeof data?.event?.meta?.suggestionImageRightsConfirmation !==
              "undefined" && (
              <FieldRow>
                <Box>
                  {t(
                    "location.suggestion.fieldName.suggestionImageRightsConfirmation",
                    "Suggester confirms that the image can be published on the website"
                  )}
                  <br />
                  <b>
                    {data?.event?.meta?.suggestionImageRightsConfirmation
                      ? t("location.suggestion.yes", "Yes")
                      : t("location.suggestion.no", "No")}
                  </b>
                </Box>
              </FieldRow>
            )}
          </chakra.fieldset>
          <Separator mt="10" />
        </>
      )}
      <Box>
        <Heading as="h2" mb="3">
          {t("module.events.forms.eventdates.heading", "Event date(s)")}
        </Heading>
        {fields.length === 0 && (
          <Button variant="outline" mb="4" onClick={() => append(newDateRow())}>
            {t("module.events.forms.event.field.dates.add", "Add date")}
          </Button>
        )}
        <Table.Root position="relative" mb="400px" w="100%">
          <Table.Header>
            <tr>
              <Table.ColumnHeader
                pl="0"
                borderColor="gray.300"
                fontSize="md"
                color="gray.800"
              >
                {t(
                  "module.events.forms.eventdates.table.column.date.label",
                  "Date"
                )}
              </Table.ColumnHeader>
              <Table.ColumnHeader
                pl="0"
                w="1%"
                whiteSpace="nowrap"
                borderColor="gray.300"
                fontSize="md"
                color="gray.800"
              >
                {t(
                  "module.events.forms.event.table.column.begin.label",
                  "Begin"
                )}
              </Table.ColumnHeader>
              <Table.ColumnHeader
                pl="0"
                w="100%"
                borderColor="gray.300"
                fontSize="md"
                color="gray.800"
              >
                {t("module.events.forms.event.table.column.end.label", "End")}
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
                {t("table.label.actions", "Actions")}
              </Table.ColumnHeader>
            </tr>
          </Table.Header>
          <tbody>
            {fields.map((f, index) => {
              const field = f as DateRowValues;
              // adding a row validates the whole list, so messages wait for a save
              const endError = isSubmitted
                ? (errors as DateFieldErrors)?.dates?.[index]?.end?.message
                : undefined;
              const rowDate = watch(`dates[${index}].date`);
              const rowEnd = watch(`dates[${index}].end`);
              const nextDayDate =
                isValidDate(rowDate) &&
                isValidDate(rowEnd) &&
                startOfDay(rowEnd).getTime() > startOfDay(rowDate).getTime()
                  ? startOfDay(rowEnd)
                  : undefined;
              return (
                <tr key={f.fieldId}>
                  <Table.Cell pl="0" borderColor="gray.300">
                    <Controller
                      control={control}
                      name={`dates[${index}].date`}
                      defaultValue={field.date}
                      render={({
                        field: { onChange, value /*, onBlur, name, ref */ },
                      }) => {
                        const date = isValidDate(value) ? value : field.date;

                        return (
                          <SingleDatePicker
                            value={date instanceof Date ? date : undefined}
                            onChange={(day: Date) => {
                              // begin and end move by the same number of days and keep their times
                              const from = isValidDate(date)
                                ? date
                                : getValues(`dates[${index}].begin`);
                              onChange(startOfDay(day));
                              const moved: Partial<
                                Record<"begin" | "end", Date>
                              > = {};
                              for (const key of ["begin", "end"] as const) {
                                const current = getValues(
                                  `dates[${index}].${key}`
                                );
                                if (isValidDate(current) && isValidDate(from))
                                  moved[key] = moveByDayDifference(
                                    current,
                                    from,
                                    day
                                  );
                              }
                              if (moved.begin)
                                setValue(`dates[${index}].begin`, moved.begin, {
                                  shouldDirty: true,
                                });
                              if (moved.end)
                                // the day of the end follows its time, so the end is placed again on the new day
                                setValue(
                                  `dates[${index}].end`,
                                  moved.begin
                                    ? endOnItsDay(day, moved.begin, moved.end)
                                    : moved.end,
                                  { shouldDirty: true }
                                );
                              // a message on this row follows the corrected values
                              if (isSubmitted)
                                void trigger(`dates[${index}].end`);
                            }}
                            label={t(
                              "module.events.forms.event.field.date.placeholder",
                              "Date"
                            )}
                          />
                        );
                      }}
                    />
                  </Table.Cell>
                  <Table.Cell pl="0" borderColor="gray.300">
                    <label htmlFor={`dates${index}begin`}>
                      <VisuallyHidden>
                        {t(
                          "module.events.forms.event.field.begin.label",
                          "Begin"
                        )}
                      </VisuallyHidden>
                      <Controller
                        control={control}
                        name={`dates[${index}].begin`}
                        defaultValue={
                          isValidDate(field.begin)
                            ? field.begin
                            : new Date(new Date().setHours(10, 0, 0))
                        }
                        render={({
                          field: { onChange, value /*, onBlur, name, ref */ },
                        }) => {
                          const time = parseDateToTime(value, "10:00");
                          return (
                            <TimeField
                              onChange={(_event, time) => {
                                const day = getValues(`dates[${index}].date`);
                                const begin = atTime(day, time);
                                onChange(begin);
                                // the End time stays, its day follows the new Begin time
                                const end = getValues(`dates[${index}].end`);
                                if (isValidDate(end))
                                  setValue(
                                    `dates[${index}].end`,
                                    endOnItsDay(
                                      isValidDate(day) ? day : begin,
                                      begin,
                                      end
                                    ),
                                    { shouldDirty: true }
                                  );
                                // a message on this row follows the corrected values
                                if (isSubmitted)
                                  void trigger(`dates[${index}].end`);
                              }}
                              input={<Input id={`dates${index}begin`} w="20" />}
                              value={time}
                            />
                          );
                        }}
                      />
                    </label>
                  </Table.Cell>
                  <Table.Cell pl="0" borderColor="gray.300">
                    <Flex alignItems="center" gap="2">
                      <label htmlFor={`dates${index}end`}>
                        <VisuallyHidden>
                          {t(
                            "module.events.forms.event.field.end.label",
                            "End"
                          )}
                        </VisuallyHidden>
                        <Controller
                          control={control}
                          name={`dates[${index}].end`}
                          defaultValue={
                            isValidDate(field.end)
                              ? field.end
                              : new Date(new Date().setHours(18, 0, 0))
                          }
                          render={({
                            field: {
                              onChange,
                              value /* , onBlur, name, ref */,
                            },
                          }) => {
                            const time = parseDateToTime(value, "18:00");
                            const describedBy = [
                              nextDayDate ? `dates${index}end-note` : "",
                              endError ? `dates${index}end-error` : "",
                            ]
                              .filter(Boolean)
                              .join(" ");
                            return (
                              <TimeField
                                onChange={(_event, time) => {
                                  // the End time decides the day of the end: the row's day, or the next day
                                  // when it is earlier than the Begin in the night; a stored end that is no
                                  // date (the field then shows its default value) is built on the row's day
                                  const day = getValues(`dates[${index}].date`);
                                  const begin = getValues(
                                    `dates[${index}].begin`
                                  );
                                  const typed = atTime(day, time);
                                  onChange(
                                    isValidDate(begin)
                                      ? endOnItsDay(
                                          isValidDate(day) ? day : begin,
                                          begin,
                                          typed
                                        )
                                      : typed
                                  );
                                }}
                                input={
                                  <Input
                                    id={`dates${index}end`}
                                    w="20"
                                    aria-invalid={endError ? true : undefined}
                                    aria-describedby={describedBy || undefined}
                                  />
                                }
                                value={time}
                              />
                            );
                          }}
                        />
                      </label>
                      {nextDayDate && (
                        <Text id={`dates${index}end-note`} whiteSpace="nowrap">
                          {t(
                            "module.events.forms.event.field.end.nextDay",
                            "(on {{date}})",
                            {
                              date: formatDayForNote(
                                nextDayDate,
                                i18nHook.language
                              ),
                            }
                          )}
                        </Text>
                      )}
                    </Flex>
                    {endError && (
                      <Field.Root
                        invalid
                        ids={{ errorText: `dates${index}end-error` }}
                      >
                        <FieldErrorMessage error={endError} />
                      </Field.Root>
                    )}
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
                          aria-label={t(
                            "module.events.forms.event.field.dates.removedate",
                            "Remove"
                          )}
                          fontSize="xl"
                          colorPalette="red"
                          variant="outline"
                          onClick={() => remove(index)}
                          disabled={fields.length === 1}
                        >
                          <HiOutlineTrash />
                        </IconButton>

                        <IconButton
                          aria-label={t(
                            "module.events.forms.event.field.dates.clone",
                            "Clone current line"
                          )}
                          variant="outline"
                          fontSize="xl"
                          onClick={() => {
                            insert(
                              index + 1,
                              cloneDateRowToNextDay(
                                getValues(`dates[${index}]`)
                              )
                            );
                          }}
                        >
                          <MdPlusOne />
                        </IconButton>
                      </HStack>
                    </Flex>
                  </Table.Cell>
                </tr>
              );
            })}
          </tbody>
        </Table.Root>
      </Box>
    </>
  );
};

// TOOD: the event list should be empty on start/ be required, and have an add first date button or something like that.
