import httpStatus from "http-status";
import { type Tour, Prisma } from "../generated/prisma/client.js";
import { caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { ApiError } from "../utils/index.js";
import { authorizationRejected } from "../errors/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { readShape } from "./ability.js";
import { heroImageSelect, shownImagesWhere } from "./publicImages.js";
import { ownerInclude } from "./owner.js";
import { defineModelDao } from "./model.js";
import {
  publicTourStopsWhere,
  stopCountSelect,
  tourStopOrderBy,
  tourStopsOfTour,
} from "./tourStop.js";
import type { ModelDeclaration } from "./model.js";

export const daoTourFullTextKeys = [
  "title",
  "slug",
  "duration",
  "distance",
  "teaser",
  "description",
  "metaDesc",
];

export const daoTourTranslatedColumns = [
  "title",
  "slug",
  "duration",
  "distance",
  "teaser",
  "description",
  "metaDesc",
];

const tourDeclaration: ModelDeclaration<Tour> = {
  model: "Tour",
  prismaModel: "Tour",
  delegate: (client = getPrismaClient()) => client.tour,
  scalarFields: Object.values(Prisma.TourScalarFieldEnum),
  privateKeysScope: "tour",
  translatedColumns: daoTourTranslatedColumns,
  fullTextKeys: daoTourFullTextKeys,
  slug: { uniqueInObject: true },
  owner: { relation: "owner", column: "ownerId" },
  reviewOnSave: true,
  contentImages: { gallery: false },

  // a caller whose rules decide `status` or `owner` cannot narrow those keys
  // with the client filter: the client key is dropped and the rules apply
  readOverrides: (clientWhere, ability) => {
    const shape = readShape(ability, "Tour");
    const where = { ...clientWhere };

    if (shape.publishedOnly || shape.statusHidden) delete where.status;
    if (shape.ownRecordsOnly) delete where.owner;

    return where;
  },

  includes: {
    list: (fields, _view, ability) => {
      let include: Prisma.TourInclude = {};
      const shown = shownImagesWhere(ability, "Tour");

      // a reader of published locations only counts and lists the stops at them
      const publicOnly = readShape(ability, "Location").publishedOnly;

      if (fields.has("tourStopCount"))
        include = { ...include, _count: stopCountSelect(publicOnly) };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect(shown) };

      if (fields.has("tourStops"))
        include = {
          ...include,
          tourStops: {
            select: {
              id: true,
              locationId: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "teaser",
                "description",
              ]),

              number: true,
              heroImage: heroImageSelect(shown),
              location: {
                select: {
                  status: true,
                  id: true,
                  ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
                  lat: true,
                  lng: true,
                },
              },
            },
            where: publicOnly ? publicTourStopsWhere : undefined,
            orderBy: tourStopOrderBy,
          },
        };

      include = { ...include, ...ownerInclude(ability, "Tour", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, _view, ability) => {
      let include: Prisma.TourInclude = {};
      const shown = shownImagesWhere(ability, "Tour");

      if (fields.has("tourStopCount"))
        include = {
          ...include,
          _count: stopCountSelect(readShape(ability, "Location").publishedOnly),
        };

      if (fields.has("tourStops"))
        include = {
          ...include,
          tourStops: tourStopsOfTour(
            readShape(ability, "Location").publishedOnly,
            shown
          ),
        };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect(shown) };

      include = { ...include, ...ownerInclude(ability, "Tour", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },

  beforeDelete: async (id, tx) => {
    const count = await tx.tourStop.count({
      where: {
        tourId: id,
      },
    });

    if (count > 0)
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `You cannot delete the tour as it still has ${count} stops`
      );
  },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of tours: every call takes the caller's ability */
export const daoTour = defineModelDao<Tour>(tourDeclaration);

/**
 * The tour of work on its stops (reordering): the caller needs the right to
 * update it, a missing tour is "not found" and a refused one "Access Denied".
 */
export const daoTourGetForStopWork = async (
  ability: AppAbility,
  id: number
): Promise<Tour> => {
  const tour = await getPrismaClient().tour.findUnique({ where: { id } });
  if (!tour) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!ability.can("update", caslSubject("Tour", tour)))
    throw authorizationRejected();

  return daoTour.getById(ability, id);
};

/** hands the tours of one user to another; the caller needs the right to update them */
export const daoTourChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoTour.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoTour,
  daoTourGetForStopWork,
  daoTourChangeOwner,
};
export default defaults;
