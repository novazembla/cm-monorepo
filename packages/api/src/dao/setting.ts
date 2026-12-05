import { type Setting, Prisma } from "../generated/prisma/client.js";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { filteredOutputByBlacklistOrNotFound } from "../utils/index.js";
import { filteredOutputByBlacklist } from "@culturemap/core";
import { getApiConfig } from "../config/index.js";
import type { ApiPrismaClient } from "../db/client.js";
import { getPrismaClient } from "../db/client.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

export type SettingUpdateData = {
  key: string;
  scope: string;
  value: Prisma.InputJsonValue;
};

const settingDeclaration: ModelDeclaration<Setting> = {
  model: "Setting",
  prismaModel: "Setting",
  delegate: (client = getPrismaClient()) => client.setting,
  scalarFields: Object.values(Prisma.SettingScalarFieldEnum),
  privateKeysScope: "all",
};

/** query, count, getById, getFirst, create, update and delete of settings: every call takes the caller's ability */
export const daoSetting = defineModelDao<Setting>(settingDeclaration);

/** the settings of one scope (or any other filter), ordered by key */
export const daoSettingQuery = (
  ability: AppAbility,
  where: Prisma.SettingWhereInput
): Promise<Setting[]> =>
  daoSetting.query(ability, {
    where,
    orderBy: { key: "asc" },
    unbounded: true,
  });

/**
 * The setting stored under a key, or null. The key is unique, so it names one
 * row; the client is optional for callers that work on a client of their own.
 */
export const daoSettingGetByKey = async (
  ability: AppAbility,
  key: string,
  client?: ApiPrismaClient
): Promise<Setting | null> => {
  if (!ability.can("read", "Setting")) throw authorizationRejected();

  const setting: Setting | null = await settingDeclaration
    .delegate(client)
    .findFirst({ where: { key } });

  return filteredOutputByBlacklist(
    setting,
    getApiConfig().db.privateJSONDataKeys.all
  );
};

/** writes one setting, creating it when the key is new; needs the right to create and to update */
export const daoSettingUpsert = async (
  ability: AppAbility,
  key: string,
  createData: Prisma.SettingCreateInput,
  updateData: Prisma.SettingUpdateInput
): Promise<Setting> => {
  if (!ability.can("create", "Setting") || !ability.can("update", "Setting"))
    throw authorizationRejected();

  const setting: Setting = await settingDeclaration.delegate().upsert({
    create: createData,
    update: updateData,
    where: {
      key,
    },
  });

  return filteredOutputByBlacklistOrNotFound(
    setting,
    getApiConfig().db.privateJSONDataKeys.all
  );
};

const defaults = {
  daoSetting,
  daoSettingQuery,
  daoSettingGetByKey,
  daoSettingUpsert,
};

export default defaults;
