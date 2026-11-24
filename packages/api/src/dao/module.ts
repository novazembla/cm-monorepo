import { type Module, Prisma } from "../generated/prisma/client.js";
import type { AppAbility } from "@culturemap/core";

import { getPrismaClient } from "../db/client.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

const moduleDeclaration: ModelDeclaration<Module> = {
  model: "Module",
  prismaModel: "Module",
  delegate: (client = getPrismaClient()) => client.module,
  scalarFields: Object.values(Prisma.ModuleScalarFieldEnum),
  privateKeysScope: "all",
};

/** the modules are read only: query, count, getById and getFirst, every call takes the caller's ability */
export const daoModule = defineModelDao<Module>(moduleDeclaration);

export const daoModuleQueryAll = (ability: AppAbility): Promise<Module[]> =>
  daoModule.query(ability, { unbounded: true });

/** the first module that matches, with the asked relations, or null */
export const daoModuleGetWithTaxonomiesByKey = async (
  ability: AppAbility,
  where: Prisma.ModuleWhereInput,
  include?: Prisma.ModuleInclude
): Promise<Module | null> =>
  (await daoModule.query(ability, { where, include, pageSize: 1 }))[0] ?? null;

const defaults = {
  daoModule,
  daoModuleQueryAll,
  daoModuleGetWithTaxonomiesByKey,
};

export default defaults;
