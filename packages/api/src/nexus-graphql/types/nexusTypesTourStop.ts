/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";

import dedent from "dedent";
import {
  objectType,
  extendType,
  inputObjectType,
  nonNull,
  // stringArg,
  intArg,
  list,
} from "nexus";
import httpStatus from "http-status";
import lodash from "lodash";

import { ApiError } from "../../utils";

import { authorizeApiUser } from "../helpers";

import {
  daoTourStop,
  daoTourStopRead,
  daoTourStopDelete,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../../dao";

const { pick } = lodash;

export const TourStop = objectType({
  name: "TourStop",
  definition(t) {
    t.nonNull.int("id");
    t.int("tourId");
    t.int("locationId");
    t.int("number");
    t.int("location");

    t.json("title", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "title"),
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

    t.field("heroImage", {
      type: "Image",
    });

    t.list.field("images", {
      type: "Image",
    });

    t.field("location", {
      type: "Location",
    });

    t.date("createdAt");
    t.date("updatedAt");

    t.field("tour", {
      type: "Tour",
    });
  },
});

export const TourStopQueryResult = objectType({
  name: "TourStopQueryResult",

  description: dedent`
    List all the available tour stops of the given tour in the database.     
  `,

  definition: (t) => {
    t.int("totalCount");
    t.field("tourStops", { type: list(TourStop) });
  },
});

export const TourStopQueries = extendType({
  type: "Query",
  definition(t) {
    t.nonNull.field("tourStopRead", {
      type: "TourStop",

      args: {
        id: nonNull(intArg()),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);

        const fields = new Set(
          Object.keys(pRI?.fieldsByTypeName?.TourStop ?? {})
        );

        // a stop is visible when its tour is visible to the caller
        return daoTourStopRead(ctx.ability, args.id, fields);
      },
    });
  },
});

export const TourStopCreateInput = inputObjectType({
  name: "TourStopCreateInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.int("tourId");
    t.nonNull.json("teaser");
    t.nonNull.json("description");
    t.json("metaDesc");
    t.nonNull.int("locationId");
    t.json("images");
  },
});

export const TourStopUpdateInput = inputObjectType({
  name: "TourStopUpdateInput",
  definition(t) {
    t.nonNull.json("title");
    t.int("tourId");
    t.nonNull.json("teaser");
    t.nonNull.json("description");
    t.nonNull.int("locationId");
    t.json("metaDesc");
    t.json("heroImage");
    t.json("images");
  },
});

export const TourStopMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("tourStopCreate", {
      type: "TourStop",

      args: {
        data: nonNull("TourStopCreateInput"),
      },

      // the data layer decides whether the caller may change this tour
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const connect = {
          tour: {
            connect: { id: args.data.tourId },
          },
          location: {
            connect: { id: args.data.locationId },
          },
        };

        const tourStop = await daoTourStop.create(ctx.ability, {
          ...pick(args.data, ["title", "teaser", "description", "metaDesc"]),
          ...connect,
        });

        if (!tourStop)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return tourStop;
      },
    });

    t.nonNull.field("tourStopUpdate", {
      type: "TourStop",

      args: {
        id: nonNull(intArg()),
        data: nonNull("TourStopUpdateInput"),
      },

      // the data layer decides whether the caller may change this tour
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const connect = {
          location: {
            connect: { id: args.data.locationId },
          },
        };

        const tourStop = await daoTourStop.update(ctx.ability, args.id, {
          ...pick(args.data, [
            "title",
            "teaser",
            "description",
            "metaDesc",
            "heroImage",
            "images",
          ]),
          ...connect,
        });

        if (!tourStop)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return tourStop;
      },
    });

    t.nonNull.field("tourStopDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // the data layer decides whether the caller may delete from this tour
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "tourDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const tourStop = await daoTourStopDelete(ctx.ability, args.id);

        if (!tourStop)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "TourStop deletion failed"
          );

        return { result: true };
      },
    });
  },
});
