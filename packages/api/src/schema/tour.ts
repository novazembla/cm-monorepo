import { parseResolveInfo } from "graphql-parse-resolve-info";
import { PublishStatus } from "@culturemap/core";
import dedent from "dedent";
import httpStatus from "http-status";
import type { Tour as TourRow } from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import {
  apiUserCan,
  requestedPageSize,
  singleRecordWhere,
} from "./helpers/index.js";
import {
  daoTour,
  daoTourGetForStopWork,
  daoTourStopReorder,
} from "../dao/index.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { Image } from "./image.js";
import { Module } from "./module.js";
import type { ModuleShape } from "./module.js";
import { BooleanResult } from "./shared.js";
import { TourStop } from "./tourStop.js";
import type { TourStopShape } from "./tourStop.js";

/** A tour row as the data layer returns it, with what a query included. */
export type TourShape = TourRow & {
  _count?: { tourStops?: number };
  tourStops?: TourStopShape[];
  heroImage?: Record<string, unknown> | null;
  modules?: ModuleShape[];
};

export const Tour = builder.objectRef<TourShape>("Tour");

Tour.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    title: translatedField(t, "title"),
    slug: translatedField(t, "slug"),
    teaser: translatedField(t, "teaser"),
    description: translatedField(t, "description"),
    metaDesc: translatedField(t, "metaDesc"),
    duration: translatedField(t, "duration"),
    distance: translatedField(t, "distance"),
    path: t.field({ type: "JSON", nullable: false, resolve: (p) => p.path }),
    heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    status: t.exposeInt("status", { nullable: false }),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    orderNumber: t.exposeInt("orderNumber"),
    tourStopCount: t.int({
      resolve: (parent, _args, ctx) => {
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
    }),
    tourStops: t.field({
      type: [TourStop],
      nullable: { list: true, items: true },
      resolve: (parent, _args, ctx) => {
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
    }),
    modules: t.field({
      type: [Module],
      nullable: { list: true, items: true },
      resolve: (p) => p.modules,
    }),
  }),
});

const TourQueryResult = builder
  .objectRef<{ totalCount?: number; tours?: TourShape[] }>("TourQueryResult")
  .implement({
    description: dedent`
      List all the tours in the database.     
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      tours: t.field({
        type: [Tour],
        nullable: { list: true, items: true },
        resolve: (p) => p.tours,
      }),
    }),
  });

const TourUpsertInput = builder.inputType("TourUpsertInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    duration: t.field({ type: "JSON", required: true }),
    distance: t.field({ type: "JSON", required: true }),
    teaser: t.field({ type: "JSON", required: true }),
    description: t.field({ type: "JSON", required: true }),
    path: t.field({ type: "JSON", required: true }),
    metaDesc: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
    owner: t.field({ type: "JSON", required: true }),
    status: t.int({ required: true }),
    orderNumber: t.int({ required: true }),
  }),
});

const TourStopOrderInput = builder.inputType("TourStopOrderInput", {
  fields: (t) => ({
    id: t.int(),
    number: t.int(),
  }),
});

builder.queryFields((t) => ({
  // open to every caller: the data layer returns what the caller may see
  tours: t.field({
    type: TourQueryResult,
    args: listArgs(t.arg),
    resolve: async (_root, args, ctx, info) => {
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
  }),

  tour: t.field({
    type: Tour,
    nullable: false,
    args: {
      slug: t.arg.string(),
      id: t.arg.int(),
    },
    authScopes: { permissionOrPublic: "tourReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const pRI = parseResolveInfo(info);

      const where = singleRecordWhere(args);

      const fields = new Set(Object.keys(pRI?.fieldsByTypeName?.Tour ?? {}));

      return daoTour.getFirst(ctx.ability, where, {
        include: daoTour.includeFor("single", ctx.ability, fields),
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  tourCreate: t.field({
    type: Tour,
    nullable: false,
    args: {
      data: t.arg({ type: TourUpsertInput, required: true }),
    },
    authScopes: { permission: "tourCreate" },
    resolve: async (_root, args, ctx) => {
      const tour = await daoTour.create(ctx.ability, args.data);

      if (!tour)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return tour;
    },
  }),

  tourUpdate: t.field({
    type: Tour,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: TourUpsertInput, required: true }),
    },
    // the data layer decides whether the caller may update this tour
    authScopes: { permission: "tourUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      const tour = await daoTour.update(ctx.ability, args.id, args.data);

      if (!tour)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return tour;
    },
  }),

  tourReorderTourStops: t.field({
    type: Tour,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({
        type: [TourStopOrderInput],
        required: { list: true, items: false },
      }),
    },
    // the tour is checked in the resolver, before its stops are touched
    authScopes: { permission: "tourUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      const currentTour = await daoTourGetForStopWork(ctx.ability, args.id);

      if (!currentTour || !Array.isArray(args.data) || args.data.length <= 1)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      const count = await daoTourStopReorder(args.id, args.data);

      if (count !== args.data.length)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return currentTour;
    },
  }),

  tourDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete this tour
    authScopes: { permission: "tourDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const tour = await daoTour.delete(ctx.ability, args.id);

      if (!tour)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
