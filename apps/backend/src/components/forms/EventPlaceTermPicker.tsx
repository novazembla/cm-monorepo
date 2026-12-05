import { useMemo } from "react";
import { useQuery } from "@apollo/client/react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";

import { FieldSelect, type FieldSelectOption } from "~/components/forms";
import { getMultilangSortedList, getMultilangValue } from "~/utils";
import {
  placeTaxonomiesQueryGQL,
  type PlaceTaxonomy,
  type PlaceTaxonomyTerm,
} from "./placeTaxonomies";

type PlaceTaxonomiesResult = {
  taxonomies?: { taxonomies?: (PlaceTaxonomy | null)[] };
};

/**
 * The setting for event locations: one term of the taxonomy that is mapped as the type of institution
 * (chosen in the same form). The stored id and the id the form holds now are always among the options: a native select whose default is
 * not among its options would send the first option instead, so a slow or failed query, or a changed mapping, must not change
 * the value without the user choosing it.
 */
export const EventPlaceTermPicker = ({ value }: { value?: string }) => {
  const { t } = useTranslation();
  const { watch } = useFormContext();
  const typeOfInstitution = watch("typeOfInstitution");
  const picked = watch("eventPlaceTermId");
  const { data } = useQuery<PlaceTaxonomiesResult>(placeTaxonomiesQueryGQL);

  const stored = value === undefined || value === null ? "" : String(value);
  // what the form holds now: a term picked before the mapping changed is not in the new taxonomy
  const current = picked === undefined || picked === null ? "" : String(picked);
  const mapped =
    typeOfInstitution === undefined ||
    typeOfInstitution === null ||
    typeOfInstitution === ""
      ? undefined
      : String(typeOfInstitution);

  const options = useMemo(() => {
    const taxonomy = mapped
      ? (data?.taxonomies?.taxonomies ?? []).find(
          (tax) => tax && String(tax.id) === mapped
        )
      : undefined;
    const terms: PlaceTaxonomyTerm[] = Array.isArray(taxonomy?.terms)
      ? getMultilangSortedList(taxonomy.terms, "name")
      : [];

    const list: FieldSelectOption[] = [
      { value: "", label: t("settings.eventPlaceTermId.none", "No term") },
      ...terms.map((term) => ({
        value: String(term.id),
        label: getMultilangValue(term.name),
      })),
    ];

    for (const id of [stored, current])
      if (id !== "" && !list.some((o) => o.value === id))
        list.push({ value: id, label: `#${id}` });

    return list;
  }, [data, mapped, stored, current, t]);

  return (
    <>
      <FieldSelect
        id="eventPlaceTermId"
        name="eventPlaceTermId"
        variant="select"
        label={t("settings.eventPlaceTermId.label", "Term for event locations")}
        options={options}
        settings={{
          defaultValue: stored,
          hideLabel: true,
          placeholder: t("settings.eventPlaceTermId.none", "No term"),
        }}
      />
      {!mapped && (
        <Text fontSize="sm" color="gray.600" mt="1">
          {t(
            "settings.eventPlaceTermId.noTaxonomy",
            "Map the type of institution first."
          )}
        </Text>
      )}
    </>
  );
};
