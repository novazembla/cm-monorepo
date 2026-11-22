/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";
import { PublishStatus } from "@culturemap/core";
import type { Prisma } from ".prisma/client";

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

import { GQLJson } from "./nexusTypesShared";

import { authorizeApiUser, apiUserCan, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE, getApiConfig } from "../../config";

import {
  daoTour,
  daoTourGetForStopWork,
  daoTourStopReorder,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../../dao";

export const Tour = objectType({
  name: "Tour",
  definition(t) {
    t.nonNull.int("id");
    t.nonNull.int("ownerId");
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.json("teaser");
    t.nonNull.json("description");

    t.json("title", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "title"),
    });

    t.json("slug", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "slug"),
    });
    t.json("teaser", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "teaser"),
    });

    t.json("description", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "description"),
    });

    t.json("metaDesc", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "metaDesc"),
    });

    t.json("duration", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "duration"),
    });

    t.json("distance", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "distance"),
    });

    t.nonNull.json("path");
    t.field("heroImage", {
      type: "Image",
    });
    t.nonNull.int("status");
    t.date("createdAt");
    t.date("updatedAt");
    t.int("orderNumber");
    t.int("tourStopCount", {
      resolve(...[parent, , ctx]) {
        if (apiUserCan(ctx, "tourReadOwn")) {
          if ((parent as any)?._count?.tourStops)
            return (parent as any)?._count?.tourStops;

          return (parent as any)?.tourStops?.length ?? 0;
        }

        if (
          !Array.isArray((parent as any)?.tourStops) ||
          !(parent as any)?.tourStops?.length
        )
          return 0;

        return (parent as any)?.tourStops.reduce((count: number, stop: any) => {
          if (stop?.location?.status === PublishStatus.PUBLISHED)
            return ++count;
          return count;
        }, 0);
      },
    });
    t.field("tourStops", {
      type: list("TourStop"),
      resolve(...[parent, , ctx]) {
        if (apiUserCan(ctx, "tourReadOwn")) return (parent as any)?.tourStops;

        if (
          !Array.isArray((parent as any)?.tourStops) ||
          !(parent as any)?.tourStops?.length
        )
          return [];

        const stops = (parent as any)?.tourStops.filter(
          (stop: any) => stop?.location?.status === PublishStatus.PUBLISHED
        );

        return stops.map((stop: any, index: number) => {
          return {
            ...stop,
            number: index + 1,
          };
        });
      },
    });

    t.list.field("modules", {
      type: "Module",
    });
  },
});

export const TourQueryResult = objectType({
  name: "TourQueryResult",
  description: dedent`
    List all the tours in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("tours", {
      type: list("Tour"),
    });
  },
});

export const TourQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("tours", {
      type: TourQueryResult,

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

      // authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);
        const resultFields = pRI?.fieldsByTypeName?.TourQueryResult as any;

        let totalCount;
        let tours;

        if (resultFields?.totalCount) {
          totalCount = await daoTour.count(ctx.ability, args.where);

          if (totalCount === 0)
            return {
              totalCount,
              tours: [],
            };
        }

        if (resultFields?.tours) {
          const fields = new Set(
            Object.keys(resultFields.tours.fieldsByTypeName?.Tour ?? {})
          );

          tours = await daoTour.query(ctx.ability, {
            where: args.where,
            include: daoTour.includeFor("list", ctx.ability, fields),
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });
        }

        return {
          totalCount,
          tours,
        };
      },
    });

    t.nonNull.field("tour", {
      type: "Tour",

      args: {
        slug: stringArg(),
        id: intArg(),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const config = getApiConfig();
        const pRI = parseResolveInfo(info);

        const where: Prisma.TourWhereInput[] = [];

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

        const fields = new Set(Object.keys(pRI?.fieldsByTypeName?.Tour ?? {}));

        return daoTour.getFirst(
          ctx.ability,
          where.length > 1 ? { AND: where } : where.shift() ?? {},
          { include: daoTour.includeFor("single", ctx.ability, fields) }
        );
      },
    });
  },
});

export const TourUpsertInput = inputObjectType({
  name: "TourUpsertInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.json("duration");
    t.nonNull.json("distance");
    t.nonNull.json("teaser");
    t.nonNull.json("description");
    t.nonNull.json("path");
    t.json("metaDesc");
    t.json("heroImage");
    t.nonNull.json("owner");
    t.nonNull.int("status");
    t.nonNull.int("orderNumber");
  },
});

export const TourStopOrderInput = inputObjectType({
  name: "TourStopOrderInput",
  definition(t) {
    t.int("id");
    t.int("number");
  },
});

export const TourMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("tourCreate", {
      type: "Tour",

      args: {
        data: nonNull("TourUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourCreate"),

      async resolve(...[, args, ctx]) {
        const tour = await daoTour.create(ctx.ability, args.data);

        if (!tour)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return tour;
      },
    });

    t.nonNull.field("tourUpdate", {
      type: "Tour",

      args: {
        id: nonNull(intArg()),
        data: nonNull("TourUpsertInput"),
      },

      // the data layer decides whether the caller may update this tour
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const tour = await daoTour.update(ctx.ability, args.id, args.data);

        if (!tour)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return tour;
      },
    });

    t.nonNull.field("tourReorderTourStops", {
      type: "Tour",

      args: {
        id: nonNull(intArg()),
        data: nonNull(list("TourStopOrderInput")),
      },

      // the tour is checked in the resolver, before its stops are touched
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const currentTour = await daoTourGetForStopWork(ctx.ability, args.id);

        if (!currentTour || !Array.isArray(args.data) || args.data.length <= 1)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        const count = await daoTourStopReorder(args.id, args.data);

        if (count !== args.data.length)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return currentTour;
      },
    });

    t.nonNull.field("tourDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // the data layer decides whether the caller may delete this tour
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const tour = await daoTour.delete(ctx.ability, args.id);

        if (!tour)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
