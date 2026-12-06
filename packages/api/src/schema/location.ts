import httpStatus from "http-status";
import type { Location as LocationRow } from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import {
  apiUserCan,
  requestedPageSize,
  selectedFields,
  selectedSubFields,
  singleRecordWhere,
  Owner,
  resolveOwner,
  shareSaved,
  withShareReview,
} from "./helpers/index.js";
import type { OwnerShape } from "./helpers/index.js";
import { getApiConfig } from "../config/index.js";
import { daoLocation } from "../dao/index.js";
import { daoShareLinkSavedLast } from "../dao/shareLink.js";
import { locationSuggestionCreate } from "../services/serviceLocation.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { Image } from "./image.js";
import type { ImageShape } from "./image.js";
import { BooleanResult } from "./shared.js";
import { Event } from "./event.js";
import type { EventShape } from "./event.js";
import { Term } from "./term.js";
import type { TermShape } from "./term.js";

/**
 * A location row as the data layer returns it, with what a query included. Only
 * the columns every row has are required: the suggestion for an event answers
 * an event row through this type.
 */
export type LocationShape = Pick<LocationRow, "id" | "ownerId" | "status"> &
  Partial<LocationRow> & {
    heroImage?: ImageShape | null;
    owner?: OwnerShape | null;
    images?: ImageShape[];
    terms?: TermShape[];
    primaryTerms?: TermShape[];
    events?: EventShape[];
  };

export const Location = builder.objectRef<LocationShape>("Location");

Location.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    title: translatedField(t, "title"),
    slug: translatedField(t, "slug"),
    description: translatedField(t, "description"),
    metaDesc: translatedField(t, "metaDesc"),
    offers: translatedField(t, "offers"),
    accessibilityInformation: translatedField(t, "accessibilityInformation"),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    owner: t.field({
      type: Owner,
      resolve: (p, _args, ctx) => resolveOwner("Location", p, ctx),
    }),
    status: t.exposeInt("status", { nullable: false }),
    visibleFrom: t.expose("visibleFrom", { type: "DateTime" }),
    visibleFromTime: t.expose("visibleFromTime", { type: "DateTime" }),
    visibleUntil: t.expose("visibleUntil", { type: "DateTime" }),
    visibleUntilTime: t.expose("visibleUntilTime", { type: "DateTime" }),
    address: t.expose("address", { type: "JSON" }),
    contactInfo: t.expose("contactInfo", { type: "JSON" }),
    geoCodingInfo: t.expose("geoCodingInfo", { type: "JSON" }),
    socialMedia: t.expose("socialMedia", { type: "JSON" }),
    meta: t.field({
      type: "JSON",
      resolve: (p, _args, ctx) => {
        if (!apiUserCan(ctx, "locationReadOwn")) return null;
        return (p as { meta?: unknown } | null | undefined)?.meta;
      },
    }),
    eventLocationId: t.exposeInt("eventLocationId"),
    agency: t.exposeString("agency"),
    heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    images: t.field({
      type: [Image],
      nullable: { list: true, items: true },
      resolve: (p) => p.images,
    }),
    terms: t.field({
      type: [Term],
      nullable: { list: true, items: true },
      resolve: (p) => p.terms,
    }),
    primaryTerms: t.field({
      type: [Term],
      nullable: { list: true, items: true },
      resolve: (p) => p.primaryTerms,
    }),
    events: t.field({
      type: [Event],
      nullable: { list: true, items: true },
      resolve: (p) => p.events,
    }),
    lat: t.exposeFloat("lat"),
    lng: t.exposeFloat("lng"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    lastSavedByShareLink: t.boolean({
      description:
        "Whether the last change came through an edit link. Null for callers who cannot manage links.",
      resolve: (p, _args, ctx) =>
        apiUserCan(ctx, "locationUpdate")
          ? daoShareLinkSavedLast("Location", p.id, p.updatedAt)
          : null,
    }),
  }),
});

const LocationQueryResult = builder
  .objectRef<{ totalCount?: number; locations?: LocationShape[] }>(
    "LocationQueryResult"
  )
  .implement({
    description: "Query all the locations in the database.",
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      locations: t.field({
        type: [Location],
        nullable: { list: true, items: true },
        resolve: (p) => p.locations,
      }),
    }),
  });

const LocationIDsQueryResult = builder
  .objectRef<{ ids: number[] }>("LocationIDsQueryResult")
  .implement({
    description: "Query the ids of all the locations in the database.",
    fields: (t) => ({
      ids: t.field({
        type: ["Int"],
        nullable: { list: true, items: true },
        resolve: (p) => p.ids,
      }),
    }),
  });

const LocationUpsertInput = builder.inputType("LocationUpsertInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    status: t.int({ required: true }),
    metaDesc: t.field({ type: "JSON" }),
    description: t.field({ type: "JSON" }),
    address: t.field({ type: "JSON" }),
    geoCodingInfo: t.field({ type: "JSON" }),
    contactInfo: t.field({ type: "JSON" }),
    accessibilityInformation: t.field({ type: "JSON" }),
    socialMedia: t.field({ type: "JSON" }),
    offers: t.field({ type: "JSON" }),
    eventLocationId: t.int(),
    agency: t.string(),
    owner: t.field({ type: "JSON" }),
    lat: t.float(),
    lng: t.float(),
    terms: t.field({ type: "JSON" }),
    primaryTerms: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
    images: t.field({ type: "JSON" }),
  }),
});

const LocationSuggestionInput = builder.inputType("LocationSuggestionInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    description: t.field({ type: "JSON", required: true }),
    meta: t.field({ type: "JSON", required: true }),
    address: t.field({ type: "JSON", required: true }),
    contactInfo: t.field({ type: "JSON" }),
    socialMedia: t.field({ type: "JSON" }),
    offers: t.field({ type: "JSON" }),
    terms: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
  }),
});

builder.queryFields((t) => ({
  locations: t.field({
    type: LocationQueryResult,
    args: listArgs(t.arg),
    authScopes: { permissionOrPublic: "locationReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const selected = selectedFields(info);

      let totalCount: number | undefined;
      let locations: LocationShape[] | undefined;

      if (selected.has("totalCount")) {
        totalCount = await daoLocation.count(ctx.ability, args.where);

        if (totalCount === 0)
          return {
            totalCount,
            locations: [],
          };
      }

      if (selected.has("locations")) {
        const fields =
          selectedSubFields(info, "locations") ?? new Set<string>();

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
  }),

  locationIds: t.field({
    type: LocationIDsQueryResult,
    args: {
      where: t.arg({ type: "JSON" }),
    },
    authScopes: { permissionOrPublic: "locationReadOwn" },
    resolve: async (_root, args, ctx) => {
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
  }),

  location: t.field({
    type: Location,
    nullable: false,
    args: {
      slug: t.arg.string(),
      id: t.arg.int(),
    },
    authScopes: { permissionOrPublic: "locationReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const where = singleRecordWhere(args);

      const fields = selectedFields(info);

      return daoLocation.getFirst(ctx.ability, where, {
        include: daoLocation.includeFor("single", ctx.ability, fields),
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  suggestion: t.field({
    type: Location,
    nullable: false,
    args: {
      data: t.arg({ type: LocationSuggestionInput, required: true }),
    },
    resolve: async (_root, args) => {
      const location = await locationSuggestionCreate(args.data);

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return location;
    },
  }),

  locationCreate: t.field({
    type: Location,
    nullable: false,
    args: {
      data: t.arg({ type: LocationUpsertInput, required: true }),
    },
    authScopes: { permission: "locationCreate" },
    resolve: async (_root, args, ctx) => {
      const location = await daoLocation.create(ctx.ability, args.data);

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return location;
    },
  }),

  locationUpdate: t.field({
    type: Location,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: LocationUpsertInput, required: true }),
    },
    // the data layer decides whether the caller may update this location
    authScopes: { permission: "locationUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      const location = await daoLocation.update(
        ctx.ability,
        args.id,
        withShareReview(ctx, args.data)
      );

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      await shareSaved(ctx);

      return location;
    },
  }),

  locationDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete this location
    authScopes: { permission: "locationDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const location = await daoLocation.delete(ctx.ability, args.id);

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
