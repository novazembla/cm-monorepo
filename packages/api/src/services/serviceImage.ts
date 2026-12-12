import type { Image } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { mkdir } from "node:fs/promises";
import type { AppAbility, ApiImageMetaInformation } from "@culturemap/core";
import { ImageStatus, defineSystemAbility } from "@culturemap/core";
import { ApiError } from "../utils/index.js";
import { getApiConfig } from "../config/index.js";
import { nanoid } from "nanoid";
import { daoImageCreateForUpload, daoUserQueryFirst } from "../dao/index.js";
import { logger } from "./serviceLogging.js";

export const imageGetUploadInfo = async (): Promise<{
  path: string;
  nanoid: string;
  baseUrl: string;
  uploadFolder: string;
}> => {
  const apiConfig = getApiConfig();

  const date = new Date();

  const uploadFolder = `${apiConfig.uploadDir}/${date.getUTCFullYear()}/${
    date.getUTCMonth() + 1
  }`;
  const path =
    `${apiConfig.baseDir}/${apiConfig.publicDir}/${uploadFolder}`.replace(
      /\/\//g,
      "/"
    );
  const baseUrl = `${apiConfig.baseUrl.api}${uploadFolder}`;

  try {
    await mkdir(path, { recursive: true });
  } catch (e) {
    logger.error(e);
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "[image] upload failed #1"
    );
  }

  return { path, nanoid: nanoid(), baseUrl, uploadFolder };
};

/**
 * A new image row. `connectWith` is what the client asked for (checked by the
 * caller of this function); the owner, the file's name, its meta, the type,
 * the status and the profile link are set by the server and win over it.
 */
export const imageCreate = async (
  ability: AppAbility,
  ownerId: number,
  imageNanoId: string,
  meta: ApiImageMetaInformation,
  type: "image" | "profile" | "suggestion" = "image",
  connectWith?: Record<string, unknown>
): Promise<Image> => {
  const image: Image = await daoImageCreateForUpload(
    ability,
    connectWith ?? {},
    {
      owner: { connect: { id: ownerId } },
      nanoid: imageNanoId,
      meta,
      type,
      status: ImageStatus.UPLOADED,
      ...(type === "profile"
        ? { profileImageUsers: { connect: { id: ownerId } } }
        : {}),
    }
  );

  if (!image)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "New image could not be created"
    );

  return image;
};

export const suggestionImageCreate = async (
  imageNanoId: string,
  meta: ApiImageMetaInformation
): Promise<Image> => {
  const imageOwner = await daoUserQueryFirst(defineSystemAbility(), {
    ownsSubmittedSuggestions: true,
  });

  if (!imageOwner) {
    logger.error("suggestionImageCreate suggestion owner not found");
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "New suggested image could not be created #1"
    );
  }

  // the suggester is not logged in
  const image = await imageCreate(
    defineSystemAbility(),
    imageOwner.id,
    imageNanoId,
    meta,
    "suggestion"
  );
  return image;
};

const defaults = {
  imageGetUploadInfo,
  imageCreate,
};
export default defaults;
