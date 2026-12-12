import httpStatus from "http-status";
import { type Location, Prisma } from "../generated/prisma/client.js";
import { PublishStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { ApiError } from "../utils/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { readShape } from "./ability.js";
import { startOfBerlinDay } from "./housekeeping.js";
import { ownerInclude } from "./owner.js";
import { daoShareLinksEndForRecord, isEndedStatus } from "./shareLink.js";
import { defineModelDao } from "./model.js";
import { byIdOrder, eventDateOrderBy, galleryOrderBy } from "./order.js";
import {
  heroImageSelect,
  shownImagesWhere,
  shownImages,
} from "./publicImages.js";
import type { ModelDeclaration } from "./model.js";

export const daoLocationFullTextKeys = [
  "title",
  "slug",
  "description",
  "metaDesc",
  "offers",
  "accessibilityInformation",
];

export const daoLocationTranslatedColumns = [
  "title",
  "slug",
  "description",
  "metaDesc",
  "offers",
  "accessibilityInformation",
];

const locationDeclaration: ModelDeclaration<Location> = {
  model: "Location",
  prismaModel: "Location",
  delegate: (client = getPrismaClient()) => client.location,
  scalarFields: Object.values(Prisma.LocationScalarFieldEnum),
  privateKeysScope: "location",
  translatedColumns: daoLocationTranslatedColumns,
  fullTextKeys: daoLocationFullTextKeys,
  slug: { uniqueInObject: true },
  jsonColumns: ["address", "geoCodingInfo", "contactInfo", "socialMedia"],
  owner: { relation: "owner", column: "ownerId" },
  reviewOnSave: true,
  contentImages: { gallery: true },

  // a save counts the gallery it leaves under the row lock that uploads take too
  lockOnUpdate: true,

  // a trashed location ends its edit links
  afterWrite: async (location, action, client) => {
    if (action === "update" && isEndedStatus(location.status))
      await daoShareLinksEndForRecord("Location", location.id, client);

    return undefined;
  },

  // a caller whose rules decide `status` or `owner` cannot narrow those keys
  // with the client filter: the client key is dropped and the rules apply
  readOverrides: (clientWhere, ability) => {
    const shape = readShape(ability, "Location");
    const where = { ...clientWhere };

    if (shape.publishedOnly || shape.statusHidden) delete where.status;
    if (shape.ownRecordsOnly) delete where.owner;

    return where;
  },

  includes: {
    list: (fields, _view, ability) => {
      let include: Prisma.LocationInclude = {};
      const shown = shownImagesWhere(ability, "Location");

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("primaryTerms"))
        include = {
          ...include,
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect(shown) };

      include = { ...include, ...ownerInclude(ability, "Location", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, view, ability) => {
      let include: Prisma.LocationInclude = {};
      const shown = shownImagesWhere(ability, "Location");

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              iconKey: true,
              taxonomyId: true,
            },
          },
        };

      if (fields.has("primaryTerms"))
        include = {
          ...include,
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              iconKey: true,
              taxonomyId: true,
            },
          },
        };

      if (fields.has("events"))
        include = {
          ...include,
          events: {
            where: {
              // an event stays until its last day is over in Berlin
              lastEventDate: {
                gte: startOfBerlinDay(),
              },
              // the public sees published events only, everybody else sees
              // every event except the ones in the trash
              ...(view === "public"
                ? { status: PublishStatus.PUBLISHED }
                : {
                    status: {
                      notIn: [PublishStatus.TRASHED, PublishStatus.DELETED],
                    },
                  }),
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                "description",
              ]),
              firstEventDate: true,
              lastEventDate: true,
              // the website marks a venue's event that takes place elsewhere
              hasOwnPlace: true,
              // the dates answer the timestamps of their event
              createdAt: true,
              updatedAt: true,
              dates: {
                select: {
                  date: true,
                  begin: true,
                  end: true,
                },
                orderBy: eventDateOrderBy,
                take: 3,
              },
              heroImage: heroImageSelect(shown),
            },
            // a venue's events come by their first day, events on the same day by id
            orderBy: [{ firstEventDate: "asc" }, { id: "asc" }],
          },
        };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect(shown) };

      if (fields.has("images"))
        include = {
          ...include,
          images: {
            ...shownImages(shown),
            select: {
              id: true,
              status: true,
              meta: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
            orderBy: galleryOrderBy,
          },
        };

      include = { ...include, ...ownerInclude(ability, "Location", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },

  inUseMessage: "You cannot delete the location as tour stops still use it",

  // a location that a tour stop uses stays; the check and the delete are one transaction
  beforeDelete: async (id, tx) => {
    const stopCount = await tx.tourStop.count({ where: { locationId: id } });

    if (stopCount > 0)
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `You cannot delete the location as ${stopCount} tour stop(s) still use it`
      );
  },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of locations: every call takes the caller's ability */
export const daoLocation = defineModelDao<Location>(locationDeclaration);

/** hands the locations of one user to another; the caller needs the right to update them */
export const daoLocationChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoLocation.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoLocation,
  daoLocationChangeOwner,
};

export default defaults;
