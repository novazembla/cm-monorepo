import { DataImport, Prisma } from "../generated/prisma/client";
import { DataImportStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors";
import { filteredOutputByBlacklistOrNotFound } from "../utils";
import { getApiConfig } from "../config";
import { getPrismaClient } from "../db/client";
import { abilityWhere, andWhere } from "./ability";
import { defineModelDao } from "./model";
import type { ModelDeclaration } from "./model";

const dataImportDeclaration: ModelDeclaration<DataImport> = {
  model: "DataImport",
  prismaModel: "DataImport",
  delegate: (client = getPrismaClient()) => client.dataImport,
  scalarFields: Object.values(Prisma.DataImportScalarFieldEnum),
  privateKeysScope: "all",
  jsonColumns: ["log", "errors", "mapping", "warnings"],
  unchangeable: ["type"],
  owner: { relation: "owner", column: "ownerId" },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of imports: every call takes the caller's ability */
export const daoDataImport = defineModelDao<DataImport>(dataImportDeclaration);

/** the import that waits longest to be processed, or null */
export const daoDataImportNextToProcess = async (
  ability: AppAbility
): Promise<DataImport | null> => {
  const policy = abilityWhere(ability, "read", "DataImport");
  if (policy === null) throw authorizationRejected();

  const dataImport = await dataImportDeclaration.delegate().findFirst({
    where: andWhere({ status: { in: [DataImportStatus.PROCESS] } }, policy),
    orderBy: {
      updatedAt: "asc",
    },
  });

  return dataImport
    ? filteredOutputByBlacklistOrNotFound(
        dataImport,
        getApiConfig().db.privateJSONDataKeys.all
      )
    : null;
};

/** every import that has not been touched since `before`, with its file */
export const daoDataImportQueryExpired = (
  ability: AppAbility,
  before: Date
): Promise<Array<DataImport & { file: { id: number } | null }>> =>
  daoDataImport.query(ability, {
    where: { updatedAt: { lt: before } },
    include: { file: true },
    unbounded: true,
  }) as Promise<any>;

/** deletes every import that has not been touched since `before` */
export const daoDataImportDeleteExpired = async (
  ability: AppAbility,
  before: Date
): Promise<number> => {
  const policy = abilityWhere(ability, "delete", "DataImport");
  if (policy === null) throw authorizationRejected();

  const result = await dataImportDeclaration.delegate().deleteMany({
    where: andWhere({ updatedAt: { lt: before } }, policy),
  });

  return result.count;
};

export const daoDataImportChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> =>
  daoDataImport.changeOwner(ability, oldOwnerId, newOwnerId);

const defaults = {
  daoDataImport,
  daoDataImportNextToProcess,
  daoDataImportQueryExpired,
  daoDataImportDeleteExpired,
  daoDataImportChangeOwner,
};
export default defaults;
