import httpStatus from "http-status";
import type {
  Event as EventRow,
  EventDate as EventDateRow,
} from "../generated/prisma/client.js";

import { ApiError, isObject } from "../utils/index.js";
import { authorizationRejected } from "../errors/index.js";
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
import {
  daoEvent,
  daoEventCurrentWhere,
  parseEventPlaceInput,
} from "../dao/index.js";
import { readShape } from "../dao/ability.js";
import { daoShareLinkSavedLast } from "../dao/shareLink.js";
import {
  eventCreate,
  eventDuplicate,
  eventSuggestionCreate,
  eventUpdate,
} from "../services/serviceEvent.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { Image } from "./image.js";
import type { ImageShape } from "./image.js";
import { BooleanResult } from "./shared.js";
import { Location } from "./location.js";
import type { LocationShape } from "./location.js";
import { Term } from "./term.js";
import type { TermShape } from "./term.js";

/**
 * An event date row. The table has no timestamps of its own: the type answers
 * those of its event, because the dates are written with the event.
 */
export type EventDateShape = EventDateRow & {
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

/** An event row as the data layer returns it, with what a query included. */
export type EventShape = EventRow & {
  dates?: EventDateShape[];
  terms?: TermShape[];
  primaryTerms?: TermShape[];
  placeTerms?: TermShape[];
  locations?: LocationShape[];
  heroImage?: ImageShape | null;
  images?: ImageShape[];
  owner?: OwnerShape | null;
};

export const EventDate = builder
  .objectRef<EventDateShape>("EventDate")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false }),
      date: t.expose("date", { type: "DateTime" }),
      begin: t.expose("begin", { type: "DateTime" }),
      end: t.expose("end", { type: "DateTime" }),
      createdAt: t.expose("createdAt", { type: "DateTime" }),
      updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    }),
  });

export const Event = builder.objectRef<EventShape>("Event");

Event.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    title: translatedField(t, "title"),
    slug: translatedField(t, "slug"),
    description: translatedField(t, "description"),
    metaDesc: translatedField(t, "metaDesc"),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    owner: t.field({
      type: Owner,
      resolve: (p, _args, ctx) => resolveOwner("Event", p, ctx),
    }),
    status: t.exposeInt("status", { nullable: false }),
    meta: t.field({
      type: "JSON",
      // the contact data of a suggestion's submitter stays with callers who
      // have `eventReadOwn` (contributors have it); anyone else gets the rest
      // of `meta` without it
      resolve: (p, _args, ctx) => {
        const meta = (p as { meta?: unknown } | null | undefined)?.meta;

        if (apiUserCan(ctx, "eventReadOwn") || !isObject(meta)) return meta;

        return Object.fromEntries(
          Object.entries(meta).filter(
            ([key]) =>
              !key.startsWith("suggestionSubmitters") &&
              key !== "suggestionComments"
          )
        );
      },
    }),
    socialMedia: t.expose("socialMedia", { type: "JSON" }),
    isFree: t.exposeBoolean("isFree"),
    ticketFee: t.exposeString("ticketFee", { nullable: false }),
    isImported: t.exposeBoolean("isImported"),
    dates: t.field({
      type: [EventDate],
      nullable: { list: true, items: true },
      resolve: (p) =>
        p.dates?.map((date) => ({
          ...date,
          createdAt: date.createdAt ?? p.createdAt,
          updatedAt: date.updatedAt ?? p.updatedAt,
        })),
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
    placeTerms: t.field({
      type: [Term],
      nullable: { list: true, items: true },
      resolve: (p) => p.placeTerms,
    }),
    locations: t.field({
      type: [Location],
      nullable: { list: true, items: true },
      resolve: (p) => p.locations,
    }),
    heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    images: t.field({
      type: [Image],
      nullable: { list: true, items: true },
      resolve: (p) => p.images,
    }),
    address: t.exposeString("address"),
    fullAddress: t.expose("fullAddress", { type: "JSON" }),
    directions: t.exposeString("directions", { nullable: true }),
    hasOwnPlace: t.exposeBoolean("hasOwnPlace"),
    lat: t.exposeFloat("lat"),
    lng: t.exposeFloat("lng"),
    organiser: t.exposeString("organiser"),
    firstEventDate: t.expose("firstEventDate", { type: "DateTime" }),
    lastEventDate: t.expose("lastEventDate", { type: "DateTime" }),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    lastSavedByShareLink: t.boolean({
      description:
        "Whether the last change came through an edit link. Null for callers who cannot manage links.",
      resolve: (p, _args, ctx) =>
        apiUserCan(ctx, "eventUpdate")
          ? daoShareLinkSavedLast("Event", p.id, p.updatedAt)
          : null,
    }),
  }),
});

const EventQueryResult = builder
  .objectRef<{ totalCount?: number; events?: EventShape[] }>("EventQueryResult")
  .implement({
    description: "List all the events in the database.",
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      events: t.field({
        type: [Event],
        nullable: { list: true, items: true },
        resolve: (p) => p.events,
      }),
    }),
  });

const EventUpsertInput = builder.inputType("EventUpsertInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    status: t.int({ required: true }),
    isFree: t.boolean({ required: true }),
    ticketFee: t.string({ required: true }),
    isImported: t.boolean(),
    address: t.string(),
    fullAddress: t.field({ type: "JSON" }),
    directions: t.string(),
    hasOwnPlace: t.boolean(),
    lat: t.float(),
    lng: t.float(),
    organiser: t.string({ required: true }),
    description: t.field({ type: "JSON" }),
    metaDesc: t.field({ type: "JSON" }),
    owner: t.field({ type: "JSON" }),
    terms: t.field({ type: "JSON" }),
    primaryTerms: t.field({ type: "JSON" }),
    placeTerms: t.field({ type: "JSON" }),
    dates: t.field({ type: "JSON" }),
    locations: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
    images: t.field({ type: "JSON" }),
    socialMedia: t.field({ type: "JSON" }),
  }),
});

const EventSuggestionInput = builder.inputType("EventSuggestionInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    description: t.field({ type: "JSON", required: true }),
    fullAddress: t.field({ type: "JSON", required: true }),
    directions: t.string(),
    organiser: t.string({ required: true }),
    isFree: t.boolean({ required: true }),
    ticketFee: t.string({ required: true }),
    meta: t.field({ type: "JSON" }),
    terms: t.field({ type: "JSON" }),
    heroImage: t.field({ type: "JSON" }),
    dates: t.field({ type: "JSON" }),
    socialMedia: t.field({ type: "JSON" }),
  }),
});

builder.queryFields((t) => ({
  events: t.field({
    type: EventQueryResult,
    args: listArgs(t.arg),
    authScopes: { permissionOrPublic: "eventReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const selected = selectedFields(info);

      let totalCount: number | undefined;
      let events: EventShape[] | undefined;

      // The public sees an event until its last day is over in Berlin, like the
      // map and quick search. One condition serves the count and the rows. The
      // client's own keys stay at the top level, so the read rules still drop a
      // `status` the client sends; its `AND` is kept inside ours. A `where` that
      // is no object goes on unchanged, so the filter check still refuses it.
      const clientWhere = args.where ?? {};
      const mergeable =
        typeof clientWhere === "object" && !Array.isArray(clientWhere);
      const { AND: clientAnd, ...clientRest } = (
        mergeable ? clientWhere : {}
      ) as Record<string, unknown>;
      const where =
        mergeable && readShape(ctx.ability, "Event").publishedOnly
          ? {
              ...clientRest,
              AND: [...[clientAnd ?? []].flat(), daoEventCurrentWhere()],
            }
          : args.where;

      if (selected.has("totalCount")) {
        totalCount = await daoEvent.count(ctx.ability, where);

        if (totalCount === 0)
          return {
            totalCount,
            events: [],
          };
      }

      if (selected.has("events")) {
        const fields = selectedSubFields(info, "events") ?? new Set<string>();

        events = await daoEvent.query(ctx.ability, {
          where,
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
  }),

  event: t.field({
    type: Event,
    nullable: false,
    args: {
      slug: t.arg.string(),
      id: t.arg.int(),
    },
    authScopes: { permissionOrPublic: "eventReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const where = singleRecordWhere(args);

      const fields = selectedFields(info);

      return daoEvent.getFirst(ctx.ability, where, {
        include: daoEvent.includeFor("single", ctx.ability, fields),
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  eventSuggestion: t.field({
    type: Event,
    nullable: false,
    args: {
      data: t.arg({ type: EventSuggestionInput, required: true }),
    },
    resolve: async (_root, args) => {
      const event = await eventSuggestionCreate(args.data);

      if (!event)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return event;
    },
  }),

  eventCreate: t.field({
    type: Event,
    nullable: false,
    args: {
      data: t.arg({ type: EventUpsertInput, required: true }),
    },
    authScopes: { permission: "eventCreate" },
    resolve: async (_root, args, ctx) => {
      parseEventPlaceInput(args.data, "upsert");

      const event = await eventCreate(ctx.ability, {
        ...args.data,
        address: args.data.address ?? undefined,
        fullAddress:
          args.data.fullAddress === null ? {} : args.data.fullAddress,
      });

      if (!event)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return event;
    },
  }),

  eventUpdate: t.field({
    type: Event,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: EventUpsertInput, required: true }),
    },
    // the data layer decides whether the caller may update this event
    authScopes: { permission: "eventUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      parseEventPlaceInput(args.data, "upsert");

      const event = await eventUpdate(ctx.ability, args.id, {
        ...withShareReview(ctx, args.data),
        address: args.data.address ?? undefined,
        fullAddress:
          args.data.fullAddress === null ? {} : args.data.fullAddress,
      });

      if (!event)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      await shareSaved(ctx);

      return event;
    },
  }),

  eventDuplicate: t.field({
    type: Event,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may update this event
    authScopes: { permission: "eventUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      if (!ctx.apiUser) throw authorizationRejected();

      const event = await eventDuplicate(ctx.ability, ctx.apiUser.id, args.id);

      if (!event)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return event;
    },
  }),

  eventDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete this event
    authScopes: { permission: "eventDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const event = await daoEvent.delete(ctx.ability, args.id);

      if (!event)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
