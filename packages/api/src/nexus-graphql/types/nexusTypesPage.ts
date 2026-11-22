/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";
import type { Prisma } from "@prisma/client";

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

import { authorizeApiUser, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE, getApiConfig } from "../../config";

import { daoPage, daoSharedMapTranslatedColumnsInRowToJson } from "../../dao";
import { abilityWhere, isUnrestricted } from "../../dao/ability";

export const Page = objectType({
  name: "Page",
  definition(t) {
    t.nonNull.int("id");

    t.json("title", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "title"),
    });

    t.json("slug", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "slug"),
    });
    t.json("intro", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "intro"),
    });

    t.json("content", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "content"),
    });

    t.json("metaDesc", {
      resolve: (...[p]) =>
        daoSharedMapTranslatedColumnsInRowToJson(p, "metaDesc"),
    });

    t.string("fullText");
    t.nonNull.int("ownerId");
    t.nonNull.int("status");

    t.field("heroImage", {
      type: "Image",
    });
    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const PageQueryResult = objectType({
  name: "PageQueryResult",
  description: dedent`
    List all the pages in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("pages", {
      type: list("Page"),
    });
  },
});

export const PageQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("pages", {
      type: PageQueryResult,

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

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "pageReadOwn", true),

      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);
        const resultFields = pRI?.fieldsByTypeName?.PageQueryResult as any;

        let totalCount;
        let pages;

        if (resultFields?.totalCount) {
          totalCount = await daoPage.count(ctx.ability, args.where ?? {});

          if (totalCount === 0)
            return {
              totalCount,
              pages: [],
            };
        }

        if (resultFields?.pages) {
          const fields = new Set(
            Object.keys(resultFields.pages.fieldsByTypeName?.Page ?? {})
          );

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
    });

    t.nonNull.field("page", {
      type: "Page",

      args: {
        slug: stringArg(),
        id: intArg(),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "pageReadOwn", true),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const config = getApiConfig();
        const pRI = parseResolveInfo(info);

        const where: Prisma.PageWhereInput[] = [];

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

        // without id and slug only a caller who sees every page gets "not found"
        const readWhere = abilityWhere(ctx.ability, "read", "Page");
        if (where.length === 0 && readWhere && isUnrestricted(readWhere))
          throw new ApiError(httpStatus.NOT_FOUND, "Not found");

        const fields = new Set(Object.keys(pRI?.fieldsByTypeName?.Page ?? {}));

        return daoPage.getFirst(
          ctx.ability,
          where.length > 1 ? { AND: where } : where.shift() ?? {},
          { include: daoPage.includeFor("single", ctx.ability, fields) }
        );
      },
    });
  },
});

export const PageCreateInput = inputObjectType({
  name: "PageUpsertInput",
  definition(t) {
    t.nonNull.json("title");
    t.nonNull.json("slug");
    t.json("heroImage");
    t.nonNull.json("intro");
    t.nonNull.json("content");
    t.json("metaDesc");
    t.nonNull.json("owner");
    t.nonNull.int("status");
  },
});

export const PageMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("pageCreate", {
      type: "Page",

      args: {
        data: nonNull("PageUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "pageCreate"),

      async resolve(...[, args, ctx]) {
        const page = await daoPage.create(ctx.ability, args.data);

        if (!page)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return page;
      },
    });

    t.nonNull.field("pageUpdate", {
      type: "Page",

      args: {
        id: nonNull(intArg()),
        data: nonNull("PageUpsertInput"),
      },

      // the data layer decides whether the caller may update this page
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "pageUpdateOwn"),

      async resolve(...[, args, ctx]) {
        const page = await daoPage.update(ctx.ability, args.id, args.data);

        if (!page)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return page;
      },
    });

    t.nonNull.field("pageDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      // the data layer decides whether the caller may delete this page
      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "pageDeleteOwn"),

      async resolve(...[, args, ctx]) {
        const page = await daoPage.delete(ctx.ability, args.id);

        if (!page)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
