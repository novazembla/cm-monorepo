import { useEffect, useRef } from "react";
import { Box, Text, chakra } from "@chakra-ui/react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { locationsSearchGQL } from "@culturemap/core";
import {
  AddressFields,
  FieldRadioOrCheckboxGroup,
  FieldRow,
  FieldSingleSelectAutocomplete,
  FieldSwitch,
  FieldTextEditor,
  LocationPicker,
} from "~/components/forms";
import type {
  PlaceTaxonomy,
  PlaceTaxonomyTerm,
} from "~/components/forms/placeTaxonomies";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import { getMultilangSortedList, getMultilangValue } from "~/utils";
import { yupIsFieldRequired } from "~/validation";
import { EVENT_FORM_LANGUAGES } from "./ModuleEventValidationSchema";
import { FULL_ADDRESS_KEYS } from "./eventPlace";

const PLACE_FIELDS = [...FULL_ADDRESS_KEYS, "lat", "lng", "directions_de"];

const Fieldset = ({
  legend,
  children,
}: {
  legend: string;
  children: React.ReactNode;
}) => (
  <chakra.fieldset
    border="1px solid"
    borderColor="gray.400"
    p="4"
    borderRadius="md"
    w="100%"
  >
    <legend>
      <chakra.span px="2">{legend}</chakra.span>
    </legend>
    {children}
  </chakra.fieldset>
);

/**
 * The event form's "Place" section: the venue, the free-text address, the full address, the switch for an
 * own place and, behind the switch, the point on the map, the directions and the place terms.
 *
 * The block behind the switch is always mounted and only hidden while the switch is off (hidden, not
 * removed or `display: none`): the map picker takes its start point from the stored values once, when it
 * mounts, so mounting it on the switch would overwrite what was typed; and the map needs the layout of a
 * visible container to be built at its real size. Hidden fields keep their values and are saved as they are.
 */
export const EventPlaceSection = ({
  data,
  validationSchema,
  taxonomies,
  fixedTerm,
  taxonomiesFailed = false,
}: {
  data?: any;
  validationSchema: any;
  taxonomies: PlaceTaxonomy[];
  fixedTerm?: PlaceTaxonomyTerm;
  /** the taxonomy query failed: an empty list then does not mean the settings map nothing */
  taxonomiesFailed?: boolean;
}) => {
  const { t } = useTranslation();
  const {
    watch,
    trigger,
    formState: { errors, isSubmitted },
  } = useFormContext();

  const hasOwnPlace = !!watch("hasOwnPlace");
  const ruleValues = { hasOwnPlace };

  // A switch changes which rules apply: the messages of fields that now pass go away, and the fields that
  // now fail show theirs once the form has been submitted (before that, only on touch).
  const previous = useRef(hasOwnPlace);
  useEffect(() => {
    if (previous.current === hasOwnPlace) return;
    previous.current = hasOwnPlace;

    const fields = PLACE_FIELDS.filter(
      (name) => isSubmitted || (errors as Record<string, unknown>)[name]
    );
    if (fields.length > 0) void trigger(fields);
  }, [hasOwnPlace, isSubmitted, errors, trigger]);

  return (
    <Fieldset legend={t("module.events.forms.place.legend", "Place")}>
      <FieldRow>
        <FieldSingleSelectAutocomplete
          name="locationId"
          id="locationId"
          label={t("forms.field.label.location", "Location")}
          isRequired={false}
          item={
            data?.event?.locations && data?.event?.locations?.length > 0
              ? {
                  label: getMultilangValue(data?.event?.locations[0].title),
                  id: data?.event?.locations[0].id,
                }
              : undefined
          }
          searchQueryGQL={locationsSearchGQL}
          searchQueryDataKey="locations"
          settings={{
            placeholder: t(
              "forms.field.placeholder.locationsearch",
              "Please enter the location's title"
            ),
          }}
        />
      </FieldRow>
      <FieldRow>
        <FieldTextEditor
          id="address"
          type="basic"
          name="address"
          label={t("module.events.forms.field.address", "Address")}
          settings={{
            defaultValue: data?.event?.address,
          }}
        />
      </FieldRow>
      <Box mt="4">
        <AddressFields
          legend={t("module.events.forms.place.fullAddress", "Full address")}
          validationSchema={validationSchema}
          ruleValues={ruleValues}
        />
      </Box>
      <FieldRow>
        <FieldSwitch
          name="hasOwnPlace"
          label={
            <span>
              {t(
                "module.events.forms.field.label.hasOwnPlace",
                "Own place on the map (event location)"
              )}
            </span>
          }
        />
      </FieldRow>
      <Box
        visibility={hasOwnPlace ? "visible" : "hidden"}
        h={hasOwnPlace ? "auto" : "0"}
        overflow={hasOwnPlace ? "visible" : "hidden"}
      >
        <Fieldset
          legend={t("module.events.forms.place.point", "Point on the map")}
        >
          <LocationPicker
            lat={data?.event?.lat}
            lng={data?.event?.lng}
            required={
              yupIsFieldRequired("lat", validationSchema, ruleValues) ||
              yupIsFieldRequired("lng", validationSchema, ruleValues)
            }
          />
        </Fieldset>
        <Box mt="6">
          <FieldMultiLangTextarea
            name="directions"
            id="directions"
            type="basic"
            label={t(
              "module.events.forms.field.label.directions",
              "Directions"
            )}
            validationSchema={validationSchema}
            settings={{
              defaultValues: { de: data?.event?.directions ?? "" },
              maxLength: 2000,
            }}
            activeLanguages={EVENT_FORM_LANGUAGES}
          />
        </Box>
        <Box mt="6">
          <Fieldset
            legend={t("module.events.forms.place.terms", "Place terms")}
          >
            {fixedTerm && (
              <Text mb="4">
                {t(
                  "module.events.forms.place.fixedTerm",
                  "Always set: {{term}}",
                  { term: getMultilangValue(fixedTerm.name) }
                )}
              </Text>
            )}
            {taxonomies.length === 0 && !taxonomiesFailed && (
              <Text color="gray.600">
                {t(
                  "module.events.forms.place.noMappedTaxonomies",
                  "No taxonomies are mapped for places in the settings."
                )}
              </Text>
            )}
            {taxonomies.map((taxonomy) => (
              <FieldRow key={taxonomy.id}>
                <FieldRadioOrCheckboxGroup
                  id={`placetax_${taxonomy.id}`}
                  type="checkbox"
                  name="placeterm"
                  label={getMultilangValue(taxonomy.name)}
                  options={getMultilangSortedList(taxonomy.terms, "name").map(
                    (term) => ({ id: term.id, label: term.name })
                  )}
                />
              </FieldRow>
            ))}
          </Fieldset>
        </Box>
      </Box>
    </Fieldset>
  );
};
