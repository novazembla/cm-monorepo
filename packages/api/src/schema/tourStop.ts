import { parseResolveInfo } from "graphql-parse-resolve-info";
import dedent from "dedent";
import httpStatus from "http-status";
import lodash from "lodash";
import type { TourStop as TourStopRow } from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import {
  daoTourStop,
  daoTourStopRead,
  daoTourStopDelete,
} from "../dao/index.js";

import { builder } from "./builder.js";
import { translatedField } from "./fields.js";
import { Image } from "./image.js";
import { BooleanResult } from "./shared.js";
import { Location } from "./location.js";
import type { LocationShape } from "./location.js";
import { Tour } from "./tour.js";
import type { TourShape } from "./tour.js";

const { pick } = lodash;

/** A tour stop row as the data layer returns it, with what a query included. */
export type TourStopShape = TourStopRow & {
  number?: number | null;
  locationId?: number | null;
  heroImage?: Record<string, unknown> | null;
  images?: Record<string, unknown>[];
  location?: LocationShape | null;
  tour?: TourShape | null;
};

export const TourStop = builder.objectRef<TourStopShape>("TourStop");

TourStop.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    tourId: t.exposeInt("tourId"),
    // the column is named differently, so the row never carries this value
    locationId: t.exposeInt("locationId"),
    number: t.exposeInt("number"),
    location: t.field({ type: Location, resolve: (p) => p.location }),
    title: translatedField(t, "title"),
    teaser: translatedField(t, "teaser"),
    description: translatedField(t, "description"),
    metaDesc: translatedField(t, "metaDesc"),
    heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    images: t.field({
      type: [Image],
      nullable: { list: true, items: true },
      resolve: (p) => p.images,
    }),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    tour: t.field({ type: Tour, resolve: (p) => p.tour }),
  }),
});

builder
  .objectRef<{ totalCount?: number; tourStops?: TourStopShape[] }>(
    "TourStopQueryResult"
  )
  .implement({
    description: dedent`
    List all the available tour stops of the given tour in the database.     
  `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      tourStops: t.field({
        type: [TourStop],
        nullable: { list: true, items: true },
        resolve: (p) => p.tourStops,
      }),
    }),
  });

const TourStopCreateInput = builder.inputType("TourStopCreateInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    tourId: t.int({ required: true }),
    teaser: t.field({ type: "JSON", required: true }),
    description: t.field({ type: "JSON", required: true }),
    metaDesc: t.field({ type: "JSON" }),
    locationId: t.int({ required: true }),
    images: t.field({ type: "JSON" }),
  }),
});

const TourStopUpdateInput = builder.inputType("TourStopUpdateInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    tourId: t.int(),
    teaser: t.field({ type: "JSON", required: true }),
    description: t.field({ type: "JSON", required: true }),
    locationId: t.int({ required: true }),
    metaDesc: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
    images: t.field({ type: "JSON" }),
  }),
});

builder.queryFields((t) => ({
  tourStopRead: t.field({
    type: TourStop,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    authScopes: { permissionOrPublic: "tourReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const pRI = parseResolveInfo(info);

      const fields = new Set(
        Object.keys(pRI?.fieldsByTypeName?.TourStop ?? {})
      );

      // a stop is visible when its tour is visible to the caller
      return daoTourStopRead(ctx.ability, args.id, fields);
    },
  }),
}));

builder.mutationFields((t) => ({
  tourStopCreate: t.field({
    type: TourStop,
    nullable: false,
    args: {
      data: t.arg({ type: TourStopCreateInput, required: true }),
    },
    // the data layer decides whether the caller may change this tour
    authScopes: { permission: "tourUpdateOwn" },
    resolve: async (_root, args, ctx) => {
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
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return tourStop;
    },
  }),

  tourStopUpdate: t.field({
    type: TourStop,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: TourStopUpdateInput, required: true }),
    },
    // the data layer decides whether the caller may change this tour
    authScopes: { permission: "tourUpdateOwn" },
    resolve: async (_root, args, ctx) => {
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
  }),

  tourStopDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete from this tour
    authScopes: { permission: "tourDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const tourStop = await daoTourStopDelete(ctx.ability, args.id);

      if (!tourStop)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "TourStop deletion failed"
        );

      return { result: true };
    },
  }),
}));
