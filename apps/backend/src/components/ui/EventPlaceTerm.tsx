import { useQuery } from "@apollo/client/react";
import { termQueryGQL } from "@culturemap/core";
import { useTranslation } from "react-i18next";

import { MultiLangValue } from "~/components/ui";
import type { MultiLangText } from "~/types/gql";

/** The settings page's print of the term for event locations: its name, or that no term is set. */
export const EventPlaceTerm = ({ value }: { value?: string | number }) => {
  const { t } = useTranslation();
  const id = Number.parseInt(String(value ?? ""), 10);
  const hasId = Number.isInteger(id) && id > 0;

  const { data } = useQuery<{ term?: { name?: MultiLangText } }>(termQueryGQL, {
    variables: { id },
    skip: !hasId,
  });

  if (!hasId) return <>{t("settings.eventPlaceTermId.none", "No term")}</>;

  // until the term is known, the id stands in for its name
  return data?.term?.name ? <MultiLangValue json={data.term.name} /> : `#${id}`;
};
