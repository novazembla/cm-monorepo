import { type Page, Prisma } from "../generated/prisma/client.js";
import type { AppAbility } from "@culturemap/core";

import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { readShape } from "./ability.js";
import { shownImagesWhere, shownImages } from "./publicImages.js";
import { ownerInclude } from "./owner.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

export const daoPageFullTextKeys = [
  "title",
  "slug",
  "intro",
  "content",
  "metaDesc",
];

export const daoPageTranslatedColumns = [
  "title",
  "slug",
  "intro",
  "content",
  "metaDesc",
];

/** what a list or a single read of pages loads: the hero image and the owner, when selected */
const pageInclude = (
  fields: Set<string>,
  ability: AppAbility,
  withCropPosition: boolean
) => {
  const include: Prisma.PageInclude = {
    ...(fields.has("heroImage")
      ? {
          heroImage: {
            ...shownImages(shownImagesWhere(ability, "Page")),
            select: {
              id: true,
              status: true,
              meta: true,
              ...(withCropPosition ? { cropPosition: true } : {}),
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
          },
        }
      : {}),
    ...ownerInclude(ability, "Page", fields),
  };

  return Object.keys(include).length > 0 ? include : undefined;
};

const pageDeclaration: ModelDeclaration<Page> = {
  model: "Page",
  prismaModel: "Page",
  delegate: (client = getPrismaClient()) => client.page,
  scalarFields: Object.values(Prisma.PageScalarFieldEnum),
  privateKeysScope: "page",
  translatedColumns: daoPageTranslatedColumns,
  fullTextKeys: daoPageFullTextKeys,
  slug: { uniqueInObject: true },
  owner: { relation: "owner", column: "ownerId" },
  reviewOnSave: true,
  contentImages: { gallery: false },

  // a caller whose rules decide `status` or `owner` cannot narrow those keys
  // with the client filter: the client key is dropped and the rules apply
  readOverrides: (clientWhere, ability) => {
    const shape = readShape(ability, "Page");
    const where = { ...clientWhere };

    if (shape.publishedOnly || shape.statusHidden) delete where.status;
    if (shape.ownRecordsOnly) delete where.owner;

    return where;
  },

  includes: {
    list: (fields, _view, ability) => pageInclude(fields, ability, true),
    single: (fields, _view, ability) => pageInclude(fields, ability, false),
  },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of pages: every call takes the caller's ability */
export const daoPage = defineModelDao<Page>(pageDeclaration);

/** hands the pages of one user to another; the caller needs the right to update them */
export const daoPageChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoPage.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoPage,
  daoPageChangeOwner,
};

export default defaults;
