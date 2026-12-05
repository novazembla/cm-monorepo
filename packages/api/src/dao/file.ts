import { unlinkSync } from "node:fs";
import httpStatus from "http-status";
import { type File, Prisma } from "../generated/prisma/client.js";
import { FileStatus, caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import {
  ApiError,
  filteredOutputByBlacklistOrNotFound,
} from "../utils/index.js";
import { authorizationRejected } from "../errors/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { logger } from "../services/serviceLogging.js";
import {
  abilityWhere,
  andWhere,
  isRecordNotFound,
  isUnrestricted,
  refusedOrMissing,
} from "./ability.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";

export const daoFileTranslatedColumns = ["alt", "credits"];

/** Removes the file a row points at; a missing file is logged, never an error. */
const removeStoredFile = async (file: File) => {
  const meta = file?.meta as { originalFilePath?: string } | null | undefined;
  if (!meta?.originalFilePath) return;

  try {
    unlinkSync(`${meta.originalFilePath}`);
  } catch (err) {
    logger.error(
      `[CRON:dbHousekeeping]: file delete error - ${(err as Error).message}`
    );
  }
};

const fileDeclaration: ModelDeclaration<File> = {
  model: "File",
  prismaModel: "File",
  delegate: (client = getPrismaClient()) => client.file,
  scalarFields: Object.values(Prisma.FileScalarFieldEnum),
  privateKeysScope: "all",
  owner: { relation: "owner", column: "ownerId" },
  afterDelete: removeStoredFile,
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of files: every call takes the caller's ability */
export const daoFile = defineModelDao<File>(fileDeclaration);

/**
 * marks a file deleted and lets go of the imports or the exports it belongs to (`relation`);
 * the housekeeping removes the file
 */
export const daoFileSetToDelete = async (
  ability: AppAbility,
  id: number,
  relation: "dataImports" | "dataExports" = "dataImports"
): Promise<File> => {
  const policy = abilityWhere(ability, "delete", "File");
  if (policy === null) throw authorizationRejected();

  const delegate = fileDeclaration.delegate();
  const stored = await delegate.findUnique({ where: { id } });
  if (!stored) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!ability.can("delete", caslSubject("File", stored)))
    throw authorizationRejected();

  let file: File;
  try {
    file = await delegate.update({
      where: isUnrestricted(policy) ? { id } : { id, AND: [policy] },
      data: { status: FileStatus.DELETED, [relation]: { set: [] } },
    });
  } catch (err) {
    if (isRecordNotFound(err)) return refusedOrMissing(delegate, id);
    throw err;
  }

  return filteredOutputByBlacklistOrNotFound(
    file,
    getApiConfig().db.privateJSONDataKeys.all
  );
};

/** marks the files of expired imports and exports deleted */
export const daoFileSetManyToDelete = async (
  ability: AppAbility,
  ids: number[]
): Promise<number> => {
  const policy = abilityWhere(ability, "delete", "File");
  if (policy === null) throw authorizationRejected();

  const result = await fileDeclaration.delegate().updateMany({
    data: { status: FileStatus.DELETED },
    where: andWhere({ id: { in: ids } }, policy),
  });

  return result.count;
};

export const daoFileChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoFile.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoFile,
  daoFileSetToDelete,
  daoFileSetManyToDelete,
  daoFileChangeOwner,
  daoFileTranslatedColumns,
};

export default defaults;
