import httpStatus from "http-status";
import type { Page as PageRow } from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import {
  requestedPageSize,
  selectedFields,
  selectedSubFields,
  singleRecordWhere,
  Owner,
  resolveOwner,
} from "./helpers/index.js";
import type { OwnerShape } from "./helpers/index.js";
import { daoPage } from "../dao/index.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { Image } from "./image.js";
import type { ImageShape } from "./image.js";
import { BooleanResult } from "./shared.js";

/** A page row as the data layer returns it, with what a query included. */
export type PageShape = PageRow & {
  heroImage?: ImageShape | null;
  owner?: OwnerShape | null;
};

export const Page = builder.objectRef<PageShape>("Page");

Page.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    title: translatedField(t, "title"),
    slug: translatedField(t, "slug"),
    intro: translatedField(t, "intro"),
    content: translatedField(t, "content"),
    metaDesc: translatedField(t, "metaDesc"),
    fullText: t.exposeString("fullText"),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    owner: t.field({
      type: Owner,
      resolve: (p, _args, ctx) => resolveOwner("Page", p, ctx),
    }),
    status: t.exposeInt("status", { nullable: false }),
    heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
  }),
});

const PageQueryResult = builder
  .objectRef<{ totalCount?: number; pages?: PageShape[] }>("PageQueryResult")
  .implement({
    description: "List all the pages in the database.",
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      pages: t.field({
        type: [Page],
        nullable: { list: true, items: true },
        resolve: (p) => p.pages,
      }),
    }),
  });

const PageUpsertInput = builder.inputType("PageUpsertInput", {
  fields: (t) => ({
    title: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    heroImage: t.field({ type: "JSON" }),
    intro: t.field({ type: "JSON", required: true }),
    content: t.field({ type: "JSON", required: true }),
    metaDesc: t.field({ type: "JSON" }),
    owner: t.field({ type: "JSON", required: true }),
    status: t.int({ required: true }),
  }),
});

builder.queryFields((t) => ({
  pages: t.field({
    type: PageQueryResult,
    args: listArgs(t.arg),
    authScopes: { permissionOrPublic: "pageReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const selected = selectedFields(info);

      let totalCount: number | undefined;
      let pages: PageShape[] | undefined;

      if (selected.has("totalCount")) {
        totalCount = await daoPage.count(ctx.ability, args.where ?? {});

        if (totalCount === 0)
          return {
            totalCount,
            pages: [],
          };
      }

      if (selected.has("pages")) {
        const fields = selectedSubFields(info, "pages") ?? new Set<string>();

        pages = await daoPage.query(ctx.ability, {
          where: args.where ?? {},
          include: daoPage.includeFor("list", ctx.ability, fields),
          orderBy: args.orderBy,
          pageIndex: args.pageIndex as number,
          pageSize: requestedPageSize(args, info) as number,
        });
      }

      return {
        totalCount,
        pages,
      };
    },
  }),

  page: t.field({
    type: Page,
    nullable: false,
    args: {
      slug: t.arg.string(),
      id: t.arg.int(),
    },
    authScopes: { permissionOrPublic: "pageReadOwn" },
    resolve: async (_root, args, ctx, info) => {
      const where = singleRecordWhere(args);

      const fields = selectedFields(info);

      return daoPage.getFirst(ctx.ability, where, {
        include: daoPage.includeFor("single", ctx.ability, fields),
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  pageCreate: t.field({
    type: Page,
    nullable: false,
    args: {
      data: t.arg({ type: PageUpsertInput, required: true }),
    },
    authScopes: { permission: "pageCreate" },
    resolve: async (_root, args, ctx) => {
      const page = await daoPage.create(ctx.ability, args.data);

      if (!page)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return page;
    },
  }),

  pageUpdate: t.field({
    type: Page,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: PageUpsertInput, required: true }),
    },
    // the data layer decides whether the caller may update this page
    authScopes: { permission: "pageUpdateOwn" },
    resolve: async (_root, args, ctx) => {
      const page = await daoPage.update(ctx.ability, args.id, args.data);

      if (!page)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return page;
    },
  }),

  pageDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    // the data layer decides whether the caller may delete this page
    authScopes: { permission: "pageDeleteOwn" },
    resolve: async (_root, args, ctx) => {
      const page = await daoPage.delete(ctx.ability, args.id);

      if (!page)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
