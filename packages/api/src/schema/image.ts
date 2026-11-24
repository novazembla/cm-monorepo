import { parseResolveInfo } from "graphql-parse-resolve-info";
import dedent from "dedent";
import httpStatus from "http-status";

import { ApiError, toPublicImageMeta } from "../utils/index.js";
import { requestedPageSize } from "./helpers/index.js";
import {
  daoImage,
  daoImageGetStatusById,
  daoImageSetToDelete,
} from "../dao/index.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { BooleanResult } from "./shared.js";

/**
 * An image as the data layer returns it, or as a parent that includes one
 * holds it. Loose on purpose: every module that has an image names this type.
 */
export type ImageShape = Record<string, any>;

export const Image = builder.objectRef<ImageShape>("Image").implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    nanoid: t.exposeString("nanoid"),
    status: t.exposeInt("status"),
    cropPosition: t.exposeInt("cropPosition"),
    meta: t.field({
      type: "JSON",
      // we want to prune the meta data from some values that are maybe giving somethis away (like server paths)
      // so only expose save attributes
      resolve: (p) => toPublicImageMeta((p as any)?.meta),
    }),
    orderNumber: t.exposeInt("orderNumber"),
    alt: translatedField(t, "alt"),
    credits: translatedField(t, "credits"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
  }),
});

const ImageStatus = builder
  .objectRef<{ id: number; status: number; meta?: unknown }>("ImageStatus")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false }),
      status: t.exposeInt("status", { nullable: false }),
      meta: t.expose("meta", { type: "JSON" }),
    }),
  });

const ImageQueryResult = builder
  .objectRef<{ totalCount?: number; images?: ImageShape[] }>("ImageQueryResult")
  .implement({
    description: dedent`
      List all the available images in the database.     
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      images: t.field({
        type: [Image],
        nullable: { list: true, items: true },
        resolve: (p) => p.images,
      }),
    }),
  });

const ImageUpdateInput = builder.inputType("ImageUpdateInput", {
  fields: (t) => ({
    meta: t.field({ type: "JSON", required: true }),
    ownerId: t.int({ required: true }),
  }),
});

builder.queryFields((t) => ({
  // open to every caller: the data layer returns what the caller may see
  images: t.field({
    type: ImageQueryResult,
    args: {
      taxonomyId: t.arg.int(),
      ...listArgs(t.arg),
    },
    resolve: async (_root, args, ctx, info) => {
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
  }),

  imageRead: t.field({
    type: Image,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // TODO: how to protect individual assets only own or
    authScopes: { permission: "imageRead" },
    resolve: async (_root, args, ctx) => {
      return daoImage.getById(ctx.ability, args.id);
    },
  }),

  imageStatus: t.field({
    type: ImageStatus,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    resolve: async (_root, args, ctx) => {
      const image = await daoImageGetStatusById(ctx.ability, args.id);

      return {
        id: image.id,
        status: image.status,
        meta: toPublicImageMeta(image.meta),
      };
    },
  }),
}));

builder.mutationFields((t) => ({
  imageUpdate: t.field({
    type: Image,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: ImageUpdateInput, required: true }),
    },
    // the data layer decides whether the caller may update this image
    authScopes: { permission: "imageUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      const image = await daoImage.update(ctx.ability, args.id, args.data);

      if (!image)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return image;
    },
  }),

  imageDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete this image
    authScopes: { permission: "imageDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const image = await daoImageSetToDelete(ctx.ability, args.id);

      if (!image)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "Image deletion failed"
        );

      return { result: true };
    },
  }),
}));
