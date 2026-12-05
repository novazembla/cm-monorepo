import { type DataExport, Prisma } from "../generated/prisma/client.js";
import { DataExportStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { filteredOutputByBlacklistOrNotFound } from "../utils/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { abilityWhere, andWhere } from "./ability.js";
import { defineModelDao } from "./model.js";
import { daoEvent } from "./event.js";
import { daoLocation } from "./location.js";
import type { ModelDeclaration } from "./model.js";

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

/**
 * Takes the export for one run: PROCESS → PROCESSING in one conditional update. Only the
 * caller whose update changed the row may start the script; a second caller (an
 * overlapping housekeeping run) gets false.
 */
export const daoDataExportClaim = async (
  ability: AppAbility,
  id: number
): Promise<boolean> => {
  const policy = abilityWhere(ability, "update", "DataExport");
  if (policy === null) throw authorizationRejected();

  const result = await dataExportDeclaration.delegate().updateMany({
    where: andWhere({ id, status: DataExportStatus.PROCESS }, policy),
    data: { status: DataExportStatus.PROCESSING },
  });

  return result.count === 1;
};

/** every export that has not been touched since `before`, with its file */
export const daoDataExportQueryExpired = (
  ability: AppAbility,
  before: Date
): Promise<Array<DataExport & { file: { id: number } | null }>> =>
  daoDataExport.query<DataExport & { file: { id: number } | null }>(ability, {
    where: { updatedAt: { lt: before } },
    include: { file: true },
    unbounded: true,
  });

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

/**
 * The filter stored with an export (`meta.where`, `meta.orderBy`) gets the
 * rules of the list query of the export's type, for the caller who created the
 * export; a key, operator or relation that list refuses refuses the export.
 */
export const daoDataExportCheckFilters = (
  ability: AppAbility,
  type: string,
  meta: unknown
): void => {
  if (type !== "event" && type !== "location") return;
  const list = type === "event" ? daoEvent : daoLocation;

  const stored =
    meta && typeof meta === "object"
      ? (meta as { where?: unknown; orderBy?: unknown })
      : {};

  list.checkFilters(ability, { where: stored.where, orderBy: stored.orderBy });
};

export const daoDataExportChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoDataExport.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoDataExport,
  daoDataExportNextToProcess,
  daoDataExportClaim,
  daoDataExportQueryExpired,
  daoDataExportDeleteExpired,
  daoDataExportCheckFilters,
  daoDataExportChangeOwner,
};
export default defaults;
