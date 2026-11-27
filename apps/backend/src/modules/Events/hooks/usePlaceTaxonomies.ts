import { useMemo } from "react";
import { useQuery } from "@apollo/client/react";

import {
  pickPlaceTaxonomies,
  placeTaxonomiesQueryGQL,
  type PlaceTaxonomy,
  type PlaceTaxonomyTerm,
} from "~/components/forms/placeTaxonomies";
import { useSettings } from "~/hooks";

/**
 * The taxonomies the settings map for places, for the event form's place section. The term of event
 * locations (`eventPlaceTermId`) is not an option: it is always set, so it comes back as `fixedTerm` and is
 * left out of the taxonomies' terms. A failed query counts as "no taxonomies" (`failed` tells them apart): the form still opens.
 */
export const usePlaceTaxonomies = () => {
  const { taxMapping, eventPlaceTermId } = useSettings();
  const { data, loading, error } = useQuery<any>(placeTaxonomiesQueryGQL);

  return useMemo(() => {
    const all: PlaceTaxonomy[] = Array.isArray(data?.taxonomies?.taxonomies)
      ? data.taxonomies.taxonomies.filter(Boolean)
      : [];
    const fixedId =
      eventPlaceTermId === undefined ||
      eventPlaceTermId === null ||
      eventPlaceTermId === ""
        ? undefined
        : String(eventPlaceTermId);

    const fixedTerm: PlaceTaxonomyTerm | undefined =
      fixedId === undefined
        ? undefined
        : all
            .flatMap((taxonomy) => taxonomy.terms ?? [])
            .find((term) => String(term.id) === fixedId);

    const taxonomies = pickPlaceTaxonomies(taxMapping, all).map((taxonomy) => ({
      ...taxonomy,
      terms: taxonomy.terms.filter((term) => String(term.id) !== fixedId),
    }));

    return { taxonomies, fixedTerm, loading, failed: !!error };
  }, [data, taxMapping, eventPlaceTermId, loading, error]);
};
