import {
  type Event,
  type EventDate,
  Prisma,
} from "../generated/prisma/client.js";
import { PublishStatus, filteredOutputByBlacklist } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import { authorizationRejected } from "../errors/index.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { abilityWhere, readShape } from "./ability.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

export const daoEventFullTextKeys = [
  "title",
  "slug",
  "description",
  "metaDesc",
];

export const daoEventTranslatedColumns = [
  "title",
  "slug",
  "description",
  "metaDesc",
];

/** firstEventDate and lastEventDate follow the dates of the event */
export const daoEventUpdateBeginAndEnd = async (id: number) => {
  const prisma = getPrismaClient();

  const eventDates: EventDate[] = await prisma.eventDate.findMany({
    where: {
      eventId: id,
    },
    orderBy: {
      date: "asc",
    },
  });

  if (eventDates?.length > 0) {
    await prisma.event.update({
      data: {
        firstEventDate: eventDates[0].date,
        lastEventDate: eventDates[eventDates.length - 1].date,
      },
      where: {
        id,
      },
    });
  }
};

const eventDeclaration: ModelDeclaration<Event> = {
  model: "Event",
  prismaModel: "Event",
  delegate: (client = getPrismaClient()) => client.event,
  scalarFields: Object.values(Prisma.EventScalarFieldEnum),
  privateKeysScope: "event",
  translatedColumns: daoEventTranslatedColumns,
  fullTextKeys: daoEventFullTextKeys,
  slug: { uniqueInObject: true },
  jsonColumns: ["meta", "socialMedia"],
  owner: { relation: "owner", column: "ownerId" },
  createDefaults: { isImported: false },
  reviewOnSave: true,
  contentImages: { gallery: true },

  // a caller whose rules decide `status` or `owner` cannot narrow those keys
  // with the client filter: the client key is dropped and the rules apply
  readOverrides: (clientWhere, ability) => {
    const shape = readShape(ability, "Event");
    const where = { ...clientWhere };

    if (shape.publishedOnly || shape.statusHidden) delete where.status;
    if (shape.ownRecordsOnly) delete where.owner;

    return where;
  },

  includes: {
    list: (fields, view) => {
      let include: Prisma.EventInclude = {};

      if (fields.has("terms")) {
        include = {
          ...include,
          terms: {
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
          primaryTerms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("dates")) {
        include = {
          ...include,
          dates: {
            select: {
              id: true,
              date: true,
              begin: true,
              end: true,
            },
            orderBy: {
              date: "asc",
            },
          },
        };
      }

      if (fields.has("locations")) {
        include = {
          ...include,
          locations: {
            ...(view === "public"
              ? {
                  where: {
                    status: PublishStatus.PUBLISHED,
                  },
                }
              : {}),
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["title", "description"]),
              lat: true,
              lng: true,
            },
          },
        };
      }

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, view) => {
      let include: Prisma.EventInclude = {};

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
          primaryTerms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("heroImage"))
        include = {
          ...include,
          heroImage: {
            select: {
              id: true,
              status: true,
              meta: true,
              cropPosition: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
          },
        };

      if (fields.has("dates"))
        include = {
          ...include,
          dates: {
            select: {
              id: true,
              date: true,
              begin: true,
              end: true,
            },
            orderBy: {
              date: "asc",
            },
          },
        };

      if (fields.has("locations"))
        include = {
          ...include,
          locations: {
            ...(view === "public"
              ? {
                  where: {
                    status: PublishStatus.PUBLISHED,
                  },
                }
              : {}),
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "description",
                "slug",
              ]),
              lat: true,
              lng: true,
              primaryTerms: true,
              terms: true,
              heroImage: {
                select: {
                  id: true,
                  status: true,
                  meta: true,
                  cropPosition: true,
                  ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
                },
              },
            },
          },
        };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },

  afterWrite: (event) => daoEventUpdateBeginAndEnd(event.id),

  beforeDelete: async (id, tx) => {
    await tx.eventDate.deleteMany({
      where: {
        event: {
          id,
        },
      },
    });
  },
};

/** query, count, getById, getFirst, create, update and delete of events: every call takes the caller's ability */
export const daoEvent = defineModelDao<Event>(eventDeclaration);

/** the dates of an event the caller may read (none for another event) */
export const daoEventGetDatesById = async (
  ability: AppAbility,
  id: number
): Promise<EventDate[]> => {
  const readWhere = abilityWhere(ability, "read", "Event");
  if (readWhere === null) return [];

  const eventDates: EventDate[] = await getPrismaClient().eventDate.findMany({
    where: {
      event: {
        id,
        AND: [readWhere],
      },
    },
  });

  return filteredOutputByBlacklist(
    eventDates,
    getApiConfig().db.privateJSONDataKeys.event
  );
};

/** hands the events of one user to another; the caller needs the right to update them */
export const daoEventChangeOwner = async (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> => {
  const updateWhere = abilityWhere(ability, "update", "Event");
  if (updateWhere === null) throw authorizationRejected();

  const result = await getPrismaClient().event.updateMany({
    data: {
      ownerId: newOwnerId,
    },

    where: {
      ownerId: oldOwnerId,
      AND: [updateWhere],
    },
  });

  return result.count;
};

const defaults = {
  daoEvent,
  daoEventChangeOwner,
  daoEventGetDatesById,
};

export default defaults;
