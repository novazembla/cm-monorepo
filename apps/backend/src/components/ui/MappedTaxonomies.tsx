import { useQuery } from "@apollo/client/react";
import { taxonomiesQueryGQL } from "@culturemap/core";
import { Box, Flex } from "@chakra-ui/react";
import { MultiLangValue } from "~/components/ui";
import { useTranslation } from "react-i18next";
import type { MultiLangText } from "~/types/gql";

import { HiOutlineArrowRight } from "react-icons/hi";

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

/** `props` holds the id of the mapped taxonomy by the key it is mapped for. */
export const MappedTaxonomies = ({ ...props }: Record<string, unknown>) => {
  const { t, i18n } = useTranslation();
  const { data } = useQuery<TaxonomiesResult>(taxonomiesQueryGQL, {
    variables: {
      orderBy: {
        [`name_${i18n.language}`]: "asc",
      },
    },
  });

  const taxonomies = data?.taxonomies?.taxonomies;

  if (!taxonomies) return null;

  return (
    <Box borderBottom="1px solid" borderColor="gray.300" pb="2" mt="2">
      {options.map((o) => {
        const value = taxonomies.find(
          (t) => t.id.toString() === props[o]
        )?.name;
        return (
          <Flex
            key={`tax-${o}`}
            borderTop="1px solid"
            borderColor="gray.300"
            pt="2"
            alignItems="center"
          >
            <Box w="25%" minW="200px">
              <b>{t(`settings.taxMapping.options.label.${o}`)}</b>
            </Box>
            <Box px="3">
              <HiOutlineArrowRight />
            </Box>
            <Box>
              {value ? (
                <MultiLangValue json={value} />
              ) : (
                t(
                  "settings.empty.defaultvalue",
                  "Empty! Please update the settings"
                )
              )}
            </Box>
          </Flex>
        );
      })}
    </Box>
  );
};
