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
  daoTaxonomy,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../../dao";

export const Taxonomy = objectType({
  name: "Taxonomy",
  definition(t) {
    t.nonNull.int("id");

    t.json("name", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "name"),
    });

    t.json("slug", {
      resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "slug"),
    });

    t.boolean("hasIcons");
    t.boolean("hasReducedVisibility");
    t.boolean("hasColor");
    t.boolean("isRequired");
    t.boolean("collectPrimaryTerm");
    t.date("createdAt");
    t.date("updatedAt");
    t.int("termCount", {
      resolve(...[parent]) {
        return (parent as any)?._count?.terms ?? 0;
      },
    });
    t.field("terms", {
      type: list("Term"),
    });

    t.list.field("modules", {
      type: "Module",
    });
  },
});

export const TaxonomyQueryResult = objectType({
  name: "TaxonomyQueryResult",
  description: dedent`
    List all the taxonomies in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("taxonomies", {
      type: list(Taxonomy),
    });
  },
});

export const TaxonomyQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("taxonomies", {
      type: TaxonomyQueryResult,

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

      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);

        let totalCount;
        let taxonomies;
        let include = {};

        if ((pRI?.fieldsByTypeName?.TaxonomyQueryResult as any)?.totalCount) {
          totalCount = await daoTaxonomy.count(ctx.ability, args.where);

          if (totalCount === 0)
            return {
              totalCount,
              taxonomies: [],
            };
        }

        if (
          (pRI?.fieldsByTypeName?.TaxonomyQueryResult as any)?.taxonomies
            ?.fieldsByTypeName?.Taxonomy?.termCount
        )
          include = {
            ...include,
            _count: {
              select: {
                terms: true,
              },
            },
          };

        if (
          (pRI?.fieldsByTypeName?.TaxonomyQueryResult as any)?.taxonomies
            ?.fieldsByTypeName?.Taxonomy?.terms
        )
          include = {
            ...include,
            terms: true,
          };

        if ((pRI?.fieldsByTypeName?.TaxonomyQueryResult as any)?.taxonomies)
          taxonomies = await daoTaxonomy.query(ctx.ability, {
            where: args.where,
            include: Object.keys(include).length > 0 ? include : undefined,
            orderBy: args.orderBy,
            pageIndex: args.pageIndex as number,
            pageSize: requestedPageSize(args, info) as number,
          });

        return {
          totalCount,
          taxonomies,
        };
      },
    });

    t.nonNull.field("taxonomy", {
      type: "Taxonomy",

      args: {
        id: nonNull(intArg()),
      },

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx, info]) {
        const pRI = parseResolveInfo(info);

        let include = {};

        if ((pRI?.fieldsByTypeName?.Taxonomy as any)?.modules) {
          include = {
            ...include,
            modules: true,
          };
        }

        const taxonomy = await daoTaxonomy.getFirst(
          ctx.ability,
          {
            id: args.id,
          },
          { include: Object.keys(include).length > 0 ? include : undefined }
        );

        return taxonomy;
      },
    });
  },
});

export const TaxonomyUpsertInput = inputObjectType({
  name: "TaxonomyUpsertInput",
  definition(t) {
    t.nonNull.json("name");
    t.nonNull.json("slug");
    t.nonNull.boolean("hasIcons");
    t.nonNull.boolean("hasReducedVisibility");
    t.nonNull.boolean("hasColor");
    t.nonNull.boolean("isRequired");
    t.nonNull.boolean("collectPrimaryTerm");
    t.nonNull.json("modules");
  },
});

export const TaxonomyMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("taxonomyCreate", {
      type: "Taxonomy",

      args: {
        data: nonNull("TaxonomyUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxCreate"),

      async resolve(...[, args, ctx]) {
        const taxonomy = await daoTaxonomy.create(ctx.ability, args.data);

        if (!taxonomy)
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return taxonomy;
      },
    });

    t.nonNull.field("taxonomyUpdate", {
      type: "Taxonomy",

      args: {
        id: nonNull(intArg()),
        data: nonNull("TaxonomyUpsertInput"),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxUpdate"),

      async resolve(...[, args, ctx]) {
        const taxonomy = await daoTaxonomy.update(
          ctx.ability,
          args.id,
          args.data
        );

        if (!taxonomy)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

        return taxonomy;
      },
    });

    t.nonNull.field("taxonomyDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
      },

      authorize: (...[, , ctx]) => authorizeApiUser(ctx, "taxDelete"),

      async resolve(...[, args, ctx]) {
        const taxonomy = await daoTaxonomy.delete(ctx.ability, args.id);

        if (!taxonomy)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
