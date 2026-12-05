import { filteredOutputByWhitelist } from "@culturemap/core";
import type { Module as ModuleRow } from "../generated/prisma/client.js";

import {
  daoModuleQueryAll,
  daoModuleGetWithTaxonomiesByKey,
  daoSharedGetTranslatedSelectColumns,
} from "../dao/index.js";

import { builder } from "./builder.js";
import { Taxonomy } from "./taxonomy.js";
import type { TaxonomyShape } from "./taxonomy.js";

// TODO this white listing of keys is rather annoying,
const FIELD_KEYS_SETTING = [
  "id",
  "key",
  "withTaxonomies",
  "createdAt",
  "updatedAt",
];

/** A module row as the data layer returns it. */
export type ModuleShape = ModuleRow;

export const Module = builder.objectRef<ModuleShape>("Module").implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    key: t.exposeString("key"),
    name: t.expose("name", { type: "JSON" }),
    withTaxonomies: t.exposeBoolean("withTaxonomies"),
  }),
});

builder.queryFields((t) => ({
  modules: t.field({
    type: [Module],
    nullable: { list: true, items: true },
    resolve: async (_root, _args, ctx) => {
      const modules = await daoModuleQueryAll(ctx.ability);

      return filteredOutputByWhitelist(modules, FIELD_KEYS_SETTING, ["name"]);
    },
  }),

  moduleTaxonomies: t.field({
    type: [Taxonomy],
    nullable: { list: true, items: true },
    args: {
      key: t.arg.string({ required: true }),
    },
    resolve: async (_root, args, ctx) => {
      // V2, you can't really sort JSON fields
      const module = await daoModuleGetWithTaxonomiesByKey(
        ctx.ability,
        {
          key: args.key,
        },
        {
          taxonomies: {
            orderBy: [{ fullText: "asc" }, { id: "asc" }],
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              collectPrimaryTerm: true,
              isRequired: true,
              hasColor: true,
              terms: {
                orderBy: [{ fullText: "asc" }, { id: "asc" }],
                select: {
                  id: true,
                  ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
                },
              },
            },
          },
        }
      );

      const taxonomies = (module as { taxonomies?: TaxonomyShape[] } | null)
        ?.taxonomies;
      if (!taxonomies) return null;

      return taxonomies;
    },
  }),
}));
