import type { ImageCropPosition } from "@culturemap/core";

/**
 * Shapes of GraphQL results that several admin modules read. They are `type` aliases (not
 * interfaces) so they stay assignable to `Record<string, unknown>`. Fields a query may leave out are
 * optional.
 */

/** A translated text: the language code is the key. */
export type MultiLangText = Record<string, string>;

export type AdminTerm = {
  id: number;
  slug?: string;
  name?: MultiLangText;
  taxonomyId?: number;
};

/** A taxonomy of a module with its terms, as the `moduleTaxonomies` query returns it. */
export type ModuleTaxonomy = {
  id: number;
  slug?: string;
  name?: MultiLangText;
  isRequired?: boolean;
  collectPrimaryTerm?: boolean;
  terms?: AdminTerm[];
};

/** An image attached to a record, as the update screens query it. */
export type AdminImage = {
  id: number;
  status?: number;
  meta?: unknown;
  alt?: MultiLangText;
  credits?: MultiLangText;
  cropPosition?: ImageCropPosition;
  orderNumber?: number;
};

/** The data of a screen that queries `moduleTaxonomies` next to its record. */
export type TaxonomyQueryResult = {
  moduleTaxonomies?: ModuleTaxonomy[];
  location?: { primaryTerms?: AdminTerm[] | null } | null;
};
