import { DataExport, Prisma } from "@prisma/client";
import { DataExportStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors";
import { filteredOutputByBlacklistOrNotFound } from "../utils";
import { getApiConfig } from "../config";
import { getPrismaClient } from "../db/client";
import { abilityWhere, andWhere } from "./ability";
import { defineModelDao } from "./model";
import type { ModelDeclaration } from "./model";

const dataExportDeclaration: ModelDeclaration<DataExport> = {
  model: "DataExport",
  prismaModel: "DataExport",
  delegate: (client = getPrismaClient()) => client.dataExport,
  scalarFields: Object.values(Prisma.DataExportScalarFieldEnum),
  privateKeysScope: "all",
  jsonColumns: ["log", "errors", "meta"],
  owner: { relation: "owner", column: "ownerId" },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of exports: every call takes the caller's ability */
export const daoDataExport = defineModelDao<DataExport>(dataExportDeclaration);

/** the export that waits longest to be processed, or null */
export const daoDataExportNextToProcess = async (
  ability: AppAbility
): Promise<DataExport | null> => {
  const policy = abilityWhere(ability, "read", "DataExport");
  if (policy === null) throw authorizationRejected();

  const dataExport = await dataExportDeclaration.delegate().findFirst({
    where: andWhere({ status: { in: [DataExportStatus.PROCESS] } }, policy),
    orderBy: {
      updatedAt: "asc",
    },
  });

  return dataExport
    ? filteredOutputByBlacklistOrNotFound(
        dataExport,
        getApiConfig().db.privateJSONDataKeys.all
      )
    : null;
};

/** every export that has not been touched since `before`, with its file */
export const daoDataExportQueryExpired = (
  ability: AppAbility,
  before: Date
): Promise<Array<DataExport & { file: { id: number } | null }>> =>
  daoDataExport.query(ability, {
    where: { updatedAt: { lt: before } },
    include: { file: true },
    unbounded: true,
  }) as Promise<any>;

/** deletes every export that has not been touched since `before` */
export const daoDataExportDeleteExpired = async (
  ability: AppAbility,
  before: Date
): Promise<number> => {
  const policy = abilityWhere(ability, "delete", "DataExport");
  if (policy === null) throw authorizationRejected();

  const result = await dataExportDeclaration.delegate().deleteMany({
    where: andWhere({ updatedAt: { lt: before } }, policy),
  });

  return result.count;
};

export const daoDataExportChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> =>
  daoDataExport.changeOwner(ability, oldOwnerId, newOwnerId);

const defaults = {
  daoDataExport,
  daoDataExportNextToProcess,
  daoDataExportQueryExpired,
  daoDataExportDeleteExpired,
  daoDataExportChangeOwner,
};
export default defaults;
