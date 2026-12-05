import { type DataImport, Prisma } from "../generated/prisma/client.js";
import { DataImportStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { filteredOutputByBlacklistOrNotFound } from "../utils/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { abilityWhere, andWhere } from "./ability.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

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

/**
 * Takes the import for one run: PROCESS → PROCESSING in one conditional update. Only the
 * caller whose update changed the row may start the script; a second caller (an
 * overlapping housekeeping run) gets false.
 */
export const daoDataImportClaim = async (
  ability: AppAbility,
  id: number
): Promise<boolean> => {
  const policy = abilityWhere(ability, "update", "DataImport");
  if (policy === null) throw authorizationRejected();

  const result = await dataImportDeclaration.delegate().updateMany({
    where: andWhere({ id, status: DataImportStatus.PROCESS }, policy),
    data: { status: DataImportStatus.PROCESSING },
  });

  return result.count === 1;
};

/** every import that has not been touched since `before`, with its file */
export const daoDataImportQueryExpired = (
  ability: AppAbility,
  before: Date
): Promise<Array<DataImport & { file: { id: number } | null }>> =>
  daoDataImport.query<DataImport & { file: { id: number } | null }>(ability, {
    where: { updatedAt: { lt: before } },
    include: { file: true },
    unbounded: true,
  });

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
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoDataImport.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoDataImport,
  daoDataImportNextToProcess,
  daoDataImportClaim,
  daoDataImportQueryExpired,
  daoDataImportDeleteExpired,
  daoDataImportChangeOwner,
};
export default defaults;
