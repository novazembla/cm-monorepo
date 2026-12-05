import { useQuery } from "@apollo/client/react";
import { taxonomiesQueryGQL } from "@culturemap/core";
import { useTranslation } from "react-i18next";
import { Box, Flex, chakra } from "@chakra-ui/react";
import type { AnyObjectSchema } from "yup";

import { type FieldSelectOption, FieldSelect } from "~/components/forms";
import { getMultilangValue } from "~/utils";
import type { MultiLangText } from "~/types/gql";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

// t("settings.taxMapping.options.label.typeOfInstitution", "Type of Institution")
// t("settings.taxMapping.options.label.typeOfOrganisation", "Type of Organisation")
// t("settings.taxMapping.options.label.targetAudience", "Target Audience")
// t("settings.taxMapping.options.label.eventType", "Event type")
// t("settings.taxMapping.options.label.accessibility", "Accessibility Information Type")
const options = [
  "typeOfInstitution",
  "typeOfOrganisation",
  "targetAudience",
  "eventType",
  "accessibility",
];

type TaxonomiesResult = {
  taxonomies?: { taxonomies?: { id: number; name: MultiLangText }[] };
};

export const MappedTaxonomiesPicker = ({
  validationSchema,
  ...props
}: {
  validationSchema?: AnyObjectSchema;
  [key: string]: unknown;
}) => {
  const { t, i18n } = useTranslation();

  const { data } = useQuery<TaxonomiesResult>(taxonomiesQueryGQL, {
    variables: {
      orderBy: {
        [`name_${i18n.language}`]: "asc",
      },
    },
  });

  if (!data?.taxonomies?.taxonomies) {
    return null;
  }

  const taxOptions: FieldSelectOption[] = data?.taxonomies?.taxonomies.map(
    (t) => ({
      value: `${t.id}`,
      label: getMultilangValue(t.name),
    })
  );

  return (
    <Box borderBottom="1px solid" borderColor="gray.300" pb="2">
      {options.map((o) => {
        const required = yupIsFieldRequired(o, validationSchema);

        return (
          <Flex
            key={`tax-${o}`}
            borderTop="1px solid"
            borderColor="gray.300"
            pt="2"
          >
            <Box w="25%" minW="200px">
              <b>{t(`settings.taxMapping.options.label.${o}`)}</b>
              {required && (
                <chakra.span aria-hidden="true" color="red.500" ms="1">
                  *
                </chakra.span>
              )}
            </Box>
            <Box w="75%" maxW="400px">
              <FieldSelect
                isRequired={required}
                name={o}
                id={o}
                variant="select"
                label={t("settings.taxMapping.taxonmies.label", "Taxonomies")}
                options={[
                  {
                    label: t(
                      "settings.taxMapping.taxonmies.pleaseChoose",
                      "Please choose a taxonomy"
                    ),
                    value: "",
                  },
                  ...taxOptions,
                ]}
                settings={{
                  defaultValue: props[o] as string | undefined,
                  hideLabel: true,
                  placeholder: t(
                    "settings.taxMapping.taxonmies.pleaseChoose",
                    "Please choose a taxonomy"
                  ),
                }}
              />
            </Box>
          </Flex>
        );
      })}
    </Box>
  );
};
