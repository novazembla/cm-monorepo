import { gql } from "@apollo/client";
import type { MultiLangText } from "~/types/gql";

/** The taxonomies the settings map for places, in the order the place section shows them. */
export const PLACE_TAXONOMY_KEYS = [
  "typeOfInstitution",
  "typeOfOrganisation",
  "targetAudience",
] as const;

export type PlaceTaxonomyTerm = {
  id: number;
  name: MultiLangText;
  /** only on the fixed term: the taxonomy it belongs to */
  taxonomyId?: number;
};
export type PlaceTaxonomy = {
  id: number;
  name: MultiLangText;
  terms: PlaceTaxonomyTerm[];
};

/** All taxonomies with their terms; the place section and the setting for event locations pick from them. */
export const placeTaxonomiesQueryGQL = gql`
  query placeTaxonomies {
    taxonomies {
      taxonomies {
        id
        name
        terms {
          id
          name
        }
      }
    }
  }
`;

/**
 * The taxonomies that `taxMapping` names for places (type of institution, type of organisation, target
 * audience), in that order. Ids are compared as text, since the setting stores them as text. A key without
 * a mapping, or whose taxonomy does not exist, is left out.
 */
export const pickPlaceTaxonomies = (
  taxMapping: Record<string, unknown> | null | undefined,
  taxonomies: (PlaceTaxonomy | null)[] | null | undefined
): PlaceTaxonomy[] => {
  if (!taxMapping || !Array.isArray(taxonomies)) return [];

  return PLACE_TAXONOMY_KEYS.reduce<PlaceTaxonomy[]>((acc, key) => {
    const mapped = taxMapping[key];
    if (mapped === undefined || mapped === null || mapped === "") return acc;

    const taxonomy = taxonomies.find(
      (t) => t && String(t.id) === String(mapped)
    );
    if (taxonomy) acc.push({ ...taxonomy, terms: taxonomy.terms ?? [] });
    return acc;
  }, []);
};
