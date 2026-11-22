import { Term, Prisma } from "../generated/prisma/client";

import { getPrismaClient } from "../db/client";
import { defineModelDao } from "./model";
import type { ModelDeclaration } from "./model";

export const daoTermFullTextKeys = ["name", "slug"];

export const daoTermTranslatedColumns = ["name", "slug"];

const termDeclaration: ModelDeclaration<Term> = {
  model: "Term",
  prismaModel: "Term",
  delegate: (client = getPrismaClient()) => client.term,
  scalarFields: Object.values(Prisma.TermScalarFieldEnum),
  privateKeysScope: "term",
  translatedColumns: daoTermTranslatedColumns,
  fullTextKeys: daoTermFullTextKeys,
  slug: { uniqueInObject: true },
};

/** query, count, getById, getFirst, create, update and delete of terms: every call takes the caller's ability */
export const daoTerm = defineModelDao<Term>(termDeclaration);

const defaults = {
  daoTerm,
};

export default defaults;
