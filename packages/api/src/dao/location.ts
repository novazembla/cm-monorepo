import { Location, Prisma } from "@prisma/client";
import { PublishStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getPrismaClient } from "../db/client";

import { daoSharedGetTranslatedSelectColumns } from "./shared";
import { readShape } from "./ability";
import { defineModelDao } from "./model";
import type { ModelDeclaration } from "./model";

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

const heroImageSelect = {
  select: {
    id: true,
    status: true,
    meta: true,
    cropPosition: true,
    ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
  },
};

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
    list: (fields) => {
      let include: Prisma.LocationInclude = {};

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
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
            select: {
              id: true,
              taxonomyId: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect };

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, view) => {
      let include: Prisma.LocationInclude = {};

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              iconKey: true,
              taxonomyId: true,
            },
          },
          primaryTerms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              taxonomyId: true,
            },
          },
        };

      if (fields.has("events"))
        include = {
          ...include,
          events: {
            where: {
              lastEventDate: {
                gt: new Date(new Date().setHours(0, 0, 0, 0)),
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
              dates: {
                select: {
                  date: true,
                  begin: true,
                  end: true,
                },
                orderBy: {
                  date: "asc",
                },
                take: 3,
              },
              heroImage: heroImageSelect,
            },
          },
        };

      if (fields.has("heroImage"))
        include = { ...include, heroImage: heroImageSelect };

      if (fields.has("images"))
        include = {
          ...include,
          images: {
            select: {
              id: true,
              status: true,
              meta: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
            orderBy: {
              orderNumber: "asc",
            },
          },
        };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of locations: every call takes the caller's ability */
export const daoLocation = defineModelDao<Location>(locationDeclaration);

/** hands the locations of one user to another; the caller needs the right to update them */
export const daoLocationChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> => daoLocation.changeOwner(ability, oldOwnerId, newOwnerId);

const defaults = {
  daoLocation,
  daoLocationChangeOwner,
};

export default defaults;
