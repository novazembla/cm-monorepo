/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";
import type { Prisma } from "@prisma/client";

import dedent from "dedent";
import {
  objectType,
  extendType,
  inputObjectType,
  nonNull,
  stringArg,
  intArg,
  arg,
  list,
} from "nexus";
import httpStatus from "http-status";
import { ApiError } from "../../utils";
import { abilityWhere, isUnrestricted } from "../../dao/ability";

import { GQLJson } from "./nexusTypesShared";

import { authorizeApiUser, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE, getApiConfig } from "../../config";

import { daoEvent, daoSharedMapTranslatedColumnsInRowToJson } from "../../dao";

import {
  eventSuggestionCreate,
  eventUpdate,
} from "../../services/serviceEvent";

export const EventDate = objectType({
  name: "EventDate",
  definition(t) {
    t.nonNull.int("id");
    t.date("date");
    t.date("begin");
    t.date("end");

    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const Event = objectType({
  name: "Event",
  definition(t) {
    t.nonNull.int("id");

    t.json("title", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "title"),
    });

    t.json("slug", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "slug"),
    });

    t.json("description", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "description"),
    });

    t.json("metaDesc", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "metaDesc"),
    });

    t.nonNull.int("ownerId");
    t.nonNull.int("status");

    t.json("meta");
    t.json("socialMedia");
    t.boolean("isFree");
    t.nonNull.string("ticketFee");
    t.boolean("isImported");

    t.list.field("dates", {
      type: "EventDate",
    });

    t.list.field("terms", {
      type: "Term",
    });

    t.list.field("primaryTerms", {
      type: "Term",
    });

    t.list.field("locations", {
      type: "Location",
    });

    t.field("heroImage", {
      type: "Image",
    });

    t.string("address");
    t.string("organiser");

    t.date("firstEventDate");
    t.date("lastEventDate");

    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const EventQueryResult = objectType({
  name: "EventQueryResult",
  description: dedent`
    List all the events in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("events", {
      type: list("Event"),
    });
  },
});

export const EventQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("events", {
      type: EventQueryResult,

      args: {
        pageIndex: intArg({
          default: 0,
        }),
        pageSize: intArg({
          default: DEFAULT_PAGE_SIZE,
        }),
        orderBy: arg({
          type: GQLJson,
          default: undefined,
        }),
        where: arg({
          type: GQLJson,
          default: undefined,
        }),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "eventReadOwn", true),

      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);
        const resultFields = pRI?.fieldsByTypeName?.EventQueryResult as any;

        let totalCount;
        let events;

        if (resultFields?.totalCount) {
          totalCount = await daoEvent.count(ctx.ability, args.where);

          if (totalCount === 0)
            return {
              totalCount,
              events: [],
            };
        }

        if (resultFields?.events) {
          const fields = new Set(
            Object.keys(resultFields.events.fieldsByTypeName?.Event ?? {})
          );

          events = await daoEvent.query(ctx.ability, {
            where: args.where,
            include: daoEvent.includeFor("list", ctx.ability, fields),
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });
        }

        return {
          totalCount,
          events,
        };
      },
    });

    t.nonNull.field("event", {
      type: "Event",

      args: {
        slug: stringArg(),
        id: intArg(),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "eventReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const config = getApiConfig();
        const pRI = parseResolveInfo(info);

        const where: Prisma.EventWhereInput[] = [];

        if (args.slug && args.slug.trim() !== "") {
          where.push({
            OR: config?.activeLanguages.map((lang) => ({
              [`slug_${lang}`]: args.slug,
            })),
          });
        }

        if (args.id) {
          where.push({
            id: args.id,
          });
        }

        // without id and slug only a caller who sees every event gets "not found"
        const readWhere = abilityWhere(ctx.ability, "read", "Event");
        if (where.length === 0 && readWhere && isUnrestricted(readWhere))
          throw new ApiError(httpStatus.NOT_FOUND, "Not found");

        const fields = new Set(Object.keys(pRI?.fieldsByTypeName?.Event ?? {}));

        return daoEvent.getFirst(
          ctx.ability,
          where.length > 1 ? { AND: where } : where.shift() ?? {},
          { include: daoEvent.includeFor("single", ctx.ability, fields) }
        );
      },
    });
  },
});

export const EventUpsertInput = inputObjectType({
  name: "EventUpsertInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.int("status");
    t.nonNull.boolean("isFree");
    t.nonNull.string("ticketFee");
    t.boolean("isImported");
    t.nonNull.string("address");
    t.nonNull.string("organiser");
    t.json("description");
    t.json("metaDesc");
    t.nonNull.json("owner");
    t.json("terms");
    t.json("primaryTerms");
    t.json("dates");
    t.json("locations");
    t.json("heroImage");
    t.json("socialMedia");
  },
});

export const EventSuggestionInput = inputObjectType({
  name: "EventSuggestionInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.json("description");
    t.nonNull.string("address");
    t.nonNull.string("organiser");
    t.nonNull.boolean("isFree");
    t.nonNull.string("ticketFee");
    t.json("meta");
    t.json("terms");
    t.json("heroImage");
    t.json("dates");
    t.json("socialMedia");
  },
});

export const EventMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("eventSuggestion", {
      type: "Location",

      args: {
        data: nonNull("EventSuggestionInput"),
      },

      async resolve(...[, args]) {
        const location = await eventSuggestionCreate(args.data);

        if (!location)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return location;
      },
    });

    t.nonNull.field("eventCreate", {
      type: "Event",

      args: {
        data: nonNull("EventUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "eventCreate"),

      async resolve(...[, args, ctx]) {
        // the input allows isImported: null, Prisma only takes a boolean or nothing (then its default applies)
        const event = await daoEvent.create(ctx.ability, {
          ...args.data,
          isImported: args.data.isImported ?? undefined,
        });

        if (!event)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return event;
      },
    });

    t.nonNull.field("eventUpdate", {
      type: "Event",

      args: {
        id: nonNull(intArg()),
        data: nonNull("EventUpsertInput"),
      },

      // the data layer decides whether the caller may update this event
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "eventUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const event = await eventUpdate(ctx.ability, args.id, args.data);

        if (!event)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return event;
      },
    });

    t.nonNull.field("eventDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // the data layer decides whether the caller may delete this event
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "eventDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const event = await daoEvent.delete(ctx.ability, args.id);

        if (!event)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
