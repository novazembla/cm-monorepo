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
import lodash from "lodash";

import { ApiError } from "../../utils";

import { GQLJson } from "./nexusTypesShared";

import { authorizeApiUser, requestedPageSize } from "../helpers";

import { DEFAULT_PAGE_SIZE } from "../../config";

import { daoTerm, daoSharedMapTranslatedColumnsInRowToJson } from "../../dao";

const { pick } = lodash;

export const Term = objectType({
  name: "Term",
  definition(t) {
    t.nonNull.int("id");
    t.nonNull.int("taxonomyId");
    t.json("name", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "name"),
    });
    t.json("_count");
    t.json("slug", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "slug"),
    });
    t.string("iconKey");
    t.string("berlinDeKey");
    t.boolean("hasReducedVisibility");
    t.string("color");
    t.string("colorDark");
    t.date("createdAt");
    t.date("updatedAt");
    t.field("taxonomy", {
      type: "Taxonomy",
    });
  },
});

export const TermQueryResult = objectType({
  name: "TermQueryResult",

  description: dedent`
    List all the available terms of the given taxonomy in the database.     
  `,

  definition: (t) => {
    t.int("totalCount");
    t.field("terms", { type: list(Term) });
  },
});

export const TermQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("terms", {
      type: "TermQueryResult",

      args: {
        taxonomyId: nonNull(intArg()),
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
        let terms;

        if ((pRI?.fieldsByTypeName?.TermQueryResult as any)?.totalCount) {
          totalCount = await daoTerm.count(ctx.ability, {
            ...args.where,
            taxonomyId: args.taxonomyId,
          });

          if (totalCount === 0)
            return {
              totalCount,
              terms: [],
            };
        }

        if ((pRI?.fieldsByTypeName?.TermQueryResult as any)?.terms)
          terms = await daoTerm.query(ctx.ability, {
            where: { ...args.where, taxonomyId: args.taxonomyId },
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });

        return {
          totalCount,
          terms,
        };
      },
    });

    t.nonNull.field("term", {
      type: "Term",

      args: {
        id: nonNull(intArg()),
      },

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);

        let include = {};

        if ((pRI?.fieldsByTypeName?.Term as any)?.taxonomy) {
          include = {
            taxonomy: true,
          };
        }

        const term = await daoTerm.getFirst(
          ctx.ability,
          { id: args.id },
          { include }
        );

        if (!term) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

        return term;
      },
    });
  },
});

export const TermCreateInput = inputObjectType({
  name: "TermCreateInput",
  definition(t) {
    t.nonNull.json("name");
    t.nonNull.json("slug");
    t.nonNull.int("taxonomyId");
    t.nonNull.boolean("hasReducedVisibility");
    t.string("iconKey");
    t.string("berlinDeKey");
    t.string("color");
    t.string("colorDark");
  },
});

export const TermUpdateInput = inputObjectType({
  name: "TermUpdateInput",
  definition(t) {
    t.nonNull.json("name");
    t.nonNull.json("slug");
    t.boolean("hasReducedVisibility");
    t.string("iconKey");
    t.string("berlinDeKey");
    t.string("color");
    t.string("colorDark");
  },
});

export const TermMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("termCreate", {
      type: "Term",

      args: {
        data: nonNull("TermCreateInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxCreate"),

      async resolve(...[, args, ctx]) {
        const term = await daoTerm.create(ctx.ability, {
          ...(pick(args.data, [
            "name",
            "slug",
            "color",
            "colorDark",
            "hasReducedVisibility",
            "iconKey",
            "berlinDeKey",
          ]) as any),
          taxonomy: {
            connect: { id: args.data.taxonomyId },
          },
        });

        if (!term)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return term;
      },
    });

    t.nonNull.field("termUpdate", {
      type: "Term",

      args: {
        id: nonNull(intArg()),
        data: nonNull("TermUpdateInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxUpdate"),

      async resolve(...[, args, ctx]) {
        const term = await daoTerm.update(ctx.ability, args.id, {
          ...(pick(args.data, [
            "name",
            "slug",
            "color",
            "colorDark",
            "hasReducedVisibility",
            "iconKey",
            "berlinDeKey",
          ]) as any),
        });

        if (!term)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return term;
      },
    });

    t.nonNull.field("termDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxDelete"),

      async resolve(...[, args, ctx]) {
        const term = await daoTerm.delete(ctx.ability, args.id);

        if (!term)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Term deletion failed"
          );

        return { result: true };
      },
    });
  },
});
