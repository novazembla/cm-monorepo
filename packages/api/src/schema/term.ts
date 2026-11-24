import { parseResolveInfo } from "graphql-parse-resolve-info";
import dedent from "dedent";
import httpStatus from "http-status";
import lodash from "lodash";
import type {
  Taxonomy as TaxonomyRow,
  Term as TermRow,
} from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import { requestedPageSize } from "./helpers/index.js";
import { daoTerm } from "../dao/index.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { BooleanResult } from "./shared.js";
import { Taxonomy } from "./taxonomy.js";

const { pick } = lodash;

/** A term row as the data layer returns it, with what a query included. */
export type TermShape = TermRow & {
  _count?: unknown;
  taxonomy?: TaxonomyRow | null;
};

export const Term = builder.objectRef<TermShape>("Term").implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    taxonomyId: t.exposeInt("taxonomyId", { nullable: false }),
    name: translatedField(t, "name"),
    _count: t.field({ type: "JSON", resolve: (p) => p._count }),
    slug: translatedField(t, "slug"),
    iconKey: t.exposeString("iconKey"),
    berlinDeKey: t.exposeString("berlinDeKey"),
    hasReducedVisibility: t.exposeBoolean("hasReducedVisibility"),
    color: t.exposeString("color"),
    colorDark: t.exposeString("colorDark"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    taxonomy: t.field({ type: Taxonomy, resolve: (p) => p.taxonomy }),
  }),
});

const TermQueryResult = builder
  .objectRef<{ totalCount?: number; terms?: TermShape[] }>("TermQueryResult")
  .implement({
    description: dedent`
      List all the available terms of the given taxonomy in the database.     
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      terms: t.field({
        type: [Term],
        nullable: { list: true, items: true },
        resolve: (p) => p.terms,
      }),
    }),
  });

const TermCreateInput = builder.inputType("TermCreateInput", {
  fields: (t) => ({
    name: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    taxonomyId: t.int({ required: true }),
    hasReducedVisibility: t.boolean({ required: true }),
    iconKey: t.string(),
    berlinDeKey: t.string(),
    color: t.string(),
    colorDark: t.string(),
  }),
});

const TermUpdateInput = builder.inputType("TermUpdateInput", {
  fields: (t) => ({
    name: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    hasReducedVisibility: t.boolean(),
    iconKey: t.string(),
    berlinDeKey: t.string(),
    color: t.string(),
    colorDark: t.string(),
  }),
});

builder.queryFields((t) => ({
  terms: t.field({
    type: TermQueryResult,
    args: {
      taxonomyId: t.arg.int({ required: true }),
      ...listArgs(t.arg),
    },
    resolve: async (_root, args, ctx, info) => {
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
  }),

  term: t.field({
    type: Term,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    resolve: async (_root, args, ctx, info) => {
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
  }),
}));

builder.mutationFields((t) => ({
  termCreate: t.field({
    type: Term,
    nullable: false,
    args: {
      data: t.arg({ type: TermCreateInput, required: true }),
    },
    authScopes: { permission: "taxCreate" },
    resolve: async (_root, args, ctx) => {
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
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return term;
    },
  }),

  termUpdate: t.field({
    type: Term,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: TermUpdateInput, required: true }),
    },
    authScopes: { permission: "taxUpdate" },
    resolve: async (_root, args, ctx) => {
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
  }),

  termDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    authScopes: { permission: "taxDelete" },
    resolve: async (_root, args, ctx) => {
      const term = await daoTerm.delete(ctx.ability, args.id);

      if (!term)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "Term deletion failed"
        );

      return { result: true };
    },
  }),
}));
