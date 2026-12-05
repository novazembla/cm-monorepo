import { Box } from "@chakra-ui/react";
import { MultiLangValue } from "~/components/ui";
import { useTranslation } from "react-i18next";
import {
  FieldSelect,
  FieldRow,
  FieldRadioOrCheckboxGroup,
} from "~/components/forms";
import { useSettings } from "~/hooks";
import type { TaxonomyQueryResult } from "~/types/gql";
import {
  getMultilangSortedList,
  getMultilangValue,
  mapTermDataToPrimaryTerm,
} from "~/utils";

export const FieldModuleTaxonomies = ({
  data,
  isFilter,
}: {
  data: TaxonomyQueryResult | undefined;
  isFilter?: boolean;
}) => {
  const { t } = useTranslation();
  const { eventPlaceTermId } = useSettings();
  // The term for event locations is set by the event's own place, never by hand on a location. A value
  // a location already carries stays in the form state, so a save does not drop it.
  const hiddenTermId =
    eventPlaceTermId === undefined ||
    eventPlaceTermId === null ||
    eventPlaceTermId === ""
      ? undefined
      : String(eventPlaceTermId);

  if (!data?.moduleTaxonomies) return null;

  return (
    <>
      {data.moduleTaxonomies.map((taxonomy) => {
        let primaryTermId: string | number | undefined;
        if (!isFilter && taxonomy?.collectPrimaryTerm) {
          const primaryTerm = mapTermDataToPrimaryTerm(
            data?.location?.primaryTerms,
            taxonomy.terms
          );
          primaryTermId = primaryTerm?.id;
        }

        const terms = (taxonomy.terms ?? []).filter(
          (term) => String(term.id) !== hiddenTermId
        );

        return (
          <Box
            key={`tax_${taxonomy.id}`}
            mt="6"
            _first={{
              mt: 0,
            }}
          >
            {!isFilter && taxonomy?.collectPrimaryTerm && (
              <FieldRow>
                <FieldSelect
                  id={`primary_tax_${taxonomy.id}`}
                  name={`primary_tax_${taxonomy.id}`}
                  label={`${getMultilangValue(taxonomy.name)} ${t(
                    "module.forms.taxonomy.label.primaryTerm",
                    "(primary term)"
                  )}`}
                  isRequired={false}
                  options={(taxonomy.terms ?? [])
                    .filter(
                      (term) =>
                        String(term.id) !== hiddenTermId ||
                        term.id === primaryTermId
                    )
                    .map((term) => ({
                      label: getMultilangValue(term.name),
                      value: term.id,
                    }))
                    .sort((a, b) => {
                      if (a.label < b.label) return -1;
                      if (b.label > a.label) return -1;
                      return 0;
                    })}
                  settings={{
                    defaultValue: primaryTermId,
                    placeholder: t(
                      "module.forms.taxonomy.label.choosePrimaryTerm",
                      "Please choose the primary term"
                    ),
                  }}
                />
              </FieldRow>
            )}
            <FieldRow>
              <FieldRadioOrCheckboxGroup
                id={`tax${!isFilter ? `_${taxonomy.id}` : ""}`}
                name={`tax${!isFilter ? `_${taxonomy.id}` : ""}`}
                isRequired={taxonomy?.isRequired}
                label={<MultiLangValue json={taxonomy.name} />}
                type="checkbox"
                options={getMultilangSortedList(
                  terms.map((term) => ({
                    label: term.name,
                    id: term.id,
                  })),
                  "label"
                )}
              />
            </FieldRow>
          </Box>
        );
      })}
    </>
  );
};
