import httpStatus from "http-status";
import type {
  Taxonomy as TaxonomyRow,
  Term as TermRow,
} from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import {
  requestedPageSize,
  selectedFields,
  selectedSubFields,
} from "./helpers/index.js";
import { daoTaxonomy } from "../dao/index.js";

import { builder } from "./builder.js";
import { listArgs, translatedField } from "./fields.js";
import { BooleanResult } from "./shared.js";
import { Module } from "./module.js";
import type { ModuleShape } from "./module.js";
import { Term } from "./term.js";
import { byIdOrder } from "../dao/order.js";

/** A taxonomy row as the data layer returns it, with what a query included. */
export type TaxonomyShape = TaxonomyRow & {
  _count?: { terms?: number };
  terms?: TermRow[];
  modules?: ModuleShape[];
};

export const Taxonomy = builder.objectRef<TaxonomyShape>("Taxonomy");

Taxonomy.implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    name: translatedField(t, "name"),
    slug: translatedField(t, "slug"),
    hasIcons: t.exposeBoolean("hasIcons"),
    hasReducedVisibility: t.exposeBoolean("hasReducedVisibility"),
    hasColor: t.exposeBoolean("hasColor"),
    isRequired: t.exposeBoolean("isRequired"),
    collectPrimaryTerm: t.exposeBoolean("collectPrimaryTerm"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    termCount: t.int({
      resolve: (parent) => parent?._count?.terms ?? 0,
    }),
    terms: t.field({
      type: [Term],
      nullable: { list: true, items: true },
      resolve: (parent) => parent.terms,
    }),
    modules: t.field({
      type: [Module],
      nullable: { list: true, items: true },
      resolve: (parent) => parent.modules,
    }),
  }),
});

const TaxonomyQueryResult = builder
  .objectRef<{ totalCount?: number; taxonomies?: TaxonomyShape[] }>(
    "TaxonomyQueryResult"
  )
  .implement({
    description: "List all the taxonomies in the database.",
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      taxonomies: t.field({
        type: [Taxonomy],
        nullable: { list: true, items: true },
        resolve: (p) => p.taxonomies,
      }),
    }),
  });

const TaxonomyUpsertInput = builder.inputType("TaxonomyUpsertInput", {
  fields: (t) => ({
    name: t.field({ type: "JSON", required: true }),
    slug: t.field({ type: "JSON", required: true }),
    hasIcons: t.boolean({ required: true }),
    hasReducedVisibility: t.boolean({ required: true }),
    hasColor: t.boolean({ required: true }),
    isRequired: t.boolean({ required: true }),
    collectPrimaryTerm: t.boolean({ required: true }),
    modules: t.field({ type: "JSON", required: true }),
  }),
});

builder.queryFields((t) => ({
  taxonomies: t.field({
    type: TaxonomyQueryResult,
    args: listArgs(t.arg),
    resolve: async (_root, args, ctx, info) => {
      const selected = selectedFields(info);

      let totalCount: number | undefined;
      let taxonomies: TaxonomyShape[] | undefined;
      let include = {};
      const taxonomyFields = selectedSubFields(info, "taxonomies");

      if (selected.has("totalCount")) {
        totalCount = await daoTaxonomy.count(ctx.ability, args.where);

        if (totalCount === 0)
          return {
            totalCount,
            taxonomies: [],
          };
      }

      if (taxonomyFields?.has("termCount"))
        include = {
          ...include,
          _count: {
            select: {
              terms: true,
            },
          },
        };

      if (taxonomyFields?.has("terms"))
        include = {
          ...include,
          terms: { orderBy: byIdOrder },
        };

      if (selected.has("taxonomies"))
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
  }),

  taxonomy: t.field({
    type: Taxonomy,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    resolve: async (_root, args, ctx, info) => {
      const selected = selectedFields(info);

      let include = {};

      if (selected.has("modules")) {
        include = {
          ...include,
          modules: { orderBy: byIdOrder },
        };
      }

      const taxonomy = await daoTaxonomy.getFirst(
        ctx.ability,
        {
          id: args.id,
        },
        { include: Object.keys(include).length > 0 ? include : undefined }
      );

      return taxonomy as TaxonomyShape;
    },
  }),
}));

builder.mutationFields((t) => ({
  taxonomyCreate: t.field({
    type: Taxonomy,
    nullable: false,
    args: {
      data: t.arg({ type: TaxonomyUpsertInput, required: true }),
    },
    authScopes: { permission: "taxCreate" },
    resolve: async (_root, args, ctx) => {
      const taxonomy = await daoTaxonomy.create(ctx.ability, args.data);

      if (!taxonomy)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return taxonomy;
    },
  }),

  taxonomyUpdate: t.field({
    type: Taxonomy,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: TaxonomyUpsertInput, required: true }),
    },
    authScopes: { permission: "taxUpdate" },
    resolve: async (_root, args, ctx) => {
      const taxonomy = await daoTaxonomy.update(
        ctx.ability,
        args.id,
        args.data
      );

      if (!taxonomy)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return taxonomy;
    },
  }),

  taxonomyDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    authScopes: { permission: "taxDelete" },
    resolve: async (_root, args, ctx) => {
      const taxonomy = await daoTaxonomy.delete(ctx.ability, args.id);

      if (!taxonomy)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
