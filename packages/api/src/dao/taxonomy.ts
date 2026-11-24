import httpStatus from "http-status";
import { type Taxonomy, Prisma } from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import { getPrismaClient } from "../db/client.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

export const daoTaxonomyFullTextKeys = ["name", "slug"];

export const daoTaxonomyTranslatedColumns = ["name", "slug"];

const taxonomyDeclaration: ModelDeclaration<Taxonomy> = {
  model: "Taxonomy",
  prismaModel: "Taxonomy",
  delegate: (client = getPrismaClient()) => client.taxonomy,
  scalarFields: Object.values(Prisma.TaxonomyScalarFieldEnum),
  privateKeysScope: "taxonomy",
  translatedColumns: daoTaxonomyTranslatedColumns,
  fullTextKeys: daoTaxonomyFullTextKeys,
  slug: { uniqueInObject: true },

  // a taxonomy with terms stays; the check and the delete are one transaction
  beforeDelete: async (id, tx) => {
    const termCount = await tx.term.count({ where: { taxonomyId: id } });

    if (termCount > 0)
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `You cannot delete the taxonomy as it still has ${termCount} terms`
      );
  },
};

/** query, count, getById, getFirst, create, update and delete of taxonomies: every call takes the caller's ability */
export const daoTaxonomy = defineModelDao<Taxonomy>(taxonomyDeclaration);

const defaults = {
  daoTaxonomy,
};

export default defaults;
