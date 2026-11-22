/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";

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
import type { Prisma } from "@prisma/client";

import httpStatus from "http-status";
import { ApiError } from "../../utils";

import { GQLJson } from "./nexusTypesShared";

import { authorizeApiUser, apiUserCan, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE, getApiConfig } from "../../config";

import {
  daoLocation,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../../dao";
import { abilityWhere, isUnrestricted } from "../../dao/ability";

import { locationSuggestionCreate } from "../../services/serviceLocation";

export const Location = objectType({
  name: "Location",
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

    t.json("offers", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "offers"),
    });
    t.json("accessibilityInformation", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "accessibilityInformation"),
    });

    t.nonNull.int("ownerId");
    t.nonNull.int("status");

    // TODO: enable ... Show form fields and such fun ...
    // Add tracker ..
    t.date("visibleFrom");
    t.date("visibleFromTime");

    t.date("visibleUntil");
    t.date("visibleUntilTime");

    t.json("address");
    t.json("contactInfo");
    t.json("geoCodingInfo");
    t.json("socialMedia");
    t.json("meta", {
      resolve: (...[p, , ctx]) => {
        if (!apiUserCan(ctx, "locationReadOwn")) return null;
        return (p as any)?.meta;
      },
    });
    t.int("eventLocationId");
    t.string("agency");
    t.field("heroImage", {
      type: "Image",
    });

    t.list.field("images", {
      type: "Image",
    });

    t.list.field("terms", {
      type: "Term",
    });

    t.list.field("primaryTerms", {
      type: "Term",
    });

    t.list.field("events", {
      type: "Event",
    });

    t.float("lat");
    t.float("lng");

    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const LocationQueryResult = objectType({
  name: "LocationQueryResult",
  description: dedent`
    Query all the locations in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("locations", {
      type: list("Location"),
    });
  },
});

export const LocationIDsQueryResult = objectType({
  name: "LocationIDsQueryResult",
  description: dedent`
    Query the ids of all the locations in the database.     
  `,
  definition: (t) => {
    t.list.int("ids");
  },
});

export const LocationQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("locations", {
      type: LocationQueryResult,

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

      authorize: (...[, , ctx]) =>
        authorizeApiUser(ctx, "locationReadOwn", true),

      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);
        const resultFields = pRI?.fieldsByTypeName?.LocationQueryResult as any;

        let totalCount;
        let locations;

        if (resultFields?.totalCount) {
          totalCount = await daoLocation.count(ctx.ability, args.where);

          if (totalCount === 0)
            return {
              totalCount,
              locations: [],
            };
        }

        if (resultFields?.locations) {
          const fields = new Set(
            Object.keys(resultFields.locations.fieldsByTypeName?.Location ?? {})
          );

          locations = await daoLocation.query(ctx.ability, {
            where: args.where,
            include: daoLocation.includeFor("list", ctx.ability, fields),
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });
        }

        return {
          totalCount,
          locations,
        };
      },
    });

    t.field("locationIds", {
      type: LocationIDsQueryResult,

      args: {
        where: arg({
          type: GQLJson,
          default: undefined,
        }),
      },

      authorize: (...[, , ctx]) =>
        authorizeApiUser(ctx, "locationReadOwn", true),

      async resolve(...[, args, ctx]) {
        const ids = await daoLocation.query(ctx.ability, {
          where: args.where,
          select: {
            id: true,
          },
          pageSize: getApiConfig().db.defaultPageSize * 3,
        });

        return {
          ids: ids?.length ? ids.map((l) => l.id) : [],
        };
      },
    });

    t.nonNull.field("location", {
      type: "Location",

      args: {
        slug: stringArg(),
        id: intArg(),
      },

      authorize: (...[, , ctx]) =>
        authorizeApiUser(ctx, "locationReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const config = getApiConfig();
        const pRI = parseResolveInfo(info);

        const where: Prisma.LocationWhereInput[] = [];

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

        // without id and slug only a caller who sees every location gets "not found"
        const readWhere = abilityWhere(ctx.ability, "read", "Location");
        if (where.length === 0 && readWhere && isUnrestricted(readWhere))
          throw new ApiError(httpStatus.NOT_FOUND, "Not found");

        const fields = new Set(
          Object.keys(pRI?.fieldsByTypeName?.Location ?? {})
        );

        return daoLocation.getFirst(
          ctx.ability,
          where.length > 1 ? { AND: where } : where.shift() ?? {},
          { include: daoLocation.includeFor("single", ctx.ability, fields) }
        );
      },
    });
  },
});

export const LocationUpsertInput = inputObjectType({
  name: "LocationUpsertInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.int("status");
    t.json("metaDesc");
    t.json("description");
    t.json("address");
    t.json("geoCodingInfo");
    t.json("contactInfo");
    t.json("accessibilityInformation");
    t.json("socialMedia");
    t.json("offers");
    t.int("eventLocationId");
    t.string("agency");
    t.nonNull.json("owner");
    t.float("lat");
    t.float("lng");
    t.json("terms");
    t.json("primaryTerms");
    t.json("heroImage");
    t.json("images");
  },
});

export const LocationSuggestionInput = inputObjectType({
  name: "LocationSuggestionInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.nonNull.json("description");
    t.nonNull.json("meta");
    t.nonNull.json("address");
    t.json("contactInfo");
    t.json("socialMedia");
    t.json("offers");
    t.json("terms");
    t.json("heroImage");
  },
});

export const LocationMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("suggestion", {
      type: "Location",

      args: {
        data: nonNull("LocationSuggestionInput"),
      },

      async resolve(...[, args]) {
        const location = await locationSuggestionCreate(args.data);

        if (!location)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return location;
      },
    });

    t.nonNull.field("locationCreate", {
      type: "Location",

      args: {
        data: nonNull("LocationUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "locationCreate"),

      async resolve(...[, args, ctx]) {
        const location = await daoLocation.create(ctx.ability, args.data);

        if (!location)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return location;
      },
    });

    t.nonNull.field("locationUpdate", {
      type: "Location",

      args: {
        id: nonNull(intArg()),
        data: nonNull("LocationUpsertInput"),
      },

      // the data layer decides whether the caller may update this location
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "locationUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const location = await daoLocation.update(
          ctx.ability,
          args.id,
          args.data
        );

        if (!location)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return location;
      },
    });

    t.nonNull.field("locationDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // the data layer decides whether the caller may delete this location
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "locationDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const location = await daoLocation.delete(ctx.ability, args.id);

        if (!location)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
