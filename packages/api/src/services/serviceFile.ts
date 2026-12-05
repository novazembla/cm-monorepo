import type { File } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { mkdir } from "node:fs/promises";
import type { AppAbility, ApiFileMetaInformation } from "@culturemap/core";
import { FileStatus } from "@culturemap/core";
import { ApiError } from "../utils/index.js";
import { getApiConfig } from "../config/index.js";
import { nanoid } from "nanoid";
import { daoFile } from "../dao/index.js";
import { logger } from "./serviceLogging.js";

export const fileGetUploadInfo = async (
  isPrivate: boolean
): Promise<{
  path: string;
  nanoid: string;
  baseUrl: string;
  uploadFolder: string;
}> => {
  const apiConfig = getApiConfig();

  const date = new Date();

  const uploadFolder = `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}`;

  const path = `${apiConfig.baseDir}/${
    isPrivate
      ? apiConfig.importDir
      : `${apiConfig.publicDir}/${apiConfig.uploadDir}`
  }/${uploadFolder}`.replace(/\/\//g, "/");
  const baseUrl = `${apiConfig.baseUrl.api}${apiConfig.uploadDir}/${uploadFolder}`;

  try {
    await mkdir(path, { recursive: true });
  } catch (e) {
    logger.error(e);
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "[file] upload failed #1"
    );
  }

  return { path, nanoid: nanoid(), baseUrl, uploadFolder };
};

/**
 * A new file row. `connectWith` is what the client asked for (checked by the
 * caller of this function); the owner, the name, the meta and the status are
 * set by the server and win over it.
 */
export const fileCreate = async (
  ability: AppAbility,
  ownerId: number,
  fileNanoId: string,
  meta: ApiFileMetaInformation,
  connectWith?: Record<string, unknown>
): Promise<File> => {
  const file: File = await daoFile.create(ability, connectWith ?? {}, {
    server: {
      owner: { connect: { id: ownerId } },
      nanoid: fileNanoId,
      meta,
      status: FileStatus.UPLOADED,
    },
  });

  if (!file)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "New file could not be created"
    );

  return file;
};

const defaults = {
  fileGetUploadInfo,
  fileCreate,
};
export default defaults;
