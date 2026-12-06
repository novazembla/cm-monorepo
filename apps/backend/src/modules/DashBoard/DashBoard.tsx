import { useState, useEffect, useRef } from "react";
import {
  keepSavedValuesAsDefaults,
  resetOnLoadOptions,
} from "~/components/forms/helpers";
import { useTranslation } from "react-i18next";

import {
  useForm,
  FormProvider,
  useFieldArray,
  type FieldValues,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  locationsSearchGQL,
  toursSearchGQL,
  eventsSearchGQL,
  pagesSearchGQL,
} from "@culturemap/core";

import {
  TextErrorMessage,
  FieldRow,
  FormNavigationBlock,
  FormScrollInvalidIntoView,
  FieldSingleSelectAutocomplete,
  FieldMultiLangTextEditor,
  FieldSelect,
} from "~/components/forms";

import { useSettingsUpdateMutation } from "~/hooks/mutations";
import {
  useAuthentication,
  useSuccessfullySavedToast,
  useConfig,
} from "~/hooks";

import {
  HiOutlineTrash,
  HiArrowNarrowUp,
  HiArrowNarrowDown,
} from "react-icons/hi";
import { MdPlusOne } from "react-icons/md";

import {
  Box,
  chakra,
  HStack,
  IconButton,
  Button,
  Flex,
  Separator,
} from "@chakra-ui/react";
import { settingsQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { multiLangRHFormDataToJson } from "~/utils";

import { ModuleDashboardSchema } from "./forms";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";
import { multiLangFields } from "./moduleConfig";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import type { FieldSingleSelectAutocompleteItem } from "~/components/forms/FieldSingleSelectAutocomplete";

type SettingRow = { key: string; value?: { json?: unknown } | null };
type SettingsQueryResult = { settings?: SettingRow[] };
type HighlightRow = {
  type?: string;
  id?: number;
  item?: FieldSingleSelectAutocompleteItem;
};

const getJsonValue = (settings: SettingRow[] | undefined, key: string) => {
  if (!settings || !Array.isArray(settings) || settings.length === 0)
    return undefined;

  const setting = settings.find((s) => s.key === key);
  if (setting) return setting?.value?.json;

  return undefined;
};

const defaultType = "event";

export const DashBoard = () => {
  const config = useConfig();

  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const successToast = useSuccessfullySavedToast();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const { data, loading, error } = useQuery<SettingsQueryResult>(
    settingsQueryGQL,
    {
      variables: {
        scope: "homepage",
      },
    }
  );

  const [firstMutation, firstMutationResults] = useSettingsUpdateMutation();
  const [hasFormError, setHasFormError] = useState(false);

  const disableForm = firstMutationResults.loading;

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    resolver: yupResolver(ModuleDashboardSchema),
  });

  const {
    handleSubmit,
    reset,
    getValues,
    setValue,
    control,
    watch,
    formState: { isSubmitting, isDirty, errors },
  } = formMethods;

  // watched so that a row re-renders when its type or item changes: the item search follows the
  // type, and the type is locked while the row links to an item
  const watchedHighlights = watch("highlights");

  const { fields, remove, swap, insert, append } = useFieldArray({
    control,
    name: "highlights",
    keyName: "fieldId",
  });

  // Rows added since the last refused save. RHF re-validates the whole list after an insert once
  // the form was submitted, which would mark the new empty row as wrong before the editor touched it.
  const addedRowAt = useRef<number | undefined>(undefined);
  const [freshRowIds, setFreshRowIds] = useState<ReadonlySet<string>>(
    new Set()
  );
  useEffect(() => {
    const at = addedRowAt.current;
    if (at === undefined) return;
    addedRowAt.current = undefined;
    const fieldId = fields[at]?.fieldId;
    if (fieldId) setFreshRowIds((prev) => new Set(prev).add(fieldId));
  }, [fields]);
  const markRowChosen = (fieldId: string) =>
    setFreshRowIds((prev) => {
      if (!prev.has(fieldId)) return prev;
      const next = new Set(prev);
      next.delete(fieldId);
      return next;
    });

  useEffect(() => {
    if (
      !data?.settings ||
      !Array.isArray(data.settings) ||
      data.settings.length === 0
    )
      return;

    const values: Record<string, unknown> = {};
    for (const setting of data.settings) {
      const json = setting?.value?.json;
      if (setting.key === "highlights" && json && Array.isArray(json)) {
        values.highlights = (json as HighlightRow[]).reduce<HighlightRow[]>(
          (acc, highlight) => {
            try {
              acc.push({
                type: highlight.type ?? defaultType,
                id: highlight.id,
                item: highlight.item,
              });
            } catch {
              // silence is golden
            }
            return acc;
          },
          []
        );
        continue;
      }

      if (setting.key === "missionStatement" && json) {
        const texts = json as Record<string, unknown>;
        Object.assign(
          values,
          Object.fromEntries(
            Object.keys(texts).map((lang) => [
              `missionStatement_${lang}`,
              texts[lang],
            ])
          )
        );
        continue;
      }

      if (setting.key === "metaDesc" && json) {
        const texts = json as Record<string, unknown>;
        Object.assign(
          values,
          Object.fromEntries(
            Object.keys(texts).map((lang) => [`metaDesc_${lang}`, texts[lang]])
          )
        );
        continue;
      }

      if (setting.key === "missionStatementPage" && json)
        values.missionStatementPage = json;
    }

    reset(values, resetOnLoadOptions);
  }, [reset, data]);

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);
    setIsNavigatingAway(false);
    try {
      if (appUser) {
        const multiLangNewData = multiLangRHFormDataToJson(
          newData,
          multiLangFields,
          config.activeLanguages
        );

        const { errors } = await firstMutation([
          {
            key: "missionStatement",
            scope: "homepage",
            value: multiLangNewData?.missionStatement ?? {},
          },
          {
            key: "metaDesc",
            scope: "homepage",
            value: multiLangNewData?.metaDesc ?? {},
          },
          {
            key: "missionStatementPage",
            scope: "homepage",
            value: multiLangNewData?.missionStatementPage ?? {},
          },
          {
            key: "highlights",
            scope: "homepage",
            value: newData?.highlights ?? [],
          },
        ]);

        if (!errors) {
          successToast();
          keepSavedValuesAsDefaults(formMethods);
        } else {
          setHasFormError(true);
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
      title: t("mainnav.homepage.title", "Homepage"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.save", "Save"),
      userCan: "settingUpdate",
    },
  ];

  // t("module.homepage.field.highlights.chooseAtLeastOne", "Choosing highlights is mandatory. We suggest to select at least 5 highlights")
  return (
    <>
      <FormNavigationBlock
        shouldBlock={!isNavigatingAway && isDirty && !isSubmitting}
      />
      <FormProvider {...formMethods}>
        <FormScrollInvalidIntoView />
        <form
          noValidate
          onSubmit={handleSubmit(onSubmit, () => setFreshRowIds(new Set()))}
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
              <chakra.fieldset
                border="1px solid"
                borderColor="gray.400"
                p="4"
                borderRadius="md"
                w="100%"
              >
                <legend>
                  <chakra.span px="2">
                    {t("module.homepage.field.label.highlights", "Highlights")}
                  </chakra.span>
                </legend>

                <Box>
                  {fields && fields.length > 0 && (
                    <Box borderTop="1px solid" borderColor="gray.300" pt="2">
                      {fields.map((f, index) => {
                        const row = f as typeof f & HighlightRow;
                        const currentType =
                          watchedHighlights?.[index]?.type ??
                          getValues(`highlights.${index}.type`);
                        const hasItem = !!watchedHighlights?.[index]?.id;
                        let searchGQL = eventsSearchGQL;

                        if (currentType === "location")
                          searchGQL = locationsSearchGQL;

                        if (currentType === "tour") searchGQL = toursSearchGQL;

                        return (
                          <Flex
                            key={f.fieldId}
                            borderBottom="1px solid"
                            borderColor="gray.300"
                            pb="3"
                            mb="3"
                            justifyContent="space-between"
                            // on a phone the type, the search field and the delete button stack
                            direction={{ base: "column", tw: "row" }}
                            gap={{ base: 2, tw: 0 }}
                          >
                            <Box minW="150px">
                              <FieldSelect
                                name={`highlights.${index}.type`}
                                id={`highlights[${index}].type`}
                                variant="select"
                                isDisabled={hasItem}
                                label={t(
                                  "module.homepage.field.type.label",
                                  "Type"
                                )}
                                isRequired={yupIsFieldRequired(
                                  "highlights[0].type",
                                  ModuleDashboardSchema
                                )}
                                options={[
                                  {
                                    value: "location",
                                    label: t(
                                      "module.homepage.field.type.location.label",
                                      "Location"
                                    ),
                                  },
                                  {
                                    value: "event",
                                    label: t(
                                      "module.homepage.field.type.event.label",
                                      "Event"
                                    ),
                                  },
                                  {
                                    value: "tour",
                                    label: t(
                                      "module.homepage.field.type.tour.label",
                                      "Tour"
                                    ),
                                  },
                                ].sort((a, b) => {
                                  if (a.label < b.label) return -1;
                                  if (a.label > b.label) return 1;
                                  return 0;
                                })}
                                settings={{
                                  hideLabel: true,
                                  defaultValue: row.type ?? defaultType,
                                }}
                              />
                            </Box>
                            <Box
                              flexGrow={2}
                              px={{ base: 0, tw: "3" }}
                              minW="0"
                            >
                              <FieldSingleSelectAutocomplete
                                name={`highlights[${index}].item`}
                                id={`highlights[${index}].item`}
                                label={t(
                                  "module.homepage.forms.field.label.searchitem",
                                  "Search item"
                                )}
                                isRequired={yupIsFieldRequired(
                                  "highlights[0].item",
                                  ModuleDashboardSchema
                                )}
                                item={row.item}
                                searchQueryGQL={searchGQL}
                                searchQueryDataKey={`${currentType}s`}
                                settings={{
                                  hideLabel: true,
                                  hideError: freshRowIds.has(f.fieldId),
                                  placeholder: t(
                                    "module.homepage.field.autocomplete",
                                    "Please enter a search phrase"
                                  ),
                                  onItemChange: (item) => {
                                    if (item) markRowChosen(f.fieldId);
                                    setValue(`highlights.${index}.item`, item);
                                    setValue(
                                      `highlights.${index}.id`,
                                      item?.id
                                    );
                                  },
                                }}
                              />
                            </Box>
                            <Box>
                              <HStack>
                                <IconButton
                                  aria-label={t(
                                    "module.homepage.field.button.delte",
                                    "Delete highlight"
                                  )}
                                  fontSize="xl"
                                  colorPalette="red"
                                  variant="outline"
                                  h="50px"
                                  w="50px"
                                  onClick={() => {
                                    setValue(
                                      `highlights.${index}.id`,
                                      undefined
                                    );
                                    setValue(
                                      `highlights.${index}.type`,
                                      undefined
                                    );

                                    remove(index);
                                  }}
                                >
                                  <HiOutlineTrash />
                                </IconButton>

                                <IconButton
                                  aria-label={t(
                                    "form.field.images.button.moveUp",
                                    "Move up"
                                  )}
                                  fontSize="xl"
                                  variant="outline"
                                  h="50px"
                                  w="50px"
                                  onClick={() => swap(index - 1, index)}
                                  disabled={index === 0}
                                >
                                  <HiArrowNarrowUp />
                                </IconButton>

                                <IconButton
                                  aria-label={t(
                                    "form.field.images.button.moveDown",
                                    "Move down"
                                  )}
                                  fontSize="xl"
                                  variant="outline"
                                  h="50px"
                                  w="50px"
                                  onClick={() => swap(index, index + 1)}
                                  disabled={index === fields.length - 1}
                                >
                                  <HiArrowNarrowDown />
                                </IconButton>

                                <IconButton
                                  aria-label={t(
                                    "module.homepage.field.button.addOneBelow",
                                    "Add new highlight below the current one"
                                  )}
                                  variant="outline"
                                  h="50px"
                                  w="50px"
                                  fontSize="xl"
                                  onClick={() => {
                                    addedRowAt.current = index + 1;
                                    insert(index + 1, {
                                      id: undefined,
                                      item: undefined,
                                      type: defaultType,
                                    });
                                  }}
                                >
                                  <MdPlusOne />
                                </IconButton>
                              </HStack>
                            </Box>
                          </Flex>
                        );
                      })}
                    </Box>
                  )}
                  {(!fields || fields.length === 0) && (
                    <Box>
                      {t(
                        "module.homepage.field.highlights.noneConfigured",
                        "No highlights configured. Add the first highlight using the button below."
                      )}
                    </Box>
                  )}

                  {(errors?.highlights?.root?.message ??
                    errors?.highlights?.message) && (
                    <Box>
                      <TextErrorMessage error="module.homepage.field.highlights.chooseAtLeastOne" />
                    </Box>
                  )}

                  <Flex justifyContent="flex-end">
                    <Button
                      onClick={() => {
                        addedRowAt.current = fields.length;
                        append({
                          id: undefined,
                          type: defaultType,
                          item: undefined,
                        });
                      }}
                    >
                      {t(
                        "module.homepage.field.highlights.add",
                        "Add highlight"
                      )}
                    </Button>
                  </Flex>
                </Box>
              </chakra.fieldset>
              <Separator mt="10" />
              <FieldMultiLangTextEditor
                name="missionStatement"
                id="missionStatement"
                type="nomenu"
                label={t(
                  "module.homepage.field.label.missionStatement",
                  "Mission statement"
                )}
                validationSchema={ModuleDashboardSchema}
                settings={{
                  defaultValues: getJsonValue(
                    data?.settings,
                    "missionStatement"
                  ),
                  maxLength: 250,
                  placeholder: t(
                    "module.homepage.field.placeholder.missionStatement",
                    "Short mission statement shown on the homepage ..."
                  ),
                }}
              />
              <Separator mt="10" />
              <FieldRow>
                <FieldSingleSelectAutocomplete
                  name={`missionStatementPage`}
                  id={`missionStatementPage`}
                  label={t(
                    "module.homepage.forms.field.label.missionStatementPage",
                    "Mission Statement Page"
                  )}
                  isRequired={yupIsFieldRequired(
                    "missionStatementPage",
                    ModuleDashboardSchema
                  )}
                  item={data?.settings?.reduce<
                    FieldSingleSelectAutocompleteItem | undefined
                  >((acc, setting) => {
                    if (
                      setting.key === "missionStatementPage" &&
                      setting?.value?.json
                    )
                      return setting.value
                        .json as FieldSingleSelectAutocompleteItem;

                    return acc;
                  }, undefined)}
                  searchQueryGQL={pagesSearchGQL}
                  searchQueryDataKey={`pages`}
                  settings={{
                    placeholder: t(
                      "module.homepage.field.autocomplete",
                      "Please enter a search phrase"
                    ),
                    onItemChange: (item) => {
                      setValue(`missionStatementPage`, item);
                    },
                  }}
                />
              </FieldRow>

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
                  validationSchema={ModuleDashboardSchema}
                  settings={{
                    defaultValues: getJsonValue(data?.settings, "metaDesc"),
                    maxLength: 350,
                  }}
                />
              </chakra.fieldset>
            </ModulePage>
          </fieldset>
        </form>
      </FormProvider>
    </>
  );
};
