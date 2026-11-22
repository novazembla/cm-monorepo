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
  arg,
  list,
} from "nexus";
import httpStatus from "http-status";

import { ApiError } from "../../utils";

import { GQLJson } from "./nexusTypesShared";

import { authorizeApiUser, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE } from "../../config";

import {
  daoImage,
  daoImageGetStatusById,
  daoImageSetToDelete,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../../dao";

export const Image = objectType({
  name: "Image",
  definition(t) {
    t.nonNull.int("id");
    t.nonNull.int("ownerId");
    t.string("nanoid");
    t.int("status");
    t.int("cropPosition");

    t.json("meta", {
      // we want to prune the meta data from some values that are maybe giving somethis away (like server paths)
      // so only expose save attributes
      resolve: (...[p]) => {
        const meta = (p as any)?.meta;

        if (meta && meta?.availableSizes) {
          return {
            availableSizes: meta?.availableSizes,
            mimeType: meta?.mimeType,
            size: meta?.size,
            imageType: meta?.imageType,
          };
        }
        return null;
      },
    });

    t.int("orderNumber");
    t.json("alt", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "alt"),
    });

    t.json("credits", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "credits"),
    });
    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const ImageStatus = objectType({
  name: "ImageStatus",
  definition(t) {
    t.nonNull.int("id");
    t.nonNull.int("status");
    t.json("meta");
  },
});

export const ImageQueryResult = objectType({
  name: "ImageQueryResult",

  description: dedent`
    List all the available images in the database.     
  `,

  definition: (t) => {
    t.int("totalCount");
    t.field("images", { type: list("Image") });
  },
});

export const ImageQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("images", {
      type: "ImageQueryResult",

      args: {
        taxonomyId: intArg(),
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

      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);

        let totalCount;
        let images;

        if ((pRI?.fieldsByTypeName?.ImageQueryResult as any)?.totalCount) {
          totalCount = await daoImage.count(ctx.ability, args.where);

          if (totalCount === 0)
            return {
              totalCount,
              images: [],
            };
        }

        if ((pRI?.fieldsByTypeName?.ImageQueryResult as any)?.images)
          images = await daoImage.query(ctx.ability, {
            where: args.where,
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });

        return {
          totalCount,
          images,
        };
      },
    });

    t.nonNull.field("imageRead", {
      type: "Image",

      args: {
        id: nonNull(intArg()),
      },

      // TODO: how to protect individual assets only own or
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "imageRead"),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx]) {
        return daoImage.getById(ctx.ability, args.id);
      },
    });

    t.nonNull.field("imageStatus", {
      type: "ImageStatus",

      args: {
        id: nonNull(intArg()),
      },

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx]) {
        const image = await daoImageGetStatusById(ctx.ability, args.id);

        // let status;
        // switch (image.status) {
        //   case ImageStatus.UPLOADED:
        //     status = "uploaded";
        //     break;

        //   case ImageStatus.PROCESSING:
        //   case ImageStatus.FAILEDRETRY:
        //     status = "processing";
        //     break;

        //   case ImageStatus.ERROR:
        //     status = "error";
        //     break;

        //   case ImageStatus.READY:
        //     status = "ready";
        //     break;

        //   default:
        //     status = "unknown";
        // }
        return {
          id: image.id,
          status: image.status,
          meta: image.meta,
        };
      },
    });
  },
});

export const ImageUpdateInput = inputObjectType({
  name: "ImageUpdateInput",
  definition(t) {
    t.nonNull.json("meta");
    t.nonNull.int("ownerId");
  },
});

export const ImageMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("imageUpdate", {
      type: "Image",

      args: {
        id: nonNull(intArg()),
        data: nonNull("ImageUpdateInput"),
      },

      // Xxx acces controll ... TODO:
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "imageUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const image = await daoImage.update(ctx.ability, args.id, args.data);

        if (!image)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return image;
      },
    });

    t.nonNull.field("imageDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // Xxx acces controll ... TODO:
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "imageDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const image = await daoImageSetToDelete(ctx.ability, args.id);

        if (!image)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Image deletion failed"
          );

        return { result: true };
      },
    });
  },
});
