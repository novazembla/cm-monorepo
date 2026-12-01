import {
  type Event,
  type EventDate,
  Prisma,
} from "../generated/prisma/client.js";
import { PublishStatus, filteredOutputByBlacklist } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import httpStatus from "http-status";
import { authorizationRejected } from "../errors/index.js";
import { ApiError } from "../utils/index.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { abilityWhere, readShape } from "./ability.js";
import { ownerInclude } from "./owner.js";
import { defineModelDao } from "./model.js";
import { byIdOrder, eventDateOrderBy } from "./order.js";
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

/**
 * firstEventDate and lastEventDate follow the dates of the event: the first
 * and the last stored date, or none when the event has no dates left. `client`
 * is the transaction's client when the call is part of one.
 */
export const daoEventUpdateBeginAndEnd = async (
  id: number,
  client: any = getPrismaClient()
) => {
  const eventDates: EventDate[] = await client.eventDate.findMany({
    where: {
      eventId: id,
    },
    orderBy: {
      date: "asc",
    },
  });

  await client.event.update({
    data: {
      firstEventDate: eventDates[0]?.date ?? null,
      lastEventDate: eventDates[eventDates.length - 1]?.date ?? null,
    },
    where: {
      id,
    },
  });
};

const sameDates = (a: EventDate[], b: EventDate[]) => {
  if (a.length !== b.length) return false;

  const byId = new Map(b.map((d) => [d.id, d]));

  return a.every((d) => {
    const other = byId.get(d.id);

    return (
      !!other &&
      other.date.getTime() === d.date.getTime() &&
      other.begin.getTime() === d.begin.getTime() &&
      other.end.getTime() === d.end.getTime()
    );
  });
};

/**
 * The check of an event update that was based on `expected` dates: it refuses
 * the update when another save changed the dates since they were read.
 */
export const daoEventExpectDates =
  (id: number, expected: EventDate[]) => async (tx: any) => {
    const stored: EventDate[] = await tx.eventDate.findMany({
      where: { eventId: id },
    });

    if (!sameDates(stored, expected))
      throw new ApiError(
        httpStatus.CONFLICT,
        "The record is being changed by someone else, please try again"
      );
  };

/** events without dates come last when a list sorts by one of these, in both directions */
export const daoEventNullsLast = ["firstEventDate", "lastEventDate"] as const;

const eventDeclaration: ModelDeclaration<Event> = {
  model: "Event",
  prismaModel: "Event",
  delegate: (client = getPrismaClient()) => client.event,
  scalarFields: Object.values(Prisma.EventScalarFieldEnum),
  privateKeysScope: "event",
  translatedColumns: daoEventTranslatedColumns,
  fullTextKeys: daoEventFullTextKeys,
  slug: { uniqueInObject: true },
  nullsLast: daoEventNullsLast,
  jsonColumns: ["meta", "socialMedia", "fullAddress"],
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
    list: (fields, view, ability) => {
      let include: Prisma.EventInclude = {};

      if (fields.has("terms")) {
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("primaryTerms")) {
        include = {
          ...include,
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("placeTerms")) {
        include = {
          ...include,
          placeTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("heroImage")) {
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
            orderBy: eventDateOrderBy,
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
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "description",
                "slug",
              ]),
              address: true,
              lat: true,
              lng: true,
            },
          },
        };
      }

      include = { ...include, ...ownerInclude(ability, "Event", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, view, ability) => {
      let include: Prisma.EventInclude = {};

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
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
              iconKey: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("placeTerms"))
        include = {
          ...include,
          placeTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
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
            orderBy: eventDateOrderBy,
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
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "description",
                "slug",
              ]),
              address: true,
              lat: true,
              lng: true,
              primaryTerms: { orderBy: byIdOrder },
              terms: { orderBy: byIdOrder },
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

      include = { ...include, ...ownerInclude(ability, "Event", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },

  afterWrite: async (event, action, client) => {
    if (action === "create") await daoEventUpdateBeginAndEnd(event.id, client);
  },

  lockOnUpdate: true,
  afterUpdateInTransaction: (event, tx) =>
    daoEventUpdateBeginAndEnd(event.id, tx),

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
  newOwnerId: number,
  client: any = getPrismaClient()
): Promise<number> => {
  const updateWhere = abilityWhere(ability, "update", "Event");
  if (updateWhere === null) throw authorizationRejected();

  const result = await client.event.updateMany({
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
  daoEventExpectDates,
};

export default defaults;
